import { Request, Response } from 'express'
import { query } from '../config/database'
import { cache } from '../config/redis'
import { AppError } from '../middleware/errorHandler'
import { logger } from '../utils/logger'
import { createNotification } from './notificationController'

// ── GET /api/admin/stats ──────────────────────────
export async function getAdminStats(req: Request, res: Response) {
  const cached = await cache.get<any>('admin:stats')
  if (cached) return res.json({ success: true, data: cached })

  const { rows } = await query<any>(
    `SELECT
       (SELECT COUNT(*) FROM users WHERE status!='deleted')                    AS total_users,
       (SELECT COUNT(*) FROM users WHERE status='active')                      AS active_users,
       (SELECT COUNT(*) FROM users WHERE created_at>NOW()-INTERVAL '7 days')   AS new_users_week,
       (SELECT COUNT(*) FROM servers WHERE is_active=true)                     AS total_servers,
       (SELECT COUNT(*) FROM campaigns WHERE status='active')                  AS active_campaigns,
       (SELECT COUNT(*) FROM campaigns WHERE is_deleted=false)                 AS total_campaigns,
       (SELECT COUNT(*) FROM restriction_logs WHERE resolved=false)            AS open_restrictions,
       (SELECT COUNT(*) FROM tracking_links WHERE is_active=true)              AS active_links,
       (SELECT COALESCE(SUM(amount),0) FROM payments WHERE status='completed'
        AND created_at>NOW()-INTERVAL '30 days')                               AS mrr,
       (SELECT COALESCE(SUM(amount),0) FROM payments WHERE status='completed') AS total_revenue,
       (SELECT COUNT(*) FROM payments WHERE status='completed'
        AND created_at>NOW()-INTERVAL '30 days')                               AS payments_month`
  )

  const data = rows[0]
  await cache.set('admin:stats', data, 120)
  res.json({ success: true, data })
}

// ── GET /api/admin/users ──────────────────────────
export async function getUsers(req: Request, res: Response) {
  const { page=1, limit=20, search, status, plan, role } = req.query
  const offset = (Number(page)-1)*Number(limit)
  const params: any[] = []
  const conditions: string[] = ["u.status != 'deleted'"]

  if (search) {
    params.push(`%${search}%`)
    conditions.push(`(u.username ILIKE $${params.length} OR u.email ILIKE $${params.length})`)
  }
  if (status) { params.push(status); conditions.push(`u.status=$${params.length}`) }
  if (role)   { params.push(role);   conditions.push(`u.role=$${params.length}`) }
  if (plan)   { params.push(plan);   conditions.push(`sp.name=$${params.length}`) }

  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : ''

  const [{ rows }, { rows: cnt }] = await Promise.all([
    query<any>(
      `SELECT u.id, u.discord_id, u.username, u.email, u.avatar_url,
              u.role, u.status, u.last_login_at, u.created_at,
              u.plan_expires_at,
              sp.name AS plan_name, sp.display_name AS plan_display,
              COUNT(DISTINCT s.id)  AS server_count,
              COUNT(DISTINCT c.id)  AS campaign_count
       FROM users u
       LEFT JOIN subscription_plans sp ON sp.id=u.plan_id
       LEFT JOIN servers   s ON s.user_id=u.id AND s.is_active=true
       LEFT JOIN campaigns c ON c.user_id=u.id AND c.is_deleted=false
       ${where}
       GROUP BY u.id, sp.name, sp.display_name
       ORDER BY u.created_at DESC
       LIMIT $${params.length+1} OFFSET $${params.length+2}`,
      [...params, limit, offset]
    ),
    query<any>(`SELECT COUNT(*) FROM users u LEFT JOIN subscription_plans sp ON sp.id=u.plan_id ${where}`, params),
  ])

  res.json({
    success: true, data: rows,
    meta: { total:parseInt(cnt[0].count), page:Number(page), limit:Number(limit) },
  })
}

// ── PATCH /api/admin/users/:id ────────────────────
export async function updateUser(req: Request, res: Response) {
  const adminId = (req as any).user.sub
  const { id } = req.params
  const { status, role, plan_id } = req.body

  if (id === adminId) throw new AppError('Cannot modify your own account', 400)

  const { rows } = await query<any>(
    `UPDATE users SET
       status     = COALESCE($1, status),
       role       = COALESCE($2, role),
       plan_id    = COALESCE($3, plan_id),
       updated_at = NOW()
     WHERE id=$4 AND status!='deleted'
     RETURNING id, username, email, status, role`,
    [status||null, role||null, plan_id||null, id]
  )
  if (!rows[0]) throw new AppError('User not found', 404)

  // Invalidate user cache
  await cache.del(`user:${id}`)

  // Log admin action
  await query(
    `INSERT INTO admin_logs (admin_id, action, target_type, target_id, details, ip_address)
     VALUES ($1,'update_user','user',$2,$3,$4)`,
    [adminId, id, JSON.stringify({ status, role, plan_id }), req.ip]
  )

  logger.info('Admin updated user', { adminId, targetUser: id, changes: { status, role } })
  res.json({ success: true, data: rows[0] })
}

// ── DELETE /api/admin/users/:id ───────────────────
export async function deleteUser(req: Request, res: Response) {
  const adminId = (req as any).user.sub
  const { id } = req.params

  if (id === adminId) throw new AppError('Cannot delete your own account', 400)

  await query(
    `UPDATE users SET status='deleted', updated_at=NOW() WHERE id=$1`, [id]
  )

  await cache.del(`user:${id}`)
  await query(
    `INSERT INTO admin_logs (admin_id, action, target_type, target_id, ip_address)
     VALUES ($1,'delete_user','user',$2,$3)`,
    [adminId, id, req.ip]
  )

  res.json({ success: true, message: 'User deleted successfully' })
}

// ── GET /api/admin/revenue ────────────────────────
export async function getRevenue(req: Request, res: Response) {
  const { period = '6m' } = req.query
  const intervals: Record<string,string> = { '3m':'3 months','6m':'6 months','1y':'1 year' }
  const interval = intervals[period as string] || '6 months'

  const { rows: monthly } = await query<any>(
    `SELECT
       TO_CHAR(DATE_TRUNC('month', paid_at), 'Mon YYYY') AS month,
       DATE_TRUNC('month', paid_at)                       AS month_date,
       COUNT(*)                                            AS payment_count,
       COALESCE(SUM(amount),0)                             AS revenue,
       COUNT(DISTINCT user_id)                             AS paying_users
     FROM payments
     WHERE status='completed' AND paid_at>=NOW()-INTERVAL '${interval}'
     GROUP BY DATE_TRUNC('month', paid_at)
     ORDER BY month_date ASC`
  )

  const { rows: byPlan } = await query<any>(
    `SELECT sp.name, sp.display_name,
       COUNT(DISTINCT u.id) AS user_count,
       COALESCE(SUM(p.amount),0) AS revenue
     FROM subscription_plans sp
     LEFT JOIN users u ON u.plan_id=sp.id AND u.status='active'
     LEFT JOIN payments p ON p.plan_id=sp.id AND p.status='completed'
       AND p.created_at>=NOW()-INTERVAL '30 days'
     GROUP BY sp.id ORDER BY sp.sort_order ASC`
  )

  res.json({ success: true, data: { monthly, by_plan: byPlan } })
}

// ── GET /api/admin/audit-logs ─────────────────────
export async function getAuditLogs(req: Request, res: Response) {
  const { page=1, limit=50 } = req.query
  const offset = (Number(page)-1)*Number(limit)

  const { rows } = await query<any>(
    `SELECT al.*, u.username AS admin_username, u.avatar_url AS admin_avatar
     FROM admin_logs al
     JOIN users u ON u.id=al.admin_id
     ORDER BY al.created_at DESC
     LIMIT $1 OFFSET $2`,
    [limit, offset]
  )
  res.json({ success: true, data: rows })
}

// ── POST /api/admin/broadcast ─────────────────────
export async function broadcastNotification(req: Request, res: Response) {
  const adminId = (req as any).user.sub
  const { title, message, severity='info', target='all', plan } = req.body

  if (!title || !message) throw new AppError('title and message required', 400)

  let userQuery = `SELECT id FROM users WHERE status='active'`
  const params: any[] = []

  if (target === 'plan' && plan) {
    params.push(plan)
    userQuery += ` AND plan_id=(SELECT id FROM subscription_plans WHERE name=$1)`
  }

  const { rows: users } = await query<any>(userQuery, params)

  // Batch insert notifications
  let sent = 0
  for (const user of users) {
    await createNotification(user.id, {
      type: 'system_broadcast', title, message, severity,
      data: { sent_by_admin: adminId },
    })
    sent++
  }

  await query(
    `INSERT INTO admin_logs (admin_id, action, details, ip_address)
     VALUES ($1,'broadcast',$2,$3)`,
    [adminId, JSON.stringify({ title, target, plan, sent }), req.ip]
  )

  logger.info('Admin broadcast sent', { adminId, sent, target })
  res.json({ success: true, message: `Broadcast sent to ${sent} users` })
}

// ── GET /api/admin/system ─────────────────────────
export async function getSystemInfo(req: Request, res: Response) {
  const { rows: dbSize } = await query<any>(
    `SELECT pg_size_pretty(pg_database_size(current_database())) AS db_size`
  )
  const { rows: tableSizes } = await query<any>(
    `SELECT relname AS table_name,
       pg_size_pretty(pg_total_relation_size(relid)) AS size,
       n_live_tup AS row_count
     FROM pg_stat_user_tables
     ORDER BY pg_total_relation_size(relid) DESC LIMIT 10`
  )

  res.json({
    success: true,
    data: {
      uptime:        process.uptime(),
      memory:        process.memoryUsage(),
      node_version:  process.version,
      db_size:       dbSize[0]?.db_size,
      table_sizes:   tableSizes,
      env:           process.env.NODE_ENV,
    },
  })
}

// ── GET /api/admin/campaigns ──────────────────────
export async function getAllCampaigns(req: Request, res: Response) {
  const { page=1, limit=20, status } = req.query
  const offset = (Number(page)-1)*Number(limit)
  const params: any[] = []
  const conditions = ['c.is_deleted=false']
  if (status) { params.push(status); conditions.push(`c.status=$${params.length}`) }

  const { rows } = await query<any>(
    `SELECT c.id, c.name, c.status, c.category, c.schedule_type,
            c.total_sent, c.total_success, c.total_failed,
            c.created_at, c.last_run_at, c.next_run_at,
            u.username, u.email,
            s.name AS server_name
     FROM campaigns c
     JOIN users u ON u.id=c.user_id
     LEFT JOIN servers s ON s.id=c.server_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY c.created_at DESC
     LIMIT $${params.length+1} OFFSET $${params.length+2}`,
    [...params, limit, offset]
  )
  res.json({ success: true, data: rows })
}

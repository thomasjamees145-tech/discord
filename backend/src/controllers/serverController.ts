import { Request, Response } from 'express'
import { query, withTransaction } from '../config/database'
import { cache, CACHE_KEYS } from '../config/redis'
import { AppError } from '../middleware/errorHandler'
import { logger } from '../utils/logger'

// ── GET /api/servers ──────────────────────────────
export async function getServers(req: Request, res: Response) {
  const userId = (req as any).user.sub
  const { page = 1, limit = 12, health, search } = req.query

  const offset = (Number(page) - 1) * Number(limit)
  const params: any[] = [userId]
  const conditions: string[] = ['s.user_id = $1', 's.is_active = true']

  if (health && health !== 'all') {
    params.push(health)
    conditions.push(`s.health_status = $${params.length}`)
  }
  if (search) {
    params.push(`%${search}%`)
    conditions.push(`s.name ILIKE $${params.length}`)
  }

  const where = conditions.join(' AND ')

  const [{ rows: servers }, { rows: countRows }] = await Promise.all([
    query<any>(
      `SELECT s.*,
        COUNT(DISTINCT c.id) FILTER (WHERE c.is_promotion_enabled) AS enabled_channels,
        COUNT(DISTINCT c.id) AS total_channels,
        COUNT(DISTINCT ca.id) FILTER (WHERE ca.status = 'active') AS active_campaigns,
        COUNT(DISTINCT ca.id) AS total_campaigns
       FROM servers s
       LEFT JOIN channels c  ON c.server_id = s.id
       LEFT JOIN campaigns ca ON ca.server_id = s.id AND ca.is_deleted = false
       WHERE ${where}
       GROUP BY s.id
       ORDER BY s.health_score DESC, s.name ASC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
    query<any>(
      `SELECT COUNT(*) FROM servers s WHERE ${where}`,
      params
    ),
  ])

  res.json({
    success: true,
    data: servers,
    meta: {
      total: parseInt(countRows[0].count),
      page:  Number(page),
      limit: Number(limit),
      pages: Math.ceil(parseInt(countRows[0].count) / Number(limit)),
    },
  })
}

// ── GET /api/servers/:serverId ────────────────────
export async function getServer(req: Request, res: Response) {
  const { serverId } = req.params
  const userId = (req as any).user.sub

  const { rows } = await query<any>(
    `SELECT s.*,
      COUNT(DISTINCT c.id) AS total_channels,
      COUNT(DISTINCT c.id) FILTER (WHERE c.is_promotion_enabled) AS enabled_channels,
      COUNT(DISTINCT ca.id) AS total_campaigns,
      COUNT(DISTINCT ca.id) FILTER (WHERE ca.status='active') AS active_campaigns,
      COALESCE(SUM(pm.status='sent'::text::boolean::int),0) AS total_sent,
      COALESCE(SUM(CASE WHEN pm.status='sent' THEN 1 ELSE 0 END),0) AS messages_sent
     FROM servers s
     LEFT JOIN channels c   ON c.server_id = s.id
     LEFT JOIN campaigns ca ON ca.server_id = s.id AND ca.is_deleted = false
     LEFT JOIN promotion_messages pm ON pm.server_id = s.id
     WHERE s.id = $1 AND s.user_id = $2
     GROUP BY s.id`,
    [serverId, userId]
  )

  if (!rows[0]) throw new AppError('Server not found', 404)
  res.json({ success: true, data: rows[0] })
}

// ── PUT /api/servers/:serverId ────────────────────
export async function updateServer(req: Request, res: Response) {
  const { serverId } = req.params
  const userId = (req as any).user.sub
  const { is_active, settings } = req.body

  const { rows } = await query<any>(
    `UPDATE servers
     SET is_active  = COALESCE($1, is_active),
         settings   = COALESCE($2, settings),
         updated_at = NOW()
     WHERE id = $3 AND user_id = $4
     RETURNING *`,
    [is_active, settings ? JSON.stringify(settings) : null, serverId, userId]
  )

  if (!rows[0]) throw new AppError('Server not found', 404)
  await cache.del(CACHE_KEYS.serverHealth(serverId))
  res.json({ success: true, data: rows[0] })
}

// ── DELETE /api/servers/:serverId ─────────────────
export async function removeServer(req: Request, res: Response) {
  const { serverId } = req.params
  const userId = (req as any).user.sub

  await withTransaction(async (client) => {
    // Pause all active campaigns first
    await client.query(
      `UPDATE campaigns SET status='stopped', updated_at=NOW()
       WHERE server_id=$1 AND user_id=$2 AND status='active'`,
      [serverId, userId]
    )
    await client.query(
      `UPDATE servers SET is_active=false, updated_at=NOW()
       WHERE id=$1 AND user_id=$2`,
      [serverId, userId]
    )
  })

  await cache.del(CACHE_KEYS.userServers(userId))
  res.json({ success: true, message: 'Server removed successfully' })
}

// ── POST /api/servers/:serverId/recalculate-health ─
export async function recalculateHealth(req: Request, res: Response) {
  const { serverId } = req.params
  const userId = (req as any).user.sub

  // Verify ownership
  const { rows: srvRows } = await query(
    'SELECT id FROM servers WHERE id=$1 AND user_id=$2',
    [serverId, userId]
  )
  if (!srvRows[0]) throw new AppError('Server not found', 404)

  const score = await computeHealthScore(serverId)

  const { rows } = await query<any>(
    `UPDATE servers
     SET health_score=$1, health_status=$2, updated_at=NOW()
     WHERE id=$3
     RETURNING health_score, health_status`,
    [score.value, score.status, serverId]
  )

  await cache.del(CACHE_KEYS.serverHealth(serverId))
  res.json({ success: true, data: rows[0] })
}

// ── Health score calculator ───────────────────────
export async function computeHealthScore(
  serverId: string
): Promise<{ value: number; status: string }> {
  const { rows } = await query<any>(
    `SELECT
       COUNT(*) FILTER (WHERE pm.status='sent')    AS sent,
       COUNT(*) FILTER (WHERE pm.status='failed')  AS failed,
       COUNT(*) FILTER (WHERE pm.status='deleted') AS deleted,
       COUNT(DISTINCT rl.id)                        AS restrictions,
       COUNT(DISTINCT rl.id) FILTER (WHERE rl.severity='critical') AS critical_restrictions
     FROM servers s
     LEFT JOIN promotion_messages pm ON pm.server_id = s.id
       AND pm.created_at > NOW() - INTERVAL '7 days'
     LEFT JOIN restriction_logs rl ON rl.server_id = s.id
       AND rl.created_at > NOW() - INTERVAL '7 days'
     WHERE s.id = $1`,
    [serverId]
  )

  const d = rows[0]
  const total = parseInt(d.sent) + parseInt(d.failed)

  let score = 100

  // Success rate impact (up to -40 points)
  if (total > 0) {
    const successRate = parseInt(d.sent) / total
    score -= Math.round((1 - successRate) * 40)
  }

  // Restrictions impact (up to -30 points)
  score -= Math.min(parseInt(d.restrictions) * 3, 30)

  // Critical restrictions (-5 each, up to -20)
  score -= Math.min(parseInt(d.critical_restrictions) * 5, 20)

  // Deleted messages (-2 each, up to -10)
  score -= Math.min(parseInt(d.deleted) * 2, 10)

  score = Math.max(0, Math.min(100, score))

  const status =
    score >= 80 ? 'excellent' :
    score >= 60 ? 'warning'   :
    score >= 30 ? 'high_risk' : 'critical'

  return { value: score, status }
}

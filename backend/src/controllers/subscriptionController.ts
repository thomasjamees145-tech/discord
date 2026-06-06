import { Request, Response } from 'express'
import { query, withTransaction } from '../config/database'
import { cache, CACHE_KEYS } from '../config/redis'
import { AppError } from '../middleware/errorHandler'
import { createNotification } from './notificationController'
import { logger } from '../utils/logger'

// ── GET /api/subscription/plans ──────────────────
export async function getPlans(req: Request, res: Response) {
  const cached = await cache.get<any>(CACHE_KEYS.plans())
  if (cached) return res.json({ success: true, data: cached })

  const { rows } = await query<any>(
    `SELECT id, name, display_name, price_monthly, price_yearly,
            max_servers, max_campaigns, max_tracking_links,
            analytics_days, features, sort_order
     FROM subscription_plans
     WHERE is_active=true ORDER BY sort_order ASC`
  )

  await cache.set(CACHE_KEYS.plans(), rows, 3600)
  res.json({ success: true, data: rows })
}

// ── GET /api/subscription/current ────────────────
export async function getCurrentPlan(req: Request, res: Response) {
  const userId = (req as any).user.sub

  const { rows } = await query<any>(
    `SELECT u.plan_id, u.plan_expires_at,
            sp.name, sp.display_name, sp.price_monthly, sp.price_yearly,
            sp.max_servers, sp.max_campaigns, sp.max_tracking_links,
            sp.analytics_days, sp.features,
            (SELECT COUNT(*) FROM servers WHERE user_id=u.id AND is_active=true)     AS used_servers,
            (SELECT COUNT(*) FROM campaigns WHERE user_id=u.id AND is_deleted=false)  AS used_campaigns,
            (SELECT COUNT(*) FROM tracking_links WHERE user_id=u.id AND is_active=true) AS used_links
     FROM users u
     LEFT JOIN subscription_plans sp ON sp.id=u.plan_id
     WHERE u.id=$1`,
    [userId]
  )

  if (!rows[0]) throw new AppError('User not found', 404)
  res.json({ success: true, data: rows[0] })
}

// ── GET /api/subscription/usage ──────────────────
export async function getUsage(req: Request, res: Response) {
  const userId = (req as any).user.sub

  const { rows } = await query<any>(
    `SELECT
       (SELECT COUNT(*) FROM servers    WHERE user_id=$1 AND is_active=true)       AS used_servers,
       (SELECT COUNT(*) FROM campaigns  WHERE user_id=$1 AND is_deleted=false)     AS used_campaigns,
       (SELECT COUNT(*) FROM tracking_links WHERE user_id=$1 AND is_active=true)  AS used_links,
       sp.max_servers, sp.max_campaigns, sp.max_tracking_links, sp.analytics_days,
       sp.name AS plan_name
     FROM users u
     LEFT JOIN subscription_plans sp ON sp.id=u.plan_id
     WHERE u.id=$1`,
    [userId]
  )

  const d = rows[0]
  const pct = (used:number, max:number) => max===-1 ? 0 : Math.round((used/max)*100)

  res.json({
    success: true,
    data: {
      servers:   { used:+d.used_servers,   max:d.max_servers,   pct:pct(+d.used_servers,  d.max_servers) },
      campaigns: { used:+d.used_campaigns, max:d.max_campaigns, pct:pct(+d.used_campaigns,d.max_campaigns) },
      links:     { used:+d.used_links,     max:d.max_tracking_links, pct:pct(+d.used_links,d.max_tracking_links) },
      analytics_days: d.analytics_days,
      plan_name:      d.plan_name || 'free',
    },
  })
}

// ── POST /api/subscription/upgrade ───────────────
// In production, integrate Stripe/PayPal here
export async function upgradePlan(req: Request, res: Response) {
  const userId = (req as any).user.sub
  const { plan_name, billing_period = 'monthly' } = req.body

  if (!plan_name) throw new AppError('plan_name is required', 400)

  const { rows: planRows } = await query<any>(
    `SELECT * FROM subscription_plans WHERE name=$1 AND is_active=true`, [plan_name]
  )
  if (!planRows[0]) throw new AppError('Plan not found', 404)
  const plan = planRows[0]

  // For free plan — downgrade immediately
  if (plan.name === 'free') {
    await query(
      `UPDATE users SET plan_id=$1, plan_expires_at=NULL, updated_at=NOW() WHERE id=$2`,
      [plan.id, userId]
    )
    await cache.del(CACHE_KEYS.user(userId))
    return res.json({ success: true, message: 'Downgraded to Free plan' })
  }

  const amount = billing_period === 'yearly' ? plan.price_yearly : plan.price_monthly
  const expiresAt = billing_period === 'yearly'
    ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)
    : new Date(Date.now() + 30  * 24 * 60 * 60 * 1000)

  await withTransaction(async (client) => {
    // Record payment
    await client.query(
      `INSERT INTO payments (user_id, plan_id, amount, currency, status, billing_period, paid_at)
       VALUES ($1,$2,$3,'USD','completed',$4,NOW())`,
      [userId, plan.id, amount, billing_period]
    )
    // Upgrade user
    await client.query(
      `UPDATE users SET plan_id=$1, plan_expires_at=$2, updated_at=NOW() WHERE id=$3`,
      [plan.id, expiresAt, userId]
    )
  })

  await cache.del(CACHE_KEYS.user(userId))

  await createNotification(userId, {
    type:     'subscription_expiring',
    title:    '✅ Subscription Upgraded!',
    message:  `You are now on the ${plan.display_name} plan. Enjoy your new features!`,
    severity: 'success',
    data:     { plan: plan.name, billing_period, expires_at: expiresAt },
  })

  logger.info('Plan upgraded', { userId, plan: plan.name, billing_period })
  res.json({
    success: true,
    message: `Successfully upgraded to ${plan.display_name}`,
    data:    { plan: plan.name, expires_at: expiresAt, amount },
  })
}

// ── GET /api/subscription/payments ───────────────
export async function getPaymentHistory(req: Request, res: Response) {
  const userId = (req as any).user.sub
  const { page=1, limit=10 } = req.query
  const offset = (Number(page)-1)*Number(limit)

  const { rows } = await query<any>(
    `SELECT p.*, sp.display_name AS plan_display
     FROM payments p
     JOIN subscription_plans sp ON sp.id=p.plan_id
     WHERE p.user_id=$1
     ORDER BY p.created_at DESC
     LIMIT $2 OFFSET $3`,
    [userId, limit, offset]
  )
  res.json({ success: true, data: rows })
}

// ── POST /api/subscription/cancel ────────────────
export async function cancelPlan(req: Request, res: Response) {
  const userId = (req as any).user.sub

  // Get free plan id
  const { rows: freePlan } = await query<any>(
    `SELECT id FROM subscription_plans WHERE name='free'`
  )

  await query(
    `UPDATE users SET plan_id=$1, plan_expires_at=NULL, updated_at=NOW() WHERE id=$2`,
    [freePlan[0]?.id || null, userId]
  )

  await cache.del(CACHE_KEYS.user(userId))

  await createNotification(userId, {
    type:     'subscription_expiring',
    title:    'Subscription Cancelled',
    message:  'Your subscription has been cancelled. You have been moved to the Free plan.',
    severity: 'warning',
    data:     {},
  })

  res.json({ success: true, message: 'Subscription cancelled. Moved to Free plan.' })
}

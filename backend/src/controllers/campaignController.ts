import { Request, Response } from 'express'
import { query, withTransaction } from '../config/database'
import { cache, CACHE_KEYS } from '../config/redis'
import { AppError } from '../middleware/errorHandler'
import { logger } from '../utils/logger'
import { computeNextRun, validateCron } from '../utils/scheduler'
import { createNotification } from './notificationController'

// ── GET /api/campaigns ────────────────────────────
export async function getCampaigns(req: Request, res: Response) {
  const userId = (req as any).user.sub
  const { page = 1, limit = 20, status, server_id, category } = req.query

  const offset = (Number(page) - 1) * Number(limit)
  const params: any[] = [userId]
  const conditions = ['c.user_id = $1', 'c.is_deleted = false']

  if (status)    { params.push(status);    conditions.push(`c.status = $${params.length}`) }
  if (server_id) { params.push(server_id); conditions.push(`c.server_id = $${params.length}`) }
  if (category)  { params.push(category);  conditions.push(`c.category = $${params.length}`) }

  const where = conditions.join(' AND ')

  const [{ rows: campaigns }, { rows: countRows }] = await Promise.all([
    query<any>(
      `SELECT c.*,
         s.name AS server_name, s.icon_url AS server_icon,
         s.health_score, s.health_status,
         COUNT(DISTINCT cc.channel_id) AS channel_count,
         COUNT(DISTINCT tl.id)         AS tracking_links
       FROM campaigns c
       LEFT JOIN servers s ON s.id = c.server_id
       LEFT JOIN campaign_channels cc ON cc.campaign_id = c.id AND cc.is_active = true
       LEFT JOIN tracking_links tl ON tl.campaign_id = c.id AND tl.is_active = true
       WHERE ${where}
       GROUP BY c.id, s.name, s.icon_url, s.health_score, s.health_status
       ORDER BY c.created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
    query<any>(
      `SELECT COUNT(*) FROM campaigns c WHERE ${where}`, params
    ),
  ])

  res.json({
    success: true,
    data: campaigns,
    meta: {
      total: parseInt(countRows[0].count),
      page:  Number(page),
      limit: Number(limit),
      pages: Math.ceil(parseInt(countRows[0].count) / Number(limit)),
    },
  })
}

// ── GET /api/campaigns/:campaignId ───────────────
export async function getCampaign(req: Request, res: Response) {
  const { campaignId } = req.params
  const userId = (req as any).user.sub

  const { rows } = await query<any>(
    `SELECT c.*,
       s.name AS server_name, s.icon_url AS server_icon,
       json_agg(
         json_build_object(
           'id', ch.id, 'name', ch.name, 'discord_id', ch.discord_id,
           'is_active', cc.is_active, 'custom_msg', cc.custom_msg
         )
       ) FILTER (WHERE ch.id IS NOT NULL) AS channels
     FROM campaigns c
     LEFT JOIN servers s ON s.id = c.server_id
     LEFT JOIN campaign_channels cc ON cc.campaign_id = c.id
     LEFT JOIN channels ch ON ch.id = cc.channel_id
     WHERE c.id = $1 AND c.user_id = $2 AND c.is_deleted = false
     GROUP BY c.id, s.name, s.icon_url`,
    [campaignId, userId]
  )

  if (!rows[0]) throw new AppError('Campaign not found', 404)
  res.json({ success: true, data: rows[0] })
}

// ── POST /api/campaigns ───────────────────────────
export async function createCampaign(req: Request, res: Response) {
  const userId = (req as any).user.sub
  const {
    name, category = 'custom', message, server_id,
    schedule_type = 'hourly', cron_expression,
    tracking_link, channel_ids = [], start_date, end_date,
    auto_pause_enabled = true,
  } = req.body

  if (!name?.trim())    throw new AppError('Campaign name is required', 400)
  if (!message?.trim()) throw new AppError('Promotion message is required', 400)

  // Validate cron if custom
  if (schedule_type === 'custom' && cron_expression) {
    if (!validateCron(cron_expression)) {
      throw new AppError('Invalid cron expression', 400)
    }
  }

  // Check plan limits
  const { rows: countRows } = await query<any>(
    `SELECT COUNT(*) FROM campaigns WHERE user_id=$1 AND is_deleted=false`,
    [userId]
  )
  const { rows: planRows } = await query<any>(
    `SELECT sp.max_campaigns FROM users u
     LEFT JOIN subscription_plans sp ON sp.id = u.plan_id
     WHERE u.id = $1`,
    [userId]
  )
  const maxCampaigns = planRows[0]?.max_campaigns ?? 1
  if (maxCampaigns !== -1 && parseInt(countRows[0].count) >= maxCampaigns) {
    throw new AppError(
      `Campaign limit reached. Upgrade your plan to create more campaigns.`,
      403
    )
  }

  const cronExpr = getCronExpression(schedule_type, cron_expression)
  const nextRun  = computeNextRun(cronExpr)

  const campaign = await withTransaction(async (client) => {
    // Create campaign
    const { rows } = await client.query(
      `INSERT INTO campaigns
         (user_id, server_id, name, category, message, schedule_type,
          cron_expression, next_run_at, start_date, end_date, auto_pause_enabled)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING *`,
      [
        userId, server_id || null, name.trim(), category, message.trim(),
        schedule_type, cronExpr, nextRun,
        start_date || null, end_date || null, auto_pause_enabled,
      ]
    )
    const camp = rows[0]

    // Attach channels
    if (channel_ids.length > 0) {
      const vals = channel_ids
        .map((_: any, i: number) => `($1, $${i + 2})`)
        .join(',')
      await client.query(
        `INSERT INTO campaign_channels (campaign_id, channel_id) VALUES ${vals}
         ON CONFLICT DO NOTHING`,
        [camp.id, ...channel_ids]
      )
    }

    return camp
  })

  logger.info('Campaign created', { userId, campaignId: campaign.id })
  res.status(201).json({ success: true, data: campaign })
}

// ── PUT /api/campaigns/:campaignId ───────────────
export async function updateCampaign(req: Request, res: Response) {
  const { campaignId } = req.params
  const userId = (req as any).user.sub
  const {
    name, category, message, schedule_type,
    cron_expression, start_date, end_date,
    auto_pause_enabled, channel_ids,
  } = req.body

  let cronExpr: string | undefined
  let nextRun: Date | undefined

  if (schedule_type) {
    cronExpr = getCronExpression(schedule_type, cron_expression)
    nextRun  = computeNextRun(cronExpr)
  }

  await withTransaction(async (client) => {
    await client.query(
      `UPDATE campaigns SET
         name               = COALESCE($1, name),
         category           = COALESCE($2, category),
         message            = COALESCE($3, message),
         schedule_type      = COALESCE($4, schedule_type),
         cron_expression    = COALESCE($5, cron_expression),
         next_run_at        = COALESCE($6, next_run_at),
         start_date         = COALESCE($7, start_date),
         end_date           = COALESCE($8, end_date),
         auto_pause_enabled = COALESCE($9, auto_pause_enabled),
         updated_at         = NOW()
       WHERE id=$10 AND user_id=$11 AND is_deleted=false`,
      [
        name || null, category || null, message || null,
        schedule_type || null, cronExpr || null, nextRun || null,
        start_date || null, end_date || null,
        auto_pause_enabled ?? null, campaignId, userId,
      ]
    )

    // Update channel assignments if provided
    if (Array.isArray(channel_ids)) {
      await client.query(
        'DELETE FROM campaign_channels WHERE campaign_id=$1', [campaignId]
      )
      if (channel_ids.length > 0) {
        const vals = channel_ids
          .map((_: any, i: number) => `($1, $${i + 2})`)
          .join(',')
        await client.query(
          `INSERT INTO campaign_channels (campaign_id, channel_id) VALUES ${vals}
           ON CONFLICT DO NOTHING`,
          [campaignId, ...channel_ids]
        )
      }
    }
  })

  await cache.del(CACHE_KEYS.campaign(campaignId))
  const { rows } = await query<any>(
    'SELECT * FROM campaigns WHERE id=$1', [campaignId]
  )
  res.json({ success: true, data: rows[0] })
}

// ── POST /api/campaigns/:campaignId/start ─────────
export async function startCampaign(req: Request, res: Response) {
  const { campaignId } = req.params
  const userId = (req as any).user.sub

  const { rows } = await query<any>(
    `UPDATE campaigns SET status='active', updated_at=NOW()
     WHERE id=$1 AND user_id=$2 AND is_deleted=false
       AND status IN ('draft','paused','stopped')
     RETURNING *`,
    [campaignId, userId]
  )

  if (!rows[0]) throw new AppError('Campaign not found or cannot be started', 400)

  await createNotification(userId, {
    type:     'campaign_started',
    title:    'Campaign Started',
    message:  `"${rows[0].name}" is now active and sending promotions.`,
    severity: 'success',
    data:     { campaign_id: campaignId },
  })

  logger.info('Campaign started', { userId, campaignId })
  res.json({ success: true, data: rows[0] })
}

// ── POST /api/campaigns/:campaignId/pause ─────────
export async function pauseCampaign(req: Request, res: Response) {
  const { campaignId } = req.params
  const userId = (req as any).user.sub
  const { reason } = req.body

  const { rows } = await query<any>(
    `UPDATE campaigns SET status='paused', updated_at=NOW()
     WHERE id=$1 AND user_id=$2 AND status='active' AND is_deleted=false
     RETURNING *`,
    [campaignId, userId]
  )

  if (!rows[0]) throw new AppError('Campaign not found or not active', 400)

  await createNotification(userId, {
    type:     'campaign_paused',
    title:    'Campaign Paused',
    message:  reason || `"${rows[0].name}" has been paused.`,
    severity: 'warning',
    data:     { campaign_id: campaignId },
  })

  res.json({ success: true, data: rows[0] })
}

// ── POST /api/campaigns/:campaignId/stop ──────────
export async function stopCampaign(req: Request, res: Response) {
  const { campaignId } = req.params
  const userId = (req as any).user.sub

  const { rows } = await query<any>(
    `UPDATE campaigns SET status='stopped', updated_at=NOW()
     WHERE id=$1 AND user_id=$2 AND is_deleted=false
       AND status IN ('active','paused')
     RETURNING *`,
    [campaignId, userId]
  )

  if (!rows[0]) throw new AppError('Campaign not found', 400)
  res.json({ success: true, data: rows[0] })
}

// ── DELETE /api/campaigns/:campaignId ─────────────
export async function deleteCampaign(req: Request, res: Response) {
  const { campaignId } = req.params
  const userId = (req as any).user.sub

  await query(
    `UPDATE campaigns SET is_deleted=true, status='stopped', updated_at=NOW()
     WHERE id=$1 AND user_id=$2`,
    [campaignId, userId]
  )

  await cache.del(CACHE_KEYS.campaign(campaignId))
  res.json({ success: true, message: 'Campaign deleted' })
}

// ── AUTO-PAUSE: called by scheduler ───────────────
export async function checkAutoPause(campaignId: string): Promise<boolean> {
  const { rows } = await query<any>(
    `SELECT c.*,
       COUNT(rl.id) FILTER (WHERE rl.created_at > NOW()-INTERVAL '1 hour') AS recent_restrictions,
       COUNT(pm.id) FILTER (WHERE pm.status='failed' AND pm.created_at > NOW()-INTERVAL '1 hour') AS recent_failures
     FROM campaigns c
     LEFT JOIN restriction_logs rl ON rl.campaign_id = c.id
     LEFT JOIN promotion_messages pm ON pm.campaign_id = c.id
     WHERE c.id = $1 AND c.auto_pause_enabled = true AND c.status = 'active'
     GROUP BY c.id`,
    [campaignId]
  )

  if (!rows[0]) return false

  const camp = rows[0]
  const restrictions = parseInt(camp.recent_restrictions)
  const failures     = parseInt(camp.recent_failures)

  // Auto-pause thresholds
  if (restrictions >= 3 || failures >= 10) {
    await query(
      `UPDATE campaigns SET status='paused', updated_at=NOW() WHERE id=$1`,
      [campaignId]
    )

    await createNotification(camp.user_id, {
      type:     'campaign_paused',
      title:    '⚠️ Campaign Auto-Paused',
      message:  `"${camp.name}" was auto-paused: ${restrictions} restrictions, ${failures} failures in the last hour.`,
      severity: 'warning',
      data:     { campaign_id: campaignId, restrictions, failures },
    })

    logger.warn('Campaign auto-paused', { campaignId, restrictions, failures })
    return true
  }

  return false
}

// ── Helpers ───────────────────────────────────────
function getCronExpression(
  scheduleType: string,
  customCron?: string
): string {
  const map: Record<string, string> = {
    every_30min: '*/30 * * * *',
    hourly:      '0 * * * *',
    daily:       '0 9 * * *',
    weekly:      '0 9 * * 1',
    monthly:     '0 9 1 * *',
    custom:      customCron || '0 * * * *',
  }
  return map[scheduleType] || '0 * * * *'
}

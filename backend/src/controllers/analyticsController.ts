import { Request, Response } from 'express'
import { query } from '../config/database'
import { cache, CACHE_KEYS } from '../config/redis'

export async function getOverview(req: Request, res: Response) {
  const userId = (req as any).user.sub
  const cacheKey = CACHE_KEYS.analytics(userId, 'overview')
  const cached = await cache.get<any>(cacheKey)
  if (cached) return res.json({ success: true, data: cached })

  const { rows } = await query<any>(
    `SELECT
       COALESCE(SUM(messages_sent),0)    AS total_sent,
       COALESCE(SUM(messages_success),0) AS total_success,
       COALESCE(SUM(messages_failed),0)  AS total_failed,
       COALESCE(SUM(messages_deleted),0) AS total_deleted,
       COALESCE(SUM(clicks),0)           AS total_clicks,
       COALESCE(SUM(joins),0)            AS total_joins,
       COALESCE(SUM(restrictions),0)     AS total_restrictions,
       CASE WHEN SUM(clicks)>0
         THEN ROUND(SUM(joins)::numeric/SUM(clicks)*100,2)
         ELSE 0 END AS conversion_rate
     FROM analytics
     WHERE user_id=$1 AND date>=NOW()-INTERVAL '30 days'`,
    [userId]
  )

  const { rows: prev } = await query<any>(
    `SELECT
       COALESCE(SUM(messages_sent),0) AS prev_sent,
       COALESCE(SUM(clicks),0)        AS prev_clicks,
       COALESCE(SUM(joins),0)         AS prev_joins
     FROM analytics
     WHERE user_id=$1
       AND date>=NOW()-INTERVAL '60 days'
       AND date< NOW()-INTERVAL '30 days'`,
    [userId]
  )

  const pct = (c: number, p: number) =>
    p > 0 ? Math.round(((c - p) / p) * 100) : 0

  const data = {
    ...rows[0],
    changes: {
      sent:   pct(+rows[0].total_sent,   +prev[0].prev_sent),
      clicks: pct(+rows[0].total_clicks, +prev[0].prev_clicks),
      joins:  pct(+rows[0].total_joins,  +prev[0].prev_joins),
    },
  }

  await cache.set(cacheKey, data, 300)
  res.json({ success: true, data })
}

export async function getTimeseries(req: Request, res: Response) {
  const userId = (req as any).user.sub
  const { period = '7d', server_id, campaign_id } = req.query
  const intervals: Record<string, string> = {
    '7d': '7 days', '30d': '30 days', '90d': '90 days',
  }
  const interval = intervals[period as string] || '7 days'
  const params: any[] = [userId]
  const conditions = ['a.user_id=$1', `a.date>=NOW()-INTERVAL '${interval}'`]
  if (server_id)   { params.push(server_id);   conditions.push(`a.server_id=$${params.length}`) }
  if (campaign_id) { params.push(campaign_id); conditions.push(`a.campaign_id=$${params.length}`) }

  const { rows } = await query<any>(
    `SELECT a.date::text,
       SUM(a.messages_sent) AS sent, SUM(a.messages_success) AS success,
       SUM(a.messages_failed) AS failed, SUM(a.clicks) AS clicks,
       SUM(a.joins) AS joins, SUM(a.restrictions) AS restrictions
     FROM analytics a WHERE ${conditions.join(' AND ')}
     GROUP BY a.date ORDER BY a.date ASC`,
    params
  )
  res.json({ success: true, data: rows })
}

export async function getTopServers(req: Request, res: Response) {
  const userId = (req as any).user.sub
  const { limit = 5 } = req.query
  const { rows } = await query<any>(
    `SELECT s.id, s.name, s.icon_url, s.health_score, s.health_status,
       COALESCE(SUM(a.messages_sent),0) AS total_sent,
       COALESCE(SUM(a.messages_success),0) AS total_success,
       COALESCE(SUM(a.joins),0) AS total_joins,
       COALESCE(SUM(a.clicks),0) AS total_clicks,
       CASE WHEN SUM(a.messages_sent)>0
         THEN ROUND(SUM(a.messages_success)::numeric/SUM(a.messages_sent)*100,1)
         ELSE 0 END AS success_rate
     FROM servers s
     LEFT JOIN analytics a ON a.server_id=s.id AND a.date>=NOW()-INTERVAL '30 days'
     WHERE s.user_id=$1 AND s.is_active=true
     GROUP BY s.id ORDER BY total_joins DESC, total_sent DESC LIMIT $2`,
    [userId, limit]
  )
  res.json({ success: true, data: rows })
}

export async function getTopChannels(req: Request, res: Response) {
  const userId = (req as any).user.sub
  const { limit = 5, server_id } = req.query
  const params: any[] = [userId]
  const conditions = ['s.user_id=$1']
  if (server_id) { params.push(server_id); conditions.push(`c.server_id=$${params.length}`) }

  const { rows } = await query<any>(
    `SELECT c.id, c.name, c.discord_id, s.name AS server_name,
       COALESCE(SUM(a.messages_sent),0) AS total_sent,
       COALESCE(SUM(a.messages_success),0) AS total_success,
       COALESCE(SUM(a.clicks),0) AS total_clicks,
       COALESCE(SUM(a.joins),0) AS total_joins,
       CASE WHEN SUM(a.messages_sent)>0
         THEN ROUND(SUM(a.messages_success)::numeric/SUM(a.messages_sent)*100,1)
         ELSE 0 END AS success_rate
     FROM channels c JOIN servers s ON s.id=c.server_id
     LEFT JOIN analytics a ON a.channel_id=c.id AND a.date>=NOW()-INTERVAL '30 days'
     WHERE ${conditions.join(' AND ')}
     GROUP BY c.id, s.name ORDER BY total_sent DESC LIMIT $${params.length + 1}`,
    [...params, limit]
  )
  res.json({ success: true, data: rows })
}

export async function getByCategory(req: Request, res: Response) {
  const userId = (req as any).user.sub
  const { rows } = await query<any>(
    `SELECT c.category,
       COUNT(DISTINCT c.id) AS campaign_count,
       COALESCE(SUM(a.messages_sent),0) AS total_sent,
       COALESCE(SUM(a.joins),0) AS total_joins,
       COALESCE(SUM(a.clicks),0) AS total_clicks,
       CASE WHEN SUM(a.messages_sent)>0
         THEN ROUND(SUM(a.messages_success)::numeric/SUM(a.messages_sent)*100,1)
         ELSE 0 END AS success_rate
     FROM campaigns c
     LEFT JOIN analytics a ON a.campaign_id=c.id AND a.date>=NOW()-INTERVAL '30 days'
     WHERE c.user_id=$1 AND c.is_deleted=false
     GROUP BY c.category ORDER BY total_sent DESC`,
    [userId]
  )
  res.json({ success: true, data: rows })
}

export async function recordAnalytics(
  userId: string, serverId: string, channelId: string, campaignId: string,
  fields: { sent?:number; success?:number; failed?:number; deleted?:number; clicks?:number; joins?:number; restrictions?:number }
) {
  const today = new Date().toISOString().split('T')[0]
  await query(
    `INSERT INTO analytics
       (user_id,server_id,channel_id,campaign_id,date,
        messages_sent,messages_success,messages_failed,messages_deleted,clicks,joins,restrictions)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     ON CONFLICT (user_id,date,server_id,campaign_id,channel_id) DO UPDATE SET
       messages_sent    = analytics.messages_sent    + EXCLUDED.messages_sent,
       messages_success = analytics.messages_success + EXCLUDED.messages_success,
       messages_failed  = analytics.messages_failed  + EXCLUDED.messages_failed,
       messages_deleted = analytics.messages_deleted + EXCLUDED.messages_deleted,
       clicks           = analytics.clicks           + EXCLUDED.clicks,
       joins            = analytics.joins            + EXCLUDED.joins,
       restrictions     = analytics.restrictions     + EXCLUDED.restrictions,
       conversion_rate  = CASE WHEN (analytics.clicks+EXCLUDED.clicks)>0
         THEN ROUND((analytics.joins+EXCLUDED.joins)::numeric/(analytics.clicks+EXCLUDED.clicks)*100,2)
         ELSE 0 END, updated_at=NOW()`,
    [userId,serverId||null,channelId||null,campaignId||null,today,
     fields.sent||0,fields.success||0,fields.failed||0,
     fields.deleted||0,fields.clicks||0,fields.joins||0,fields.restrictions||0]
  )
  await cache.del(CACHE_KEYS.analytics(userId, 'overview'))
}

import { Request, Response } from 'express'
import { nanoid } from 'nanoid'
import { query } from '../config/database'
import { cache, CACHE_KEYS } from '../config/redis'
import { AppError } from '../middleware/errorHandler'
import { logger } from '../utils/logger'
import { recordAnalytics } from './analyticsController'

export async function getTrackingLinks(req: Request, res: Response) {
  const userId = (req as any).user.sub
  const { page = 1, limit = 20, campaign_id } = req.query
  const offset = (Number(page) - 1) * Number(limit)
  const params: any[] = [userId]
  const conditions = ['tl.user_id=$1']
  if (campaign_id) { params.push(campaign_id); conditions.push(`tl.campaign_id=$${params.length}`) }

  const { rows } = await query<any>(
    `SELECT tl.*, c.name AS campaign_name,
       CASE WHEN tl.total_clicks>0
         THEN ROUND(tl.total_joins::numeric/tl.total_clicks*100,2)
         ELSE 0 END AS conversion_rate
     FROM tracking_links tl LEFT JOIN campaigns c ON c.id=tl.campaign_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY tl.created_at DESC
     LIMIT $${params.length+1} OFFSET $${params.length+2}`,
    [...params, limit, offset]
  )
  res.json({ success: true, data: rows })
}

export async function createTrackingLink(req: Request, res: Response) {
  const userId = (req as any).user.sub
  const { original_url, title, campaign_id, expires_at } = req.body
  if (!original_url) throw new AppError('original_url is required', 400)
  try { new URL(original_url) } catch { throw new AppError('Invalid URL format', 400) }

  const { rows: countRows } = await query<any>(
    'SELECT COUNT(*) FROM tracking_links WHERE user_id=$1 AND is_active=true', [userId]
  )
  const { rows: planRows } = await query<any>(
    `SELECT sp.max_tracking_links FROM users u
     LEFT JOIN subscription_plans sp ON sp.id=u.plan_id WHERE u.id=$1`, [userId]
  )
  const maxLinks = planRows[0]?.max_tracking_links ?? 5
  if (maxLinks !== -1 && parseInt(countRows[0].count) >= maxLinks) {
    throw new AppError('Tracking link limit reached. Upgrade your plan.', 403)
  }

  let slug: string
  let exists = true
  do {
    slug = nanoid(8)
    const { rows } = await query('SELECT id FROM tracking_links WHERE slug=$1', [slug])
    exists = rows.length > 0
  } while (exists)

  const { rows } = await query<any>(
    `INSERT INTO tracking_links (user_id,campaign_id,slug,original_url,title,expires_at)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [userId, campaign_id||null, slug, original_url, title||null, expires_at||null]
  )

  res.status(201).json({
    success: true,
    data: rows[0],
    track_url: `${process.env.TRACKING_BASE_URL||'http://localhost:5000/t'}/${slug}`,
  })
}

export async function getTrackingLink(req: Request, res: Response) {
  const { id } = req.params
  const userId = (req as any).user.sub
  const { rows } = await query<any>(
    `SELECT tl.*, c.name AS campaign_name,
       CASE WHEN tl.total_clicks>0 THEN ROUND(tl.total_joins::numeric/tl.total_clicks*100,2) ELSE 0 END AS conversion_rate
     FROM tracking_links tl LEFT JOIN campaigns c ON c.id=tl.campaign_id
     WHERE tl.id=$1 AND tl.user_id=$2`,
    [id, userId]
  )
  if (!rows[0]) throw new AppError('Tracking link not found', 404)
  res.json({ success: true, data: rows[0] })
}

export async function deleteTrackingLink(req: Request, res: Response) {
  const { id } = req.params
  const userId = (req as any).user.sub
  await query('UPDATE tracking_links SET is_active=false WHERE id=$1 AND user_id=$2', [id, userId])
  res.json({ success: true, message: 'Tracking link deactivated' })
}

export async function getLinkEvents(req: Request, res: Response) {
  const { id } = req.params
  const userId = (req as any).user.sub
  const { period = '7d' } = req.query
  const intervals: Record<string,string> = { '7d':'7 days','30d':'30 days','90d':'90 days' }
  const interval = intervals[period as string] || '7 days'

  const { rows: linkRows } = await query(
    'SELECT id FROM tracking_links WHERE id=$1 AND user_id=$2', [id, userId]
  )
  if (!linkRows[0]) throw new AppError('Tracking link not found', 404)

  const { rows } = await query<any>(
    `SELECT DATE_TRUNC('day',created_at)::date::text AS date, event_type, COUNT(*) AS count
     FROM tracking_events
     WHERE link_id=$1 AND created_at>=NOW()-INTERVAL '${interval}'
     GROUP BY DATE_TRUNC('day',created_at), event_type ORDER BY date ASC`,
    [id]
  )
  res.json({ success: true, data: rows })
}

export async function redirectTrackingLink(req: Request, res: Response) {
  const { slug } = req.params
  const cached = await cache.get<any>(CACHE_KEYS.trackingLink(slug))
  let link = cached

  if (!link) {
    const { rows } = await query<any>(
      'SELECT id,original_url,is_active,expires_at,campaign_id,user_id FROM tracking_links WHERE slug=$1',
      [slug]
    )
    link = rows[0]
    if (link) await cache.set(CACHE_KEYS.trackingLink(slug), link, 600)
  }

  if (!link || !link.is_active) return res.status(404).send('Link not found')
  if (link.expires_at && new Date(link.expires_at) < new Date()) return res.status(410).send('Link expired')

  const crypto = await import('crypto')
  const ipHash = crypto.createHash('sha256').update(req.ip||'').digest('hex').slice(0,16)

  setImmediate(async () => {
    try {
      await query(
        `INSERT INTO tracking_events (link_id,event_type,ip_hash,referrer) VALUES ($1,'click',$2,$3)`,
        [link.id, ipHash, req.headers.referer||null]
      )
      await query(
        'UPDATE tracking_links SET total_clicks=total_clicks+1, unique_clicks=unique_clicks+1, updated_at=NOW() WHERE id=$1',
        [link.id]
      )
      await cache.del(CACHE_KEYS.trackingLink(slug))
      if (link.campaign_id && link.user_id) {
        await recordAnalytics(link.user_id,'','',link.campaign_id,{ clicks:1 })
      }
    } catch(err:any) { logger.error('Track click error',{ error:err.message }) }
  })

  res.redirect(302, link.original_url)
}

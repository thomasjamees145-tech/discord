import { Request, Response } from 'express'
import { query } from '../config/database'
import { AppError } from '../middleware/errorHandler'
import { createNotification } from './notificationController'
import { computeHealthScore } from './serverController'
import { logger } from '../utils/logger'

export async function getRestrictions(req: Request, res: Response) {
  const userId = (req as any).user.sub
  const { page=1, limit=25, severity, server_id, campaign_id, resolved } = req.query
  const offset = (Number(page)-1)*Number(limit)
  const params: any[] = [userId]
  const conditions = ['rl.user_id=$1']
  if (severity)    { params.push(severity);          conditions.push(`rl.severity=$${params.length}`) }
  if (server_id)   { params.push(server_id);         conditions.push(`rl.server_id=$${params.length}`) }
  if (campaign_id) { params.push(campaign_id);       conditions.push(`rl.campaign_id=$${params.length}`) }
  if (resolved!==undefined) { params.push(resolved==='true'); conditions.push(`rl.resolved=$${params.length}`) }

  const where = conditions.join(' AND ')
  const [{ rows }, { rows: cnt }] = await Promise.all([
    query<any>(
      `SELECT rl.*, s.name AS server_name, ch.name AS channel_name, c.name AS campaign_name
       FROM restriction_logs rl
       LEFT JOIN servers   s  ON s.id =rl.server_id
       LEFT JOIN channels  ch ON ch.id=rl.channel_id
       LEFT JOIN campaigns c  ON c.id =rl.campaign_id
       WHERE ${where} ORDER BY rl.created_at DESC
       LIMIT $${params.length+1} OFFSET $${params.length+2}`,
      [...params, limit, offset]
    ),
    query<any>(`SELECT COUNT(*) FROM restriction_logs rl WHERE ${where}`, params),
  ])

  const { rows: summary } = await query<any>(
    `SELECT severity, COUNT(*) AS count FROM restriction_logs
     WHERE user_id=$1 AND resolved=false GROUP BY severity`, [userId]
  )
  const counts = { low:0, medium:0, high:0, critical:0 }
  summary.forEach((s:any) => { counts[s.severity as keyof typeof counts]=parseInt(s.count) })

  res.json({
    success: true, data: rows, summary: counts,
    meta: { total:parseInt(cnt[0].count), page:Number(page), limit:Number(limit) },
  })
}

export async function resolveRestriction(req: Request, res: Response) {
  const { id } = req.params
  const userId = (req as any).user.sub
  const { rows } = await query<any>(
    `UPDATE restriction_logs SET resolved=true, resolved_at=NOW()
     WHERE id=$1 AND user_id=$2 RETURNING *`,
    [id, userId]
  )
  if (!rows[0]) throw new AppError('Restriction log not found', 404)
  res.json({ success: true, data: rows[0] })
}

export async function resolveAll(req: Request, res: Response) {
  const userId = (req as any).user.sub
  const { server_id, campaign_id } = req.body
  const params: any[] = [userId]
  const conditions = ['user_id=$1','resolved=false']
  if (server_id)   { params.push(server_id);   conditions.push(`server_id=$${params.length}`) }
  if (campaign_id) { params.push(campaign_id); conditions.push(`campaign_id=$${params.length}`) }

  const { rows } = await query<any>(
    `UPDATE restriction_logs SET resolved=true, resolved_at=NOW()
     WHERE ${conditions.join(' AND ')} RETURNING id`, params
  )
  res.json({ success: true, resolved: rows.length })
}

export async function getRestrictionSummary(req: Request, res: Response) {
  const userId = (req as any).user.sub
  const { rows } = await query<any>(
    `SELECT
       COUNT(*) FILTER (WHERE severity='critical' AND resolved=false) AS critical,
       COUNT(*) FILTER (WHERE severity='high'     AND resolved=false) AS high,
       COUNT(*) FILTER (WHERE severity='medium'   AND resolved=false) AS medium,
       COUNT(*) FILTER (WHERE severity='low'      AND resolved=false) AS low,
       COUNT(*) FILTER (WHERE resolved=false)                         AS total_unresolved,
       COUNT(*) FILTER (WHERE created_at>NOW()-INTERVAL '24 hours')   AS last_24h,
       COUNT(*) FILTER (WHERE type='deleted_message')                 AS deleted_messages,
       COUNT(*) FILTER (WHERE type='slowmode')                        AS slowmode,
       COUNT(*) FILTER (WHERE type='missing_permissions')             AS missing_permissions,
       COUNT(*) FILTER (WHERE type='rate_limit')                      AS rate_limits
     FROM restriction_logs WHERE user_id=$1`, [userId]
  )
  res.json({ success: true, data: rows[0] })
}

export async function logRestriction(params: {
  userId:string; serverId?:string; channelId?:string; campaignId?:string;
  type:string; severity:'low'|'medium'|'high'|'critical'; message?:string; discordError?:object
}): Promise<void> {
  try {
    await query(
      `INSERT INTO restriction_logs (user_id,server_id,channel_id,campaign_id,type,severity,message,discord_error)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [params.userId,params.serverId||null,params.channelId||null,params.campaignId||null,
       params.type,params.severity,params.message||null,
       params.discordError ? JSON.stringify(params.discordError) : null]
    )

    if (['high','critical'].includes(params.severity)) {
      await createNotification(params.userId, {
        type:     'restriction_detected',
        title:    `${params.severity==='critical'?'🚨 Critical':'⚠️ High'} Restriction Detected`,
        message:  params.message || `A ${params.severity} restriction was detected.`,
        severity: params.severity==='critical'?'error':'warning',
        data: { server_id:params.serverId, channel_id:params.channelId, campaign_id:params.campaignId, type:params.type },
      })
    }

    if (params.serverId) {
      const score = await computeHealthScore(params.serverId)
      await query(
        'UPDATE servers SET health_score=$1, health_status=$2, updated_at=NOW() WHERE id=$3',
        [score.value, score.status, params.serverId]
      )
      if (score.value < 40) {
        await createNotification(params.userId, {
          type:'health_warning', title:'🔴 Server Health Critical',
          message:`Server health dropped to ${score.value}/100. Review restrictions immediately.`,
          severity:'error', data:{ server_id:params.serverId, health_score:score.value },
        })
      }
    }
    logger.warn('Restriction logged', { type:params.type, severity:params.severity })
  } catch(err:any) { logger.error('Failed to log restriction', { error:err.message }) }
}

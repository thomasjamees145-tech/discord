import axios from 'axios'
import { query } from '../config/database'
import { logger } from '../utils/logger'
import { logRestriction } from '../controllers/restrictionController'
import { recordAnalytics } from '../controllers/analyticsController'
import { checkAutoPause } from '../controllers/campaignController'
import { computeNextRun } from '../utils/scheduler'

const DISCORD_API = 'https://discord.com/api/v10'
const BOT_TOKEN   = process.env.DISCORD_BOT_TOKEN || ''

async function sendToChannel(
  channelDiscordId: string, content: string
): Promise<{ success:boolean; messageId?:string; error?:any }> {
  try {
    const { data } = await axios.post(
      `${DISCORD_API}/channels/${channelDiscordId}/messages`,
      { content },
      { headers:{ Authorization:`Bot ${BOT_TOKEN}`, 'Content-Type':'application/json' }, timeout:10000 }
    )
    return { success:true, messageId:data.id }
  } catch(err:any) {
    return { success:false, error:{ status:err.response?.status, code:err.response?.data?.code, message:err.response?.data?.message||err.message } }
  }
}

function classifyError(error:any): { type:string; severity:'low'|'medium'|'high'|'critical' } {
  const { status, code } = error || {}
  if (status===429)                   return { type:'rate_limit',          severity:'medium' }
  if (status===403 || code===50013)   return { type:'missing_permissions',  severity:'high' }
  if (code===10003)                   return { type:'blocked_channel',      severity:'critical' }
  if (code===20016 || code===20028)   return { type:'slowmode',             severity:'medium' }
  if (status===400)                   return { type:'failed_delivery',      severity:'low' }
  return                                     { type:'posting_restriction',  severity:'medium' }
}

export async function runCampaign(campaignId: string): Promise<void> {
  const { rows: campRows } = await query<any>(
    `SELECT c.*, s.discord_id AS server_discord_id
     FROM campaigns c LEFT JOIN servers s ON s.id=c.server_id
     WHERE c.id=$1 AND c.status='active' AND c.is_deleted=false`, [campaignId]
  )
  const camp = campRows[0]
  if (!camp) return

  const { rows: channels } = await query<any>(
    `SELECT ch.id, ch.discord_id, ch.name, ch.server_id,
            COALESCE(cc.custom_msg, c.message) AS message
     FROM campaign_channels cc
     JOIN channels ch ON ch.id=cc.channel_id
     JOIN campaigns c  ON c.id=cc.campaign_id
     WHERE cc.campaign_id=$1 AND cc.is_active=true AND ch.is_promotion_enabled=true`,
    [campaignId]
  )

  if (channels.length === 0) { logger.warn('No enabled channels', { campaignId }); return }

  let totalSent=0, totalSuccess=0, totalFailed=0

  for (const ch of channels) {
    const result = await sendToChannel(ch.discord_id, ch.message)
    totalSent++

    if (result.success) {
      totalSuccess++
      await query(
        `INSERT INTO promotion_messages (campaign_id,channel_id,server_id,discord_msg_id,status,sent_at)
         VALUES ($1,$2,$3,$4,'sent',NOW())`,
        [campaignId, ch.id, ch.server_id, result.messageId]
      )
      await query('UPDATE channels SET post_count=post_count+1, last_posted_at=NOW() WHERE id=$1', [ch.id])
    } else {
      totalFailed++
      const { type, severity } = classifyError(result.error)
      await query(
        `INSERT INTO promotion_messages (campaign_id,channel_id,server_id,status,error_code,error_message)
         VALUES ($1,$2,$3,'failed',$4,$5)`,
        [campaignId, ch.id, ch.server_id, String(result.error?.status||'UNKNOWN'), result.error?.message||'Unknown']
      )
      await query('UPDATE channels SET fail_count=fail_count+1 WHERE id=$1', [ch.id])
      await logRestriction({
        userId:camp.user_id, serverId:ch.server_id, channelId:ch.id, campaignId,
        type, severity, message:`Failed to send to #${ch.name}: ${result.error?.message}`,
        discordError:result.error,
      })
    }

    await recordAnalytics(camp.user_id, ch.server_id, ch.id, campaignId, {
      sent:1, success:result.success?1:0, failed:result.success?0:1
    })

    // Respect Discord rate limits
    await new Promise(r => setTimeout(r, 500))
  }

  const nextRun = computeNextRun(camp.cron_expression)
  await query(
    `UPDATE campaigns SET
       total_sent=total_sent+$1, total_success=total_success+$2, total_failed=total_failed+$3,
       last_run_at=NOW(), next_run_at=$4, updated_at=NOW()
     WHERE id=$5`,
    [totalSent, totalSuccess, totalFailed, nextRun, campaignId]
  )

  await checkAutoPause(campaignId)
  logger.info('Campaign cycle complete', { campaignId, totalSent, totalSuccess, totalFailed })
}

export async function runDueCampaigns(): Promise<void> {
  const { rows } = await query<any>(
    `SELECT id FROM campaigns
     WHERE status='active' AND is_deleted=false AND next_run_at<=NOW()
       AND (end_date IS NULL OR end_date>NOW())`
  )
  if (rows.length === 0) return
  logger.info(`Running ${rows.length} due campaigns`)
  for (const { id } of rows) {
    try { await runCampaign(id) }
    catch(err:any) { logger.error('Campaign run failed', { campaignId:id, error:err.message }) }
  }
}

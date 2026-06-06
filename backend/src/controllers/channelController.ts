import { Request, Response } from 'express'
import axios from 'axios'
import { query } from '../config/database'
import { AppError } from '../middleware/errorHandler'
import { logger } from '../utils/logger'

// ── GET /api/servers/:serverId/channels ───────────
export async function getChannels(req: Request, res: Response) {
  const { serverId } = req.params
  const { enabled } = req.query

  const conditions: string[] = ['c.server_id = $1']
  const params: any[] = [serverId]

  if (enabled === 'true') {
    conditions.push('c.is_promotion_enabled = true')
  }

  const { rows } = await query<any>(
    `SELECT c.*,
       COUNT(DISTINCT cc.campaign_id) AS campaign_count,
       COUNT(DISTINCT pm.id)          AS total_posts,
       COUNT(DISTINCT pm.id) FILTER (WHERE pm.status='failed') AS failed_posts
     FROM channels c
     LEFT JOIN campaign_channels cc ON cc.channel_id = c.id AND cc.is_active = true
     LEFT JOIN promotion_messages pm ON pm.channel_id = c.id
       AND pm.created_at > NOW() - INTERVAL '7 days'
     WHERE ${conditions.join(' AND ')}
     GROUP BY c.id
     ORDER BY c.position ASC, c.name ASC`,
    params
  )

  res.json({ success: true, data: rows })
}

// ── PATCH /api/servers/:serverId/channels/:channelId
export async function updateChannel(req: Request, res: Response) {
  const { serverId, channelId } = req.params
  const userId = (req as any).user.sub
  const { is_promotion_enabled, custom_message, settings } = req.body

  // Verify server ownership
  const { rows: srvRows } = await query(
    'SELECT id FROM servers WHERE id=$1 AND user_id=$2',
    [serverId, userId]
  )
  if (!srvRows[0]) throw new AppError('Server not found', 404)

  const { rows } = await query<any>(
    `UPDATE channels
     SET is_promotion_enabled = COALESCE($1, is_promotion_enabled),
         custom_message       = COALESCE($2, custom_message),
         settings             = COALESCE($3, settings),
         updated_at           = NOW()
     WHERE id = $4 AND server_id = $5
     RETURNING *`,
    [
      is_promotion_enabled,
      custom_message || null,
      settings ? JSON.stringify(settings) : null,
      channelId,
      serverId,
    ]
  )

  if (!rows[0]) throw new AppError('Channel not found', 404)
  res.json({ success: true, data: rows[0] })
}

// ── POST /api/servers/:serverId/channels/bulk ─────
// Bulk enable/disable promotion for multiple channels
export async function bulkUpdateChannels(req: Request, res: Response) {
  const { serverId } = req.params
  const userId = (req as any).user.sub
  const { channel_ids, is_promotion_enabled } = req.body

  if (!Array.isArray(channel_ids) || channel_ids.length === 0) {
    throw new AppError('channel_ids array is required', 400)
  }

  const { rows: srvRows } = await query(
    'SELECT id FROM servers WHERE id=$1 AND user_id=$2',
    [serverId, userId]
  )
  if (!srvRows[0]) throw new AppError('Server not found', 404)

  const { rows } = await query<any>(
    `UPDATE channels
     SET is_promotion_enabled = $1, updated_at = NOW()
     WHERE server_id = $2 AND id = ANY($3::uuid[])
     RETURNING id, name, is_promotion_enabled`,
    [is_promotion_enabled, serverId, channel_ids]
  )

  res.json({
    success: true,
    data: rows,
    message: `${rows.length} channels updated`,
  })
}

// ── POST /api/servers/:serverId/channels/sync ─────
// Pull fresh channel list from Discord API
export async function syncChannels(req: Request, res: Response) {
  const { serverId } = req.params
  const userId = (req as any).user.sub

  // Get server discord_id and user's discord token
  const { rows: srvRows } = await query<any>(
    `SELECT s.discord_id, u.access_token
     FROM servers s JOIN users u ON u.id = s.user_id
     WHERE s.id = $1 AND s.user_id = $2`,
    [serverId, userId]
  )
  if (!srvRows[0]) throw new AppError('Server not found', 404)

  const { discord_id, access_token } = srvRows[0]

  try {
    // Fetch channels from Discord API using bot token
    const botToken = process.env.DISCORD_BOT_TOKEN
    const headers = botToken
      ? { Authorization: `Bot ${botToken}` }
      : { Authorization: `Bearer ${access_token}` }

    const { data: discordChannels } = await axios.get(
      `https://discord.com/api/v10/guilds/${discord_id}/channels`,
      { headers }
    )

    // Filter only text channels (type 0) and news channels (type 5)
    const textChannels = discordChannels.filter((ch: any) =>
      [0, 5].includes(ch.type)
    )

    // Upsert channels
    const synced = []
    for (const ch of textChannels) {
      const { rows } = await query<any>(
        `INSERT INTO channels
           (server_id, discord_id, name, type, position, slowmode_seconds, is_nsfw)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (server_id, discord_id) DO UPDATE SET
           name             = EXCLUDED.name,
           position         = EXCLUDED.position,
           slowmode_seconds = EXCLUDED.slowmode_seconds,
           is_nsfw          = EXCLUDED.is_nsfw,
           updated_at       = NOW()
         RETURNING *`,
        [
          serverId,
          ch.id,
          ch.name,
          ch.type === 5 ? 'news' : 'text',
          ch.position || 0,
          ch.rate_limit_per_user || 0,
          ch.nsfw || false,
        ]
      )
      synced.push(rows[0])
    }

    // Update server last_synced_at
    await query(
      'UPDATE servers SET last_synced_at=NOW() WHERE id=$1',
      [serverId]
    )

    logger.info('Channels synced', { serverId, count: synced.length })
    res.json({ success: true, data: synced, count: synced.length })
  } catch (err: any) {
    logger.error('Channel sync failed', { error: err.message, serverId })
    throw new AppError('Failed to sync channels from Discord', 502)
  }
}

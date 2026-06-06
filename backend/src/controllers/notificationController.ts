import { Request, Response } from 'express'
import { query } from '../config/database'
import { AppError } from '../middleware/errorHandler'

interface NotifPayload {
  type:     string
  title:    string
  message:  string
  severity?: string
  data?:    object
}

// ── Internal helper (used by other controllers) ───
export async function createNotification(
  userId: string,
  payload: NotifPayload
): Promise<void> {
  try {
    await query(
      `INSERT INTO notifications (user_id, type, title, message, severity, data)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        userId,
        payload.type,
        payload.title,
        payload.message,
        payload.severity || 'info',
        JSON.stringify(payload.data || {}),
      ]
    )
  } catch { /* non-critical — don't throw */ }
}

// ── GET /api/notifications ────────────────────────
export async function getNotifications(req: Request, res: Response) {
  const userId = (req as any).user.sub
  const { page = 1, limit = 20, unread } = req.query
  const offset = (Number(page) - 1) * Number(limit)

  const conditions = ['user_id = $1']
  const params: any[] = [userId]

  if (unread === 'true') conditions.push('is_read = false')

  const where = conditions.join(' AND ')
  const { rows } = await query<any>(
    `SELECT * FROM notifications WHERE ${where}
     ORDER BY created_at DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset]
  )

  const { rows: countRows } = await query<any>(
    `SELECT COUNT(*) FROM notifications WHERE user_id=$1 AND is_read=false`,
    [userId]
  )

  res.json({
    success: true,
    data:    rows,
    unread_count: parseInt(countRows[0].count),
  })
}

// ── PATCH /api/notifications/:id/read ─────────────
export async function markRead(req: Request, res: Response) {
  const userId = (req as any).user.sub
  const { id } = req.params

  await query(
    `UPDATE notifications SET is_read=true, read_at=NOW()
     WHERE id=$1 AND user_id=$2`,
    [id, userId]
  )
  res.json({ success: true })
}

// ── PATCH /api/notifications/read-all ─────────────
export async function markAllRead(req: Request, res: Response) {
  const userId = (req as any).user.sub
  const { rows } = await query<any>(
    `UPDATE notifications SET is_read=true, read_at=NOW()
     WHERE user_id=$1 AND is_read=false
     RETURNING id`,
    [userId]
  )
  res.json({ success: true, updated: rows.length })
}

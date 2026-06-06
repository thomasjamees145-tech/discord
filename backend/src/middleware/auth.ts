import { Request, Response, NextFunction } from 'express'
import {
  verifyAccessToken, extractBearerToken, isTokenBlacklisted,
} from '../utils/jwt'
import { query } from '../config/database'
import { AppError } from './errorHandler'

// ── Attach user to request ────────────────────────
export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  try {
    const token = extractBearerToken(req.headers.authorization)
    if (!token) throw new AppError('Authentication required', 401)

    const payload = verifyAccessToken(token)

    // Check blacklist (logged-out tokens)
    if (await isTokenBlacklisted(payload.jti)) {
      throw new AppError('Token has been revoked', 401)
    }

    ;(req as any).user = payload
    next()
  } catch (err: any) {
    if (err instanceof AppError) return next(err)
    next(new AppError('Invalid or expired token', 401))
  }
}

// ── Optional auth (attaches user if token present) ─
export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  try {
    const token = extractBearerToken(req.headers.authorization)
    if (token) {
      const payload = verifyAccessToken(token)
      if (!(await isTokenBlacklisted(payload.jti))) {
        ;(req as any).user = payload
      }
    }
  } catch { /* ignore */ }
  next()
}

// ── Require specific role ─────────────────────────
export function requireRole(...roles: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const user = (req as any).user
    if (!user) return next(new AppError('Authentication required', 401))
    if (!roles.includes(user.role)) {
      return next(new AppError('Insufficient permissions', 403))
    }
    next()
  }
}

// ── Require active subscription plan feature ──────
export function requirePlan(minPlan: 'free' | 'starter' | 'pro' | 'enterprise') {
  const planRank: Record<string, number> = {
    free: 0, starter: 1, pro: 2, enterprise: 3,
  }

  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).user?.sub
      if (!userId) return next(new AppError('Authentication required', 401))

      const { rows } = await query<any>(
        `SELECT sp.name FROM users u
         LEFT JOIN subscription_plans sp ON sp.id = u.plan_id
         WHERE u.id = $1`,
        [userId]
      )

      const userPlan = rows[0]?.name || 'free'
      if ((planRank[userPlan] ?? 0) < planRank[minPlan]) {
        return next(
          new AppError(
            `This feature requires the ${minPlan} plan or higher`,
            403
          )
        )
      }
      next()
    } catch (err) {
      next(err)
    }
  }
}

// ── Verify resource ownership ─────────────────────
export function ownServer() {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const userId   = (req as any).user?.sub
      const serverId = req.params.serverId

      if (!serverId) return next()

      const { rows } = await query(
        'SELECT id FROM servers WHERE id = $1 AND user_id = $2',
        [serverId, userId]
      )

      if (!rows[0]) return next(new AppError('Server not found', 404))
      next()
    } catch (err) {
      next(err)
    }
  }
}

export function ownCampaign() {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const userId     = (req as any).user?.sub
      const campaignId = req.params.campaignId

      if (!campaignId) return next()

      const { rows } = await query(
        'SELECT id FROM campaigns WHERE id = $1 AND user_id = $2 AND is_deleted = false',
        [campaignId, userId]
      )

      if (!rows[0]) return next(new AppError('Campaign not found', 404))
      next()
    } catch (err) {
      next(err)
    }
  }
}

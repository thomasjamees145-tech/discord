import { Request, Response } from 'express'
import crypto from 'crypto'
import { query } from '../config/database'
import { cache, CACHE_KEYS } from '../config/redis'
import {
  exchangeCode, fetchDiscordUser, fetchUserGuilds,
  getAvatarUrl, getOAuthUrl, revokeDiscordToken,
} from '../services/discord'
import {
  generateTokenPair, verifyRefreshToken,
  blacklistToken, extractBearerToken, verifyAccessToken,
} from '../utils/jwt'
import { logger } from '../utils/logger'
import { AppError } from '../middleware/errorHandler'

// ── GET /api/auth/discord ─────────────────────────
// Returns the Discord OAuth URL with a CSRF state token
export async function getOAuthURL(req: Request, res: Response) {
  const state = crypto.randomBytes(16).toString('hex')

  // Store state in Redis for 10 minutes to verify on callback
  await cache.set(`oauth_state:${state}`, '1', 600)

  res.json({ url: getOAuthUrl(state) })
}

// ── GET /api/auth/discord/callback ────────────────
export async function discordCallback(req: Request, res: Response) {
  const { code, state, error } = req.query as Record<string, string>

  if (error) {
    return res.redirect(`${process.env.FRONTEND_URL}/auth?error=access_denied`)
  }

  if (!code || !state) {
    return res.redirect(`${process.env.FRONTEND_URL}/auth?error=missing_params`)
  }

  // Verify CSRF state
  const stateKey = `oauth_state:${state}`
  const validState = await cache.exists(stateKey)
  if (!validState) {
    return res.redirect(`${process.env.FRONTEND_URL}/auth?error=invalid_state`)
  }
  await cache.del(stateKey)

  try {
    // 1. Exchange code for Discord tokens
    const discordTokens = await exchangeCode(code)

    // 2. Fetch Discord user profile
    const discordUser = await fetchDiscordUser(discordTokens.access_token)
    const avatarUrl   = getAvatarUrl(discordUser.id, discordUser.avatar)

    // 3. Upsert user in database
    const tokenExpiresAt = new Date(
      Date.now() + discordTokens.expires_in * 1000
    ).toISOString()

    const { rows } = await query<any>(
      `INSERT INTO users (
        discord_id, username, discriminator, email,
        avatar_url, access_token, refresh_token, token_expires_at, last_login_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NOW())
       ON CONFLICT (discord_id) DO UPDATE SET
         username        = EXCLUDED.username,
         discriminator   = EXCLUDED.discriminator,
         email           = EXCLUDED.email,
         avatar_url      = EXCLUDED.avatar_url,
         access_token    = EXCLUDED.access_token,
         refresh_token   = EXCLUDED.refresh_token,
         token_expires_at= EXCLUDED.token_expires_at,
         last_login_at   = NOW(),
         updated_at      = NOW()
       RETURNING id, discord_id, username, email, avatar_url, role, status, plan_id, plan_expires_at`,
      [
        discordUser.id,
        discordUser.username,
        discordUser.discriminator || '0',
        discordUser.email || null,
        avatarUrl,
        discordTokens.access_token,
        discordTokens.refresh_token,
        tokenExpiresAt,
      ]
    )

    const user = rows[0]

    // Check if account is suspended
    if (user.status === 'suspended') {
      return res.redirect(`${process.env.FRONTEND_URL}/auth?error=account_suspended`)
    }

    // 4. Generate JWT token pair
    const tokens = generateTokenPair(user.id, user.discord_id, user.role)

    // 5. Cache user profile
    await cache.set(CACHE_KEYS.user(user.id), user, 900)

    // 6. Log activity
    await query(
      `INSERT INTO activity_logs (user_id, action, resource, details, ip_address)
       VALUES ($1, 'login', 'auth', $2, $3)`,
      [user.id, JSON.stringify({ method: 'discord_oauth' }), req.ip]
    )

    // 7. Redirect to frontend with tokens
    const redirectUrl = new URL(`${process.env.FRONTEND_URL}/auth/callback`)
    redirectUrl.searchParams.set('access_token', tokens.accessToken)
    redirectUrl.searchParams.set('refresh_token', tokens.refreshToken)

    logger.info('User logged in via Discord OAuth', {
      userId: user.id,
      username: user.username,
    })

    res.redirect(redirectUrl.toString())
  } catch (err: any) {
    logger.error('Discord OAuth callback failed', { error: err.message })
    res.redirect(`${process.env.FRONTEND_URL}/auth?error=oauth_failed`)
  }
}

// ── POST /api/auth/refresh ────────────────────────
export async function refreshTokens(req: Request, res: Response) {
  const { refreshToken } = req.body

  if (!refreshToken) {
    throw new AppError('Refresh token required', 400)
  }

  let payload
  try {
    payload = verifyRefreshToken(refreshToken)
  } catch {
    throw new AppError('Invalid or expired refresh token', 401)
  }

  // Check if user still exists and is active
  const { rows } = await query<any>(
    'SELECT id, discord_id, role, status FROM users WHERE id = $1',
    [payload.sub]
  )

  if (!rows[0] || rows[0].status !== 'active') {
    throw new AppError('User not found or suspended', 401)
  }

  const tokens = generateTokenPair(
    rows[0].id,
    rows[0].discord_id,
    rows[0].role
  )

  res.json({ success: true, data: tokens })
}

// ── POST /api/auth/logout ─────────────────────────
export async function logout(req: Request, res: Response) {
  const token = extractBearerToken(req.headers.authorization)

  if (token) {
    try {
      const payload = verifyAccessToken(token)
      await blacklistToken(payload)

      // Log activity
      await query(
        `INSERT INTO activity_logs (user_id, action, resource, ip_address)
         VALUES ($1, 'logout', 'auth', $2)`,
        [payload.sub, req.ip]
      )
    } catch { /* token already invalid */ }
  }

  res.json({ success: true, message: 'Logged out successfully' })
}

// ── GET /api/auth/me ──────────────────────────────
export async function getMe(req: Request, res: Response) {
  const userId = (req as any).user.sub

  // Try cache first
  const cached = await cache.get<any>(CACHE_KEYS.user(userId))
  if (cached) return res.json({ success: true, data: cached })

  const { rows } = await query<any>(
    `SELECT u.id, u.discord_id, u.username, u.discriminator,
            u.email, u.avatar_url, u.role, u.status,
            u.plan_expires_at, u.last_login_at, u.created_at,
            sp.name AS plan_name, sp.display_name AS plan_display,
            sp.max_servers, sp.max_campaigns, sp.max_tracking_links, sp.analytics_days
     FROM users u
     LEFT JOIN subscription_plans sp ON sp.id = u.plan_id
     WHERE u.id = $1 AND u.status != 'deleted'`,
    [userId]
  )

  if (!rows[0]) throw new AppError('User not found', 404)

  await cache.set(CACHE_KEYS.user(userId), rows[0], 900)
  res.json({ success: true, data: rows[0] })
}

// ── GET /api/auth/discord/servers ─────────────────
// Fetch and sync user's Discord servers
export async function syncDiscordServers(req: Request, res: Response) {
  const userId = (req as any).user.sub

  // Get Discord access token from DB
  const { rows: userRows } = await query<any>(
    'SELECT access_token, token_expires_at FROM users WHERE id = $1',
    [userId]
  )

  if (!userRows[0]?.access_token) {
    throw new AppError('Discord access token not found. Please re-login.', 401)
  }

  const guilds = await fetchUserGuilds(userRows[0].access_token)

  // Sync to database
  const synced = []
  for (const guild of guilds) {
    const iconUrl = guild.icon
      ? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png`
      : null

    const { rows } = await query<any>(
      `INSERT INTO servers (user_id, discord_id, name, icon_url, is_active)
       VALUES ($1, $2, $3, $4, true)
       ON CONFLICT (user_id, discord_id) DO UPDATE SET
         name         = EXCLUDED.name,
         icon_url     = EXCLUDED.icon_url,
         last_synced_at = NOW(),
         updated_at   = NOW()
       RETURNING id, discord_id, name, icon_url, health_score, health_status, is_active`,
      [userId, guild.id, guild.name, iconUrl]
    )
    synced.push(rows[0])
  }

  // Invalidate cache
  await cache.del(CACHE_KEYS.userServers(userId))

  logger.info('Servers synced', { userId, count: synced.length })
  res.json({ success: true, data: synced, count: synced.length })
}

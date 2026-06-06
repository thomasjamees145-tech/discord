import jwt from 'jsonwebtoken'
import { v4 as uuidv4 } from 'uuid'
import { cache } from '../config/redis'

export interface JWTPayload {
  sub:   string   // user id
  did:   string   // discord id
  role:  string
  jti:   string   // unique token id (for blacklisting)
  iat?:  number
  exp?:  number
}

export interface TokenPair {
  accessToken:  string
  refreshToken: string
  expiresIn:    number
}

const ACCESS_SECRET  = process.env.JWT_SECRET         || 'dev_access_secret'
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'dev_refresh_secret'
const ACCESS_TTL     = process.env.JWT_EXPIRES_IN     || '15m'
const REFRESH_TTL    = process.env.JWT_REFRESH_EXPIRES_IN || '7d'

// ── Sign ─────────────────────────────────────────
export function signAccessToken(payload: Omit<JWTPayload, 'jti'>): string {
  return jwt.sign(
    { ...payload, jti: uuidv4() },
    ACCESS_SECRET,
    { expiresIn: ACCESS_TTL } as jwt.SignOptions
  )
}

export function signRefreshToken(payload: Omit<JWTPayload, 'jti'>): string {
  return jwt.sign(
    { ...payload, jti: uuidv4() },
    REFRESH_SECRET,
    { expiresIn: REFRESH_TTL } as jwt.SignOptions
  )
}

export function generateTokenPair(
  userId: string,
  discordId: string,
  role: string
): TokenPair {
  const base = { sub: userId, did: discordId, role }
  return {
    accessToken:  signAccessToken(base),
    refreshToken: signRefreshToken(base),
    expiresIn:    15 * 60, // 15 minutes in seconds
  }
}

// ── Verify ───────────────────────────────────────
export function verifyAccessToken(token: string): JWTPayload {
  return jwt.verify(token, ACCESS_SECRET) as JWTPayload
}

export function verifyRefreshToken(token: string): JWTPayload {
  return jwt.verify(token, REFRESH_SECRET) as JWTPayload
}

// ── Blacklist (logout) ────────────────────────────
export async function blacklistToken(payload: JWTPayload): Promise<void> {
  if (!payload.jti || !payload.exp) return
  const ttl = payload.exp - Math.floor(Date.now() / 1000)
  if (ttl > 0) await cache.blacklistToken(payload.jti, ttl)
}

export async function isTokenBlacklisted(jti: string): Promise<boolean> {
  return cache.isBlacklisted(jti)
}

// ── Extract token from header ────────────────────
export function extractBearerToken(authHeader?: string): string | null {
  if (!authHeader?.startsWith('Bearer ')) return null
  return authHeader.slice(7)
}

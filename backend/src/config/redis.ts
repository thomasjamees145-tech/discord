import { createClient, RedisClientType } from 'redis'
import { logger } from '../utils/logger'

let redisClient: RedisClientType

export async function connectRedis(): Promise<void> {
  try {
    redisClient = createClient({
      url: process.env.REDIS_URL || 'redis://localhost:6379',
      password: process.env.REDIS_PASSWORD || undefined,
      socket: { reconnectStrategy: (retries) => Math.min(retries * 100, 3000) },
    }) as RedisClientType

    redisClient.on('error', (err) =>
      logger.error('Redis error', { error: err.message })
    )
    redisClient.on('reconnecting', () => logger.warn('Redis reconnecting...'))

    await redisClient.connect()
    logger.info('✅ Redis connected')
  } catch (err: any) {
    logger.error('❌ Redis connection failed', { error: err.message })
    process.exit(1)
  }
}

export function getRedis(): RedisClientType {
  if (!redisClient) throw new Error('Redis not initialized')
  return redisClient
}

// ── Cache helpers ────────────────────────────────
export const cache = {
  async get<T>(key: string): Promise<T | null> {
    try {
      const val = await redisClient.get(key)
      return val ? (JSON.parse(val) as T) : null
    } catch { return null }
  },

  async set(key: string, value: any, ttlSeconds = 300): Promise<void> {
    try {
      await redisClient.setEx(key, ttlSeconds, JSON.stringify(value))
    } catch (err: any) {
      logger.error('Cache set error', { key, error: err.message })
    }
  },

  async del(key: string): Promise<void> {
    try { await redisClient.del(key) } catch {}
  },

  async delPattern(pattern: string): Promise<void> {
    try {
      const keys = await redisClient.keys(pattern)
      if (keys.length > 0) await redisClient.del(keys)
    } catch {}
  },

  async exists(key: string): Promise<boolean> {
    try { return (await redisClient.exists(key)) === 1 } catch { return false }
  },

  // Token blacklist for logout
  async blacklistToken(jti: string, ttl: number): Promise<void> {
    await redisClient.setEx(`blacklist:${jti}`, ttl, '1')
  },

  async isBlacklisted(jti: string): Promise<boolean> {
    return (await redisClient.exists(`blacklist:${jti}`)) === 1
  },
}

export const CACHE_KEYS = {
  user:          (id: string) => `user:${id}`,
  userServers:   (id: string) => `user:${id}:servers`,
  serverHealth:  (id: string) => `server:${id}:health`,
  campaign:      (id: string) => `campaign:${id}`,
  analytics:     (uid: string, period: string) => `analytics:${uid}:${period}`,
  trackingLink:  (slug: string) => `tracking:${slug}`,
  plans:         () => 'subscription:plans',
  adminStats:    () => 'admin:stats',
}

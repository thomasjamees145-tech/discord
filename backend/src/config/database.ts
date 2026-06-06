import { Pool, PoolConfig } from 'pg'
import { logger } from '../utils/logger'

const config: PoolConfig = {
  host:     process.env.DB_HOST     || 'localhost',
  port:     parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME     || 'discord_promo',
  user:     process.env.DB_USER     || 'postgres',
  password: process.env.DB_PASSWORD || 'password',
  max:      20,
  idleTimeoutMillis:    30000,
  connectionTimeoutMillis: 5000,
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
}

export const pool = new Pool(config)

pool.on('error', (err) => {
  logger.error('Unexpected PostgreSQL pool error', { error: err.message })
})

export async function connectDB(): Promise<void> {
  try {
    const client = await pool.connect()
    const res = await client.query('SELECT NOW()')
    client.release()
    logger.info(`✅ PostgreSQL connected — ${res.rows[0].now}`)
  } catch (err: any) {
    logger.error('❌ PostgreSQL connection failed', { error: err.message })
    process.exit(1)
  }
}

// ── Query helper with automatic logging ──────────
export async function query<T = any>(
  text: string,
  params?: any[]
): Promise<{ rows: T[]; rowCount: number }> {
  const start = Date.now()
  try {
    const res = await pool.query(text, params)
    const duration = Date.now() - start
    if (duration > 1000) {
      logger.warn('Slow query detected', { text: text.slice(0, 80), duration })
    }
    return { rows: res.rows, rowCount: res.rowCount ?? 0 }
  } catch (err: any) {
    logger.error('Query error', { text: text.slice(0, 80), error: err.message })
    throw err
  }
}

// ── Transaction helper ────────────────────────────
export async function withTransaction<T>(
  fn: (client: any) => Promise<T>
): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

import 'dotenv/config'
import { readFileSync, readdirSync } from 'fs'
import { join } from 'path'
import { Pool } from 'pg'

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
})

async function migrate() {
  const client = await pool.connect()
  try {
    await client.query(`CREATE TABLE IF NOT EXISTS _migrations (
      id SERIAL PRIMARY KEY,
      filename VARCHAR(255) UNIQUE NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`)
    const { rows } = await client.query('SELECT filename FROM _migrations ORDER BY filename')
    const applied = new Set(rows.map((r: any) => r.filename))
    const dir = join(__dirname, '../../../db/migrations')
    const files = readdirSync(dir).filter(f => f.endsWith('.sql')).sort()
    let ran = 0
    for (const file of files) {
      if (applied.has(file)) { console.log(`⏭  Skipped: ${file}`); continue }
      console.log(`🔄 Running: ${file}`)
      await client.query('BEGIN')
      try {
        await client.query(readFileSync(join(dir, file), 'utf8'))
        await client.query('INSERT INTO _migrations (filename) VALUES ($1)', [file])
        await client.query('COMMIT')
        console.log(`✅ Applied: ${file}`)
        ran++
      } catch (e: any) {
        await client.query('ROLLBACK')
        console.error(`❌ Failed: ${file} — ${e.message}`)
        process.exit(1)
      }
    }
    console.log(ran === 0 ? '✅ Nothing to migrate' : `✅ Done — ${ran} applied`)
  } finally { client.release(); await pool.end() }
}
migrate()

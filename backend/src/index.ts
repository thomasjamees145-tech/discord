import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import compression from 'compression'
import cookieParser from 'cookie-parser'

import { connectDB }    from './config/database'
import { connectRedis } from './config/redis'
import { logger }       from './utils/logger'
import {
  securityHeaders, globalRateLimit,
  sanitizeInput, requestLogger, corsOptions,
} from './middleware/security'
import { errorHandler, notFound } from './middleware/errorHandler'
import { startAllSchedulers }     from './jobs/scheduler'

// ── Routes ────────────────────────────────────────
import authRoutes from './routes/auth'
import { serverRouter, campaignRouter, notificationRouter } from './routes/api'
import { analyticsRouter, trackingRouter, restrictionRouter, redirectRouter } from './routes/insights'
import { adminRouter, subscriptionRouter } from './routes/admin'

const app  = express()
const PORT = parseInt(process.env.PORT || '5000')

// ── Core middleware ───────────────────────────────
app.set('trust proxy', 1)
app.use(securityHeaders)
app.use(cors(corsOptions))
app.use(compression())
app.use(express.json({ limit: '10mb' }))
app.use(express.urlencoded({ extended: true }))
app.use(cookieParser())
app.use(sanitizeInput)
app.use(requestLogger)
app.use(globalRateLimit)

// ── Health check ──────────────────────────────────
app.get('/health', (_req, res) =>
  res.json({ status:'ok', timestamp:new Date().toISOString(), uptime:process.uptime() })
)

// ── API routes ────────────────────────────────────
app.use('/api/auth',          authRoutes)
app.use('/api/servers',       serverRouter)
app.use('/api/campaigns',     campaignRouter)
app.use('/api/notifications', notificationRouter)
app.use('/api/analytics',     analyticsRouter)
app.use('/api/tracking',      trackingRouter)
app.use('/api/restrictions',  restrictionRouter)
app.use('/api/admin',         adminRouter)
app.use('/api/subscription',  subscriptionRouter)
app.use('/t',                 redirectRouter)

// ── 404 + error handler ───────────────────────────
app.use(notFound)
app.use(errorHandler)

// ── Bootstrap ─────────────────────────────────────
async function bootstrap() {
  await connectDB()
  await connectRedis()
  app.listen(PORT, () => {
    logger.info(`🚀 Server running   → http://localhost:${PORT}`)
    logger.info(`📋 Environment      → ${process.env.NODE_ENV}`)
    logger.info(`🔐 Discord OAuth    → /api/auth/discord`)
    logger.info(`💎 Subscription     → /api/subscription/plans`)
    logger.info(`👑 Admin Panel      → /api/admin/stats`)
  })
  startAllSchedulers()
}

process.on('SIGTERM', () => { logger.info('Shutting down...'); process.exit(0) })
process.on('SIGINT',  () => { logger.info('Interrupted...');   process.exit(0) })
process.on('unhandledRejection', (r) => logger.error('Unhandled rejection', { r }))

bootstrap()
export default app

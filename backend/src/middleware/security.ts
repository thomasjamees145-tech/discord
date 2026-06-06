import { Request, Response, NextFunction } from 'express'
import rateLimit from 'express-rate-limit'
import helmet from 'helmet'

// ── Helmet security headers ───────────────────────
export const securityHeaders = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc:  ["'self'"],
      scriptSrc:   ["'self'"],
      styleSrc:    ["'self'", "'unsafe-inline'"],
      imgSrc:      ["'self'", 'data:', 'https://cdn.discordapp.com'],
      connectSrc:  ["'self'"],
      frameSrc:    ["'none'"],
      objectSrc:   ["'none'"],
    },
  },
  hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
})

// ── Global rate limiter ───────────────────────────
export const globalRateLimit = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'),
  max:      parseInt(process.env.RATE_LIMIT_MAX || '100'),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: { message: 'Too many requests, please try again later.', code: 'RATE_LIMIT', status: 429 },
  },
  skip: (req) => req.ip === '127.0.0.1' && process.env.NODE_ENV === 'development',
})

// ── Auth route rate limiter (stricter) ────────────
export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: {
    success: false,
    error: { message: 'Too many auth attempts. Try again in 15 minutes.', code: 'AUTH_RATE_LIMIT', status: 429 },
  },
})

// ── Discord send rate limiter ─────────────────────
export const discordSendLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 50,
  keyGenerator: (req) => (req as any).user?.sub || req.ip,
  message: {
    success: false,
    error: { message: 'Discord send rate limit exceeded.', code: 'DISCORD_RATE_LIMIT', status: 429 },
  },
})

// ── XSS sanitizer ─────────────────────────────────
export function sanitizeInput(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  const sanitize = (obj: any): any => {
    if (typeof obj === 'string') {
      return obj
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/javascript:/gi, '')
        .replace(/on\w+\s*=/gi, '')
        .trim()
    }
    if (Array.isArray(obj)) return obj.map(sanitize)
    if (obj && typeof obj === 'object') {
      const clean: any = {}
      for (const key of Object.keys(obj)) {
        clean[key] = sanitize(obj[key])
      }
      return clean
    }
    return obj
  }

  if (req.body)   req.body   = sanitize(req.body)
  if (req.query)  req.query  = sanitize(req.query)
  if (req.params) req.params = sanitize(req.params)
  next()
}

// ── Request logger ────────────────────────────────
export function requestLogger(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const start = Date.now()
  res.on('finish', () => {
    const duration = Date.now() - start
    const userId = (req as any).user?.sub || 'anon'
    if (process.env.NODE_ENV !== 'test') {
      console.log(
        `${req.method} ${req.url} ${res.statusCode} ${duration}ms [${userId}]`
      )
    }
  })
  next()
}

// ── CORS config ───────────────────────────────────
export const corsOptions = {
  origin: (origin: string | undefined, cb: Function) => {
    const allowed = (process.env.FRONTEND_URL || 'http://localhost:3000')
      .split(',')
      .map((u) => u.trim())

    if (!origin || allowed.includes(origin)) return cb(null, true)
    cb(new Error('Not allowed by CORS'))
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  maxAge: 86400,
}

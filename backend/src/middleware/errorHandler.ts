import { Request, Response, NextFunction } from 'express'
import { logger } from '../utils/logger'

export class AppError extends Error {
  constructor(
    public message: string,
    public statusCode: number = 500,
    public code?: string
  ) {
    super(message)
    this.name = 'AppError'
    Error.captureStackTrace(this, this.constructor)
  }
}

export function errorHandler(
  err: any,
  req: Request,
  res: Response,
  _next: NextFunction
) {
  // Known AppError
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      error: {
        message: err.message,
        code:    err.code || 'ERROR',
        status:  err.statusCode,
      },
    })
  }

  // PostgreSQL errors
  if (err.code) {
    if (err.code === '23505') {
      return res.status(409).json({
        success: false,
        error: { message: 'Resource already exists', code: 'DUPLICATE', status: 409 },
      })
    }
    if (err.code === '23503') {
      return res.status(400).json({
        success: false,
        error: { message: 'Referenced resource not found', code: 'FK_VIOLATION', status: 400 },
      })
    }
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError') {
    return res.status(401).json({
      success: false,
      error: { message: 'Invalid token', code: 'INVALID_TOKEN', status: 401 },
    })
  }
  if (err.name === 'TokenExpiredError') {
    return res.status(401).json({
      success: false,
      error: { message: 'Token expired', code: 'TOKEN_EXPIRED', status: 401 },
    })
  }

  // Validation errors
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      error: { message: 'Invalid JSON body', code: 'INVALID_JSON', status: 400 },
    })
  }

  // Unknown server error
  logger.error('Unhandled error', {
    message: err.message,
    stack:   err.stack,
    url:     req.url,
    method:  req.method,
  })

  res.status(500).json({
    success: false,
    error: {
      message: process.env.NODE_ENV === 'production'
        ? 'Internal server error'
        : err.message,
      code:   'INTERNAL_ERROR',
      status: 500,
    },
  })
}

// ── Async wrapper — eliminates try/catch boilerplate ─
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<any>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next)
  }
}

// ── 404 handler ───────────────────────────────────
export function notFound(req: Request, _res: Response, next: NextFunction) {
  next(new AppError(`Route ${req.method} ${req.url} not found`, 404, 'NOT_FOUND'))
}

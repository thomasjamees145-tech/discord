import cron from 'node-cron'

// ── Validate cron expression ──────────────────────
export function validateCron(expression: string): boolean {
  return cron.validate(expression)
}

// ── Compute next run time from cron expression ────
export function computeNextRun(cronExpression: string): Date {
  try {
    const parts = cronExpression.trim().split(/\s+/)
    if (parts.length < 5) return new Date(Date.now() + 60_000)

    const [minute, hour, dom, month, dow] = parts
    const now = new Date()
    const next = new Date(now)

    // Simple next-run for common patterns
    if (minute.startsWith('*/')) {
      const interval = parseInt(minute.slice(2))
      const ms = interval * 60 * 1000
      next.setTime(Math.ceil(now.getTime() / ms) * ms)
      return next
    }

    if (minute !== '*' && hour === '*') {
      // Every hour at specific minute
      next.setMinutes(parseInt(minute), 0, 0)
      if (next <= now) next.setHours(next.getHours() + 1)
      return next
    }

    if (minute !== '*' && hour !== '*' && dom === '*') {
      // Daily at specific time
      next.setHours(parseInt(hour), parseInt(minute), 0, 0)
      if (next <= now) next.setDate(next.getDate() + 1)
      return next
    }

    // Default: 1 hour from now
    return new Date(Date.now() + 3_600_000)
  } catch {
    return new Date(Date.now() + 3_600_000)
  }
}

// ── Schedule types to human-readable ─────────────
export const SCHEDULE_LABELS: Record<string, string> = {
  every_30min: 'Every 30 Minutes',
  hourly:      'Every Hour',
  daily:       'Every Day at 9AM',
  weekly:      'Every Monday at 9AM',
  monthly:     '1st of Every Month',
  custom:      'Custom Schedule',
}

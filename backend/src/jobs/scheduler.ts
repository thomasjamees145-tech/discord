import cron from 'node-cron'
import { logger } from '../utils/logger'
import { runDueCampaigns } from '../services/promotionSender'
import { query } from '../config/database'
import { computeHealthScore } from '../controllers/serverController'
import { createNotification } from '../controllers/notificationController'

export function startCampaignScheduler(): void {
  cron.schedule('* * * * *', async () => {
    try { await runDueCampaigns() }
    catch(err:any) { logger.error('Campaign scheduler error', { error:err.message }) }
  })
  logger.info('✅ Campaign scheduler started — runs every minute')
}

export function startHealthScheduler(): void {
  cron.schedule('*/10 * * * *', async () => {
    try {
      const { rows } = await query<any>('SELECT id, user_id FROM servers WHERE is_active=true')
      for (const server of rows) {
        const score = await computeHealthScore(server.id)
        await query(
          'UPDATE servers SET health_score=$1, health_status=$2, updated_at=NOW() WHERE id=$3',
          [score.value, score.status, server.id]
        )
        if (score.value < 30) {
          await createNotification(server.user_id, {
            type:'health_warning', title:'🚨 Server Health Critical',
            message:`Server health dropped to ${score.value}/100. Immediate action needed.`,
            severity:'error', data:{ server_id:server.id, health_score:score.value },
          })
        }
      }
    } catch(err:any) { logger.error('Health scheduler error', { error:err.message }) }
  })
  logger.info('✅ Health scheduler started — runs every 10 minutes')
}

export function startCleanupScheduler(): void {
  cron.schedule('0 0 * * *', async () => {
    try {
      const { rowCount: n } = await query(
        `DELETE FROM notifications WHERE is_read=true AND created_at<NOW()-INTERVAL '30 days'`
      )
      const { rowCount: a } = await query(
        `DELETE FROM activity_logs WHERE created_at<NOW()-INTERVAL '90 days'`
      )
      const { rowCount: r } = await query(
        `DELETE FROM restriction_logs WHERE resolved=true AND created_at<NOW()-INTERVAL '60 days'`
      )
      logger.info('Daily cleanup complete', { notifications:n, activityLogs:a, restrictions:r })
    } catch(err:any) { logger.error('Cleanup error', { error:err.message }) }
  })
  logger.info('✅ Cleanup scheduler started — runs daily at midnight')
}

export function startSubscriptionScheduler(): void {
  cron.schedule('0 9 * * *', async () => {
    try {
      const { rows } = await query<any>(
        `SELECT u.id, u.username, sp.display_name
         FROM users u JOIN subscription_plans sp ON sp.id=u.plan_id
         WHERE u.plan_expires_at BETWEEN NOW() AND NOW()+INTERVAL '7 days'
           AND u.status='active' AND sp.name!='free'`
      )
      for (const user of rows) {
        await createNotification(user.id, {
          type:'subscription_expiring', title:'⏰ Subscription Expiring Soon',
          message:`Your ${user.display_name} plan expires in 7 days. Renew now to avoid interruption.`,
          severity:'warning', data:{ plan:user.display_name },
        })
      }
      if (rows.length > 0) logger.info(`Expiry warnings sent to ${rows.length} users`)
    } catch(err:any) { logger.error('Subscription scheduler error', { error:err.message }) }
  })
  logger.info('✅ Subscription scheduler started — runs daily at 9AM')
}

export function startAllSchedulers(): void {
  startCampaignScheduler()
  startHealthScheduler()
  startCleanupScheduler()
  startSubscriptionScheduler()
  logger.info('✅ All schedulers running')
}

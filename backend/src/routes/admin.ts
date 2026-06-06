import { Router } from 'express'
import { asyncHandler } from '../middleware/errorHandler'
import { authenticate, requireRole } from '../middleware/auth'
import {
  getAdminStats, getUsers, updateUser, deleteUser,
  getRevenue, getAuditLogs, broadcastNotification,
  getSystemInfo, getAllCampaigns,
} from '../controllers/adminController'
import {
  getPlans, getCurrentPlan, getUsage,
  upgradePlan, getPaymentHistory, cancelPlan,
} from '../controllers/subscriptionController'

// ── ADMIN ROUTES (admin/superadmin only) ──────────
export const adminRouter = Router()
adminRouter.use(authenticate, requireRole('admin', 'superadmin'))

adminRouter.get('/stats',              asyncHandler(getAdminStats))
adminRouter.get('/users',              asyncHandler(getUsers))
adminRouter.patch('/users/:id',        asyncHandler(updateUser))
adminRouter.delete('/users/:id',       asyncHandler(deleteUser))
adminRouter.get('/revenue',            asyncHandler(getRevenue))
adminRouter.get('/audit-logs',         asyncHandler(getAuditLogs))
adminRouter.post('/broadcast',         asyncHandler(broadcastNotification))
adminRouter.get('/system',             asyncHandler(getSystemInfo))
adminRouter.get('/campaigns',          asyncHandler(getAllCampaigns))

// ── SUBSCRIPTION ROUTES (any authenticated user) ──
export const subscriptionRouter = Router()
subscriptionRouter.use(authenticate)

subscriptionRouter.get('/plans',            asyncHandler(getPlans))
subscriptionRouter.get('/current',          asyncHandler(getCurrentPlan))
subscriptionRouter.get('/usage',            asyncHandler(getUsage))
subscriptionRouter.post('/upgrade',         asyncHandler(upgradePlan))
subscriptionRouter.get('/payments',         asyncHandler(getPaymentHistory))
subscriptionRouter.post('/cancel',          asyncHandler(cancelPlan))

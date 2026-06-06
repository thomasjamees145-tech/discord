import { Router } from 'express'
import { asyncHandler } from '../middleware/errorHandler'
import { authenticate } from '../middleware/auth'
import { authRateLimit } from '../middleware/security'
import {
  getOAuthURL,
  discordCallback,
  refreshTokens,
  logout,
  getMe,
  syncDiscordServers,
} from '../controllers/authController'

const router = Router()

// Public routes
router.get('/discord',          authRateLimit, asyncHandler(getOAuthURL))
router.get('/discord/callback', authRateLimit, asyncHandler(discordCallback))
router.post('/refresh',         authRateLimit, asyncHandler(refreshTokens))

// Protected routes
router.post('/logout',          authenticate, asyncHandler(logout))
router.get('/me',               authenticate, asyncHandler(getMe))
router.get('/discord/servers',  authenticate, asyncHandler(syncDiscordServers))

export default router

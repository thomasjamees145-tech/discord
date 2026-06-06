import { Router } from 'express'
import { asyncHandler } from '../middleware/errorHandler'
import { authenticate } from '../middleware/auth'
import { ownServer, ownCampaign } from '../middleware/auth'

// Controllers
import {
  getServers, getServer, updateServer,
  removeServer, recalculateHealth,
} from '../controllers/serverController'
import {
  getChannels, updateChannel,
  bulkUpdateChannels, syncChannels,
} from '../controllers/channelController'
import {
  getCampaigns, getCampaign, createCampaign,
  updateCampaign, deleteCampaign,
  startCampaign, pauseCampaign, stopCampaign,
} from '../controllers/campaignController'
import {
  getNotifications, markRead, markAllRead,
} from '../controllers/notificationController'

// ── SERVERS ───────────────────────────────────────
export const serverRouter = Router()
serverRouter.use(authenticate)

serverRouter.get('/',                           asyncHandler(getServers))
serverRouter.get('/:serverId',  ownServer(),    asyncHandler(getServer))
serverRouter.put('/:serverId',  ownServer(),    asyncHandler(updateServer))
serverRouter.delete('/:serverId', ownServer(),  asyncHandler(removeServer))
serverRouter.post('/:serverId/health', ownServer(), asyncHandler(recalculateHealth))

// Channels (nested under servers)
serverRouter.get('/:serverId/channels',          ownServer(), asyncHandler(getChannels))
serverRouter.patch('/:serverId/channels/:channelId', ownServer(), asyncHandler(updateChannel))
serverRouter.post('/:serverId/channels/bulk',    ownServer(), asyncHandler(bulkUpdateChannels))
serverRouter.post('/:serverId/channels/sync',    ownServer(), asyncHandler(syncChannels))

// ── CAMPAIGNS ─────────────────────────────────────
export const campaignRouter = Router()
campaignRouter.use(authenticate)

campaignRouter.get('/',                              asyncHandler(getCampaigns))
campaignRouter.post('/',                             asyncHandler(createCampaign))
campaignRouter.get('/:campaignId',   ownCampaign(),  asyncHandler(getCampaign))
campaignRouter.put('/:campaignId',   ownCampaign(),  asyncHandler(updateCampaign))
campaignRouter.delete('/:campaignId', ownCampaign(), asyncHandler(deleteCampaign))
campaignRouter.post('/:campaignId/start',  ownCampaign(), asyncHandler(startCampaign))
campaignRouter.post('/:campaignId/pause',  ownCampaign(), asyncHandler(pauseCampaign))
campaignRouter.post('/:campaignId/stop',   ownCampaign(), asyncHandler(stopCampaign))

// ── NOTIFICATIONS ─────────────────────────────────
export const notificationRouter = Router()
notificationRouter.use(authenticate)

notificationRouter.get('/',              asyncHandler(getNotifications))
notificationRouter.patch('/read-all',    asyncHandler(markAllRead))
notificationRouter.patch('/:id/read',    asyncHandler(markRead))

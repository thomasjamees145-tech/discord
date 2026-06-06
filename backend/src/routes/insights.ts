import { Router } from 'express'
import { asyncHandler } from '../middleware/errorHandler'
import { authenticate } from '../middleware/auth'
import { getOverview, getTimeseries, getTopServers, getTopChannels, getByCategory } from '../controllers/analyticsController'
import { getTrackingLinks, createTrackingLink, getTrackingLink, deleteTrackingLink, getLinkEvents, redirectTrackingLink } from '../controllers/trackingController'
import { getRestrictions, resolveRestriction, resolveAll, getRestrictionSummary } from '../controllers/restrictionController'

export const analyticsRouter = Router()
analyticsRouter.use(authenticate)
analyticsRouter.get('/overview',     asyncHandler(getOverview))
analyticsRouter.get('/timeseries',   asyncHandler(getTimeseries))
analyticsRouter.get('/top-servers',  asyncHandler(getTopServers))
analyticsRouter.get('/top-channels', asyncHandler(getTopChannels))
analyticsRouter.get('/by-category',  asyncHandler(getByCategory))

export const trackingRouter = Router()
trackingRouter.use(authenticate)
trackingRouter.get('/',           asyncHandler(getTrackingLinks))
trackingRouter.post('/',          asyncHandler(createTrackingLink))
trackingRouter.get('/:id',        asyncHandler(getTrackingLink))
trackingRouter.delete('/:id',     asyncHandler(deleteTrackingLink))
trackingRouter.get('/:id/events', asyncHandler(getLinkEvents))

export const redirectRouter = Router()
redirectRouter.get('/:slug', asyncHandler(redirectTrackingLink))

export const restrictionRouter = Router()
restrictionRouter.use(authenticate)
restrictionRouter.get('/',              asyncHandler(getRestrictions))
restrictionRouter.get('/summary',       asyncHandler(getRestrictionSummary))
restrictionRouter.patch('/:id/resolve', asyncHandler(resolveRestriction))
restrictionRouter.post('/resolve-all',  asyncHandler(resolveAll))

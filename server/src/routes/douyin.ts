import { Router } from 'express'
import {
  cleanupDouyinArtifactHandler,
  extractDouyinVideoHandler,
  getDouyinArtifactVideoHandler,
  getDouyinSessionHandler,
  logoutDouyinSessionHandler,
  parseDouyinHandler,
  pollDouyinSessionHandler,
  proxyDouyinVideoHandler,
  startDouyinSessionHandler,
} from '../controllers/douyin.controller.js'

const douyinRouter = Router()

douyinRouter.post('/extract-video', extractDouyinVideoHandler)
douyinRouter.get('/proxy/:token', proxyDouyinVideoHandler)
douyinRouter.post('/parse', parseDouyinHandler)
douyinRouter.get('/session', getDouyinSessionHandler)
douyinRouter.post('/session/start', startDouyinSessionHandler)
douyinRouter.post('/session/poll', pollDouyinSessionHandler)
douyinRouter.post('/session/logout', logoutDouyinSessionHandler)
douyinRouter.get('/artifacts/:artifactId/video', getDouyinArtifactVideoHandler)
douyinRouter.post('/artifacts/:artifactId/cleanup', cleanupDouyinArtifactHandler)

export { douyinRouter }

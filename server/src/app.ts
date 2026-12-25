import cors from 'cors'
import express from 'express'
import path from 'path'
import { pinoHttp } from 'pino-http'
import { fileURLToPath } from 'url'
import { ZodError } from 'zod'
import { douyinRouter } from './routes/douyin.js'
import { env } from './lib/env.js'
import { AppError } from './lib/errors.js'
import { logger } from './lib/logger.js'

interface RateLimitEntry {
  count: number
  resetAt: number
}

function createSessionRateLimit(): express.RequestHandler {
  const windowMs = 60 * 1000
  const max = 8
  const entries = new Map<string, RateLimitEntry>()

  return (req, res, next) => {
    if (req.method === 'GET') {
      next()
      return
    }

    const now = Date.now()
    const key = `${req.ip || req.socket.remoteAddress || 'unknown'}:${req.path}`
    const current = entries.get(key)

    if (!current || current.resetAt <= now) {
      entries.set(key, {
        count: 1,
        resetAt: now + windowMs,
      })
      next()
      return
    }

    if (current.count >= max) {
      res.setHeader('RateLimit-Limit', String(max))
      res.setHeader('RateLimit-Remaining', '0')
      res.setHeader('RateLimit-Reset', String(Math.ceil((current.resetAt - now) / 1000)))
      res.status(429).json({
        success: false,
        error: '抖音登录操作过于频繁，请稍后再试。',
      })
      return
    }

    current.count += 1
    res.setHeader('RateLimit-Limit', String(max))
    res.setHeader('RateLimit-Remaining', String(Math.max(0, max - current.count)))
    res.setHeader('RateLimit-Reset', String(Math.ceil((current.resetAt - now) / 1000)))
    next()
  }
}

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const distDir = path.resolve(__dirname, '../../dist')

export function createApp() {
  const app = express()

  if (env.TRUST_PROXY === '1') {
    app.set('trust proxy', 1)
  }

  app.use(pinoHttp({ logger }))
  app.use(cors({ origin: env.CORS_ORIGIN }))
  app.use(express.json({ limit: '1mb' }))
  app.use('/api/douyin/session', createSessionRateLimit())

  app.get('/health', (_req, res) => {
    res.json({ success: true })
  })

  app.use('/api/douyin', douyinRouter)

  app.use('/api-proxy', (_req, res) => {
    res.status(501).json({
      success: false,
      error: '生产环境暂未提供 /api-proxy，请直接配置前端调用真实模型服务或在后端补充代理实现。',
    })
  })

  if (env.NODE_ENV === 'production') {
    app.use(express.static(distDir))
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'))
    })
  }

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({
        success: false,
        error: err.message,
      })
      return
    }

    if (err instanceof ZodError) {
      const firstIssue = err.issues[0]
      res.status(400).json({
        success: false,
        error: firstIssue?.message || '请求参数无效',
      })
      return
    }

    logger.error({ err }, 'Unhandled server error')
    res.status(500).json({
      success: false,
      error: '服务暂时不可用，请稍后重试',
    })
  })

  return app
}

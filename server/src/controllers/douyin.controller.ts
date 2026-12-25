import { createReadStream } from 'node:fs'
import { request as httpsRequest } from 'node:https'
import type { IncomingHttpHeaders } from 'node:http'
import type { Request, Response, NextFunction } from 'express'
import { AppError } from '../lib/errors.js'
import { logger } from '../lib/logger.js'
import { cleanupDouyinArtifactRequest, extractDouyinVideoRequest, parseDouyinRequest, proxyDouyinVideoRequestParams } from '../schemas/douyin.js'
import { cleanupDouyinArtifacts, getDouyinArtifactOriginalVideoInfo } from '../services/douyin-media.service.js'
import { extractDouyinVideo, parseDouyinUrl } from '../services/douyin-parse.service.js'
import { parseDouyinProxyToken } from '../services/douyin-proxy.service.js'
import {
  getDouyinSessionSnapshot,
  logoutDouyinSession,
  pollDouyinSession,
  startDouyinSession,
} from '../services/douyin-session.service.js'

function setSessionNoStore(res: Response): void {
  res.setHeader('Cache-Control', 'no-store, private')
  res.setHeader('Pragma', 'no-cache')
}

function streamVideoRange(req: Request, res: Response, filePath: string, fileSize: number, mimeType: string): void {
  const rangeHeader = req.headers.range
  res.setHeader('Content-Type', mimeType)
  res.setHeader('Accept-Ranges', 'bytes')
  res.setHeader('Cache-Control', 'no-store, private')

  if (!rangeHeader) {
    res.setHeader('Content-Length', fileSize)
    createReadStream(filePath).pipe(res)
    return
  }

  const match = rangeHeader.match(/bytes=(\d*)-(\d*)/)
  if (!match) {
    res.status(416).end()
    return
  }

  const start = match[1] ? Number.parseInt(match[1], 10) : 0
  const end = match[2] ? Number.parseInt(match[2], 10) : fileSize - 1

  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start || end >= fileSize) {
    res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end()
    return
  }

  res.status(206)
  res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`)
  res.setHeader('Content-Length', end - start + 1)
  createReadStream(filePath, { start, end }).pipe(res)
}

function summarizeProxyTarget(url: string): { host: string, path: string } {
  try {
    const parsed = new URL(url)
    return {
      host: parsed.hostname,
      path: parsed.pathname,
    }
  } catch {
    return {
      host: 'unknown',
      path: 'unknown',
    }
  }
}

function applyProxyVideoHeaders(res: Response, headers: IncomingHttpHeaders, statusCode: number): void {
  res.status(statusCode)
  res.setHeader('Cache-Control', 'no-store, private')

  const headerNames = [
    'content-type',
    'content-length',
    'content-range',
    'accept-ranges',
    'etag',
    'last-modified',
  ] as const

  for (const headerName of headerNames) {
    const value = headers[headerName]
    if (typeof value === 'string') {
      res.setHeader(headerName, value)
      continue
    }

    const valueArray = Array.isArray(value) ? value as string[] : undefined
    if (valueArray && valueArray.length > 0) {
      const joinedValue = valueArray.join(', ')
      if (joinedValue) {
        res.setHeader(headerName, joinedValue)
      }
    }
  }
}

function proxyDouyinVideoStream(req: Request, res: Response, input: {
  playableVideoUrl: string
  requestHeaders?: Record<string, string>
}): Promise<void> {
  return new Promise((resolve, reject) => {
    const upstreamUrl = new URL(input.playableVideoUrl)
    const upstreamHeaders = {
      Accept: '*/*',
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      Origin: 'https://www.douyin.com',
      ...input.requestHeaders,
      ...(typeof req.headers.range === 'string' ? { Range: req.headers.range } : {}),
    }

    logger.info({
      upstreamTarget: summarizeProxyTarget(input.playableVideoUrl),
      hasRange: typeof req.headers.range === 'string',
      forwardedHeaderKeys: Object.keys(upstreamHeaders),
    }, 'Douyin proxy request start')

    let settled = false
    const finishOnce = (handler: () => void): void => {
      if (settled) {
        return
      }

      settled = true
      handler()
    }

    const rejectWithContext = (error: unknown, stage: 'request' | 'response' | 'stream'): void => {
      logger.error({
        stage,
        upstreamTarget: summarizeProxyTarget(input.playableVideoUrl),
        err: error instanceof Error
          ? {
              name: error.name,
              message: error.message,
              stack: error.stack,
            }
          : { message: 'Unknown proxy error' },
      }, 'Douyin proxy failed')

      if (error instanceof AppError) {
        finishOnce(() => reject(error))
        return
      }

      const message = error instanceof Error ? error.message : 'Douyin proxy stream failed'
      finishOnce(() => reject(new AppError(message, 502)))
    }

    const upstreamReq = httpsRequest(upstreamUrl, {
      method: 'GET',
      headers: upstreamHeaders,
      timeout: 30000,
    }, (upstreamRes) => {
      const statusCode = upstreamRes.statusCode ?? 502
      const contentTypeHeader = upstreamRes.headers['content-type']
      const contentType = Array.isArray(contentTypeHeader) ? contentTypeHeader[0] || '' : contentTypeHeader || ''

      logger.info({
        upstreamTarget: summarizeProxyTarget(input.playableVideoUrl),
        statusCode,
        contentType,
      }, 'Douyin proxy upstream response')

      if (statusCode >= 400) {
        upstreamRes.resume()
        finishOnce(() => reject(new AppError(`Douyin upstream video request failed with status ${statusCode}`, 502)))
        return
      }

      if (!contentType.startsWith('video/') && contentType !== 'application/octet-stream') {
        const chunks: Buffer[] = []
        let previewBytes = 0

        upstreamRes.on('data', (chunk) => {
          const normalizedChunk = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
          if (previewBytes >= 2048) {
            return
          }

          const remainingBytes = 2048 - previewBytes
          chunks.push(normalizedChunk.subarray(0, remainingBytes))
          previewBytes += Math.min(normalizedChunk.length, remainingBytes)
        })
        upstreamRes.on('end', () => {
          const bodyPreview = Buffer.concat(chunks).toString('utf8').slice(0, 500)
          logger.warn({
            upstreamTarget: summarizeProxyTarget(input.playableVideoUrl),
            statusCode,
            contentType,
            bodyPreview,
          }, 'Douyin proxy upstream returned non-video response')
          finishOnce(() => reject(new AppError(`Douyin upstream did not return a video stream (${contentType || 'unknown'})`, 502)))
        })
        upstreamRes.on('error', (error) => {
          rejectWithContext(error, 'response')
        })
        return
      }

      applyProxyVideoHeaders(res, upstreamRes.headers, statusCode)
      upstreamRes.on('error', (error) => {
        rejectWithContext(error, 'stream')
      })
      res.on('error', (error) => {
        rejectWithContext(error, 'stream')
      })
      res.on('finish', () => {
        finishOnce(resolve)
      })
      res.on('close', () => {
        if (!res.writableEnded) {
          rejectWithContext(new Error('Douyin proxy client connection closed before stream finished'), 'stream')
          return
        }

        finishOnce(resolve)
      })
      upstreamRes.pipe(res)
    })

    upstreamReq.on('timeout', () => {
      upstreamReq.destroy(new Error('Douyin upstream video request timed out'))
    })
    upstreamReq.on('error', (error) => {
      rejectWithContext(error, 'request')
    })
    upstreamReq.end()
  })
}

export async function extractDouyinVideoHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { input } = extractDouyinVideoRequest.parse(req.body)
    const data = await extractDouyinVideo(input)

    res.json({
      success: true,
      data,
    })
  } catch (error: unknown) {
    next(error)
  }
}

export async function proxyDouyinVideoHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { token } = proxyDouyinVideoRequestParams.parse(req.params)
    const target = parseDouyinProxyToken(token)
    await proxyDouyinVideoStream(req, res, target)
  } catch (error: unknown) {
    next(error)
  }
}

export async function parseDouyinHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { input } = parseDouyinRequest.parse(req.body)
    const data = await parseDouyinUrl(input)

    res.json({
      success: true,
      data,
    })
  } catch (error: unknown) {
    next(error)
  }
}

export async function getDouyinSessionHandler(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = await getDouyinSessionSnapshot()
    setSessionNoStore(res)
    res.json({ success: true, data })
  } catch (error: unknown) {
    next(error)
  }
}

export async function startDouyinSessionHandler(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = await startDouyinSession()
    setSessionNoStore(res)
    res.json({ success: true, data })
  } catch (error: unknown) {
    next(error)
  }
}

export async function pollDouyinSessionHandler(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = await pollDouyinSession()
    setSessionNoStore(res)
    res.json({ success: true, data })
  } catch (error: unknown) {
    next(error)
  }
}

export async function logoutDouyinSessionHandler(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = await logoutDouyinSession()
    setSessionNoStore(res)
    res.json({ success: true, data })
  } catch (error: unknown) {
    next(error)
  }
}

export async function getDouyinArtifactVideoHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const artifactId = typeof req.params.artifactId === 'string' ? req.params.artifactId : ''
    const videoInfo = await getDouyinArtifactOriginalVideoInfo(artifactId)
    streamVideoRange(req, res, videoInfo.filePath, videoInfo.size, videoInfo.mimeType)
  } catch (error: unknown) {
    next(error)
  }
}

export async function cleanupDouyinArtifactHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const artifactId = typeof req.params.artifactId === 'string' ? req.params.artifactId : ''
    const { token } = cleanupDouyinArtifactRequest.parse(req.body)
    const data = await cleanupDouyinArtifacts(artifactId, token)
    res.json({ success: true, data })
  } catch (error: unknown) {
    next(error)
  }
}

import { createHmac, timingSafeEqual } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { env } from '../lib/env.js'
import { AppError } from '../lib/errors.js'

const payloadVersion = 1
const proxyTokenTtlMs = 15 * 60 * 1000

interface DouyinProxyPayload {
  v: number
  exp: number
  playableVideoUrl: string
  requestHeaders?: Record<string, string>
}

function signPayload(encodedPayload: string): string {
  return createHmac('sha256', env.DOUYIN_ARTIFACT_TOKEN_SECRET)
    .update(encodedPayload)
    .digest('base64url')
}

function encodePayload(payload: DouyinProxyPayload): string {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
}

function decodePayload(encodedPayload: string): DouyinProxyPayload {
  let parsed: unknown

  try {
    parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as unknown
  } catch {
    throw new AppError('视频代理凭证无效', 400)
  }

  if (typeof parsed !== 'object' || parsed === null) {
    throw new AppError('视频代理凭证无效', 400)
  }

  const payload = parsed as Record<string, unknown>

  if (payload.v !== payloadVersion || typeof payload.exp !== 'number' || typeof payload.playableVideoUrl !== 'string') {
    throw new AppError('视频代理凭证无效', 400)
  }

  let requestHeaders: Record<string, string> | undefined

  if (typeof payload.requestHeaders === 'object' && payload.requestHeaders !== null && !Array.isArray(payload.requestHeaders)) {
    requestHeaders = Object.fromEntries(
      Object.entries(payload.requestHeaders)
        .filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
    )
  }

  return {
    v: payload.v,
    exp: payload.exp,
    playableVideoUrl: payload.playableVideoUrl,
    requestHeaders,
  }
}

export function createDouyinProxyToken(input: {
  playableVideoUrl: string
  requestHeaders?: Record<string, string>
}): string {
  const payload: DouyinProxyPayload = {
    v: payloadVersion,
    exp: Date.now() + proxyTokenTtlMs,
    playableVideoUrl: input.playableVideoUrl,
    requestHeaders: input.requestHeaders,
  }

  const encodedPayload = encodePayload(payload)
  const signature = signPayload(encodedPayload)

  return `${encodedPayload}.${signature}`
}

export function parseDouyinProxyToken(token: string): {
  playableVideoUrl: string
  requestHeaders?: Record<string, string>
} {
  const [encodedPayload, signature] = token.split('.')

  if (!encodedPayload || !signature) {
    throw new AppError('视频代理凭证无效', 400)
  }

  const expectedSignature = signPayload(encodedPayload)
  const expectedBuffer = Buffer.from(expectedSignature, 'utf8')
  const actualBuffer = Buffer.from(signature, 'utf8')

  if (expectedBuffer.length !== actualBuffer.length || !timingSafeEqual(expectedBuffer, actualBuffer)) {
    throw new AppError('视频代理凭证无效', 403)
  }

  const payload = decodePayload(encodedPayload)

  if (payload.exp < Date.now()) {
    throw new AppError('视频代理凭证已过期', 410)
  }

  return {
    playableVideoUrl: payload.playableVideoUrl,
    requestHeaders: payload.requestHeaders,
  }
}

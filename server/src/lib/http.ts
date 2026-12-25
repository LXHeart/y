import { createWriteStream } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import type { ReadableStream as NodeReadableStream } from 'node:stream/web'
import { pipeline } from 'node:stream/promises'
import { AppError } from './errors.js'
import { logger } from './logger.js'

const allowedDouyinPageHosts = new Set([
  'douyin.com',
  'www.douyin.com',
  'v.douyin.com',
  'iesdouyin.com',
  'www.iesdouyin.com',
])

const allowedDouyinDownloadHosts = new Set([
  ...allowedDouyinPageHosts,
  'aweme.snssdk.com',
])

const MAX_REDIRECT_HOPS = 5
const redirectStatusCodes = new Set([301, 302, 303, 307, 308])

function isAllowedDouyinVideoCdnHost(hostname: string): boolean {
  return /^v\d+-dy-[a-z0-9-]+\.zjcdn\.com$/i.test(hostname)
}

function assertAllowedHost(
  url: string,
  allowedHosts: Set<string>,
  message: string,
  extraHostCheck?: (hostname: string) => boolean,
): void {
  const parsed = new URL(url)
  const hostname = parsed.hostname.toLowerCase()

  if (parsed.protocol !== 'https:') {
    logger.warn({
      redirectProtocol: parsed.protocol,
      redirectHost: hostname,
      redirectPath: parsed.pathname,
    }, 'Douyin request redirected to insecure protocol')
    throw new AppError('抖音链接跳转到了不安全的协议', 502)
  }

  const isAllowed = allowedHosts.has(hostname) || extraHostCheck?.(hostname) === true

  if (!isAllowed) {
    logger.warn({
      redirectHost: hostname,
      redirectPath: parsed.pathname,
    }, 'Douyin request redirected to untrusted host')
    throw new AppError(message, 502)
  }
}

function assertAllowedDouyinPageHost(url: string): void {
  assertAllowedHost(url, allowedDouyinPageHosts, '抖音页面跳转到了不受信任的目标地址')
}

function assertAllowedDouyinDownloadHost(url: string): void {
  assertAllowedHost(
    url,
    allowedDouyinDownloadHosts,
    '抖音视频下载跳转到了不受信任的目标地址',
    isAllowedDouyinVideoCdnHost,
  )
}

function getRedirectLocation(response: Response, currentUrl: string): string {
  const location = response.headers.get('location')

  if (!location) {
    throw new AppError('抖音链接返回了无效的跳转地址', 502)
  }

  return new URL(location, currentUrl).toString()
}

async function fetchWithValidatedRedirects(
  url: string,
  init: RequestInit,
  assertAllowedRedirectTarget: (url: string) => void,
): Promise<Response> {
  let currentUrl = url

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
    assertAllowedRedirectTarget(currentUrl)

    const response = await fetch(currentUrl, {
      ...init,
      redirect: 'manual',
    })

    if (!redirectStatusCodes.has(response.status)) {
      return response
    }

    if (hop === MAX_REDIRECT_HOPS) {
      throw new AppError('抖音链接跳转次数过多', 502)
    }

    currentUrl = getRedirectLocation(response, currentUrl)
    assertAllowedRedirectTarget(currentUrl)
  }

  throw new AppError('抖音链接跳转次数过多', 502)
}

export async function fetchText(url: string, init: RequestInit, timeoutMs: number): Promise<{ finalUrl: string, body: string }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetchWithValidatedRedirects(
      url,
      {
        ...init,
        signal: controller.signal,
      },
      assertAllowedDouyinPageHost,
    )

    if (!response.ok) {
      throw new AppError(`上游请求失败：${response.status}`, 502)
    }

    assertAllowedDouyinPageHost(response.url)

    return {
      finalUrl: response.url,
      body: await response.text(),
    }
  } catch (error: unknown) {
    if (error instanceof AppError) {
      throw error
    }

    if (error instanceof Error && error.name === 'AbortError') {
      throw new AppError('请求抖音页面超时', 504)
    }

    throw new AppError('请求抖音页面失败', 502)
  } finally {
    clearTimeout(timer)
  }
}

async function postModelRequest(url: string, body: unknown, headers: Record<string, string>, timeoutMs: number, accept?: string): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accept ? { Accept: accept } : {}),
        ...headers,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    })

    if (!response.ok) {
      const text = await response.text()
      logger.warn({
        statusCode: response.status,
        bodyPreview: text.slice(0, 500) || undefined,
      }, 'Model upstream returned non-ok response')
      throw new AppError(`模型请求失败：${response.status}`, 502)
    }

    return response
  } catch (error: unknown) {
    if (error instanceof AppError) {
      throw error
    }

    if (error instanceof Error && error.name === 'AbortError') {
      throw new AppError('模型请求超时', 504)
    }

    throw new AppError('模型请求失败', 502)
  } finally {
    clearTimeout(timer)
  }
}

export async function postJson<T>(url: string, body: unknown, headers: Record<string, string>, timeoutMs: number): Promise<T> {
  const response = await postModelRequest(url, body, headers, timeoutMs)
  return await response.json() as T
}

export async function postSseText(url: string, body: unknown, headers: Record<string, string>, timeoutMs: number): Promise<string> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined

  const resetTimeout = (): void => {
    if (timer) {
      clearTimeout(timer)
    }

    timer = setTimeout(() => controller.abort(), timeoutMs)
  }

  try {
    resetTimeout()
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        ...headers,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    })

    if (!response.ok) {
      const text = await response.text()
      logger.warn({
        statusCode: response.status,
        bodyPreview: text.slice(0, 500) || undefined,
      }, 'Model upstream returned non-ok response')
      throw new AppError(`模型请求失败：${response.status}`, 502)
    }

    const reader = response.body?.getReader()

    if (!reader) {
      throw new AppError('模型流式响应为空', 502)
    }

    const decoder = new TextDecoder()
    let buffer = ''
    let content = ''

    while (true) {
      resetTimeout()
      const { done, value } = await reader.read()

      if (done) {
        buffer += decoder.decode()
      } else {
        buffer += decoder.decode(value, { stream: true })
      }

      const lines = buffer.split('\n')
      buffer = lines.pop() || ''

      if (done && buffer) {
        lines.push(buffer)
        buffer = ''
      }

      for (const line of lines) {
        if (!line.startsWith('data: ')) {
          continue
        }

        const data = line.slice(6).trim()
        if (data === '[DONE]') {
          return content
        }

        try {
          const parsed = JSON.parse(data)
          const delta = parsed.choices?.[0]?.delta?.content
          if (typeof delta === 'string') {
            content += delta
            if (content.length > 200000) {
              throw new AppError('模型流式响应过大', 502)
            }
          }
        } catch (error: unknown) {
          if (error instanceof AppError) {
            throw error
          }
          continue
        }
      }

      if (done) {
        break
      }
    }

    return content
  } catch (error: unknown) {
    if (error instanceof AppError) {
      throw error
    }

    if (error instanceof Error && error.name === 'AbortError') {
      throw new AppError('模型请求超时', 504)
    }

    throw new AppError('模型请求失败', 502)
  } finally {
    if (timer) {
      clearTimeout(timer)
    }
  }
}

export async function downloadToFile(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  outputPath: string,
  maxBytes: number,
): Promise<{ finalUrl: string, bytesWritten: number, contentType?: string }> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined

  const resetTimeout = (): void => {
    if (timer) {
      clearTimeout(timer)
    }

    timer = setTimeout(() => controller.abort(), timeoutMs)
  }

  resetTimeout()

  try {
    const response = await fetchWithValidatedRedirects(
      url,
      {
        ...init,
        signal: controller.signal,
      },
      assertAllowedDouyinDownloadHost,
    )

    if (!response.ok) {
      throw new AppError(`视频下载失败：${response.status}`, 502)
    }

    assertAllowedDouyinDownloadHost(response.url)

    logger.info({
      finalUrl: response.url,
      contentType: response.headers.get('content-type') || undefined,
      contentLength: response.headers.get('content-length') || undefined,
      acceptRanges: response.headers.get('accept-ranges') || undefined,
    }, 'Douyin video download response headers')

    const contentLengthHeader = response.headers.get('content-length')
    const contentLength = contentLengthHeader ? Number(contentLengthHeader) : undefined
    if (contentLength && contentLength > maxBytes) {
      throw new AppError('视频文件过大，暂不支持下载', 413)
    }

    if (!response.body) {
      throw new AppError('视频响应为空，无法下载', 502)
    }

    await mkdir(path.dirname(outputPath), { recursive: true })

    let bytesWritten = 0
    const writable = createWriteStream(outputPath)

    const countingStream = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, streamController) {
        resetTimeout()
        bytesWritten += chunk.byteLength
        if (bytesWritten > maxBytes) {
          streamController.error(new AppError('视频文件过大，暂不支持下载', 413))
          return
        }
        streamController.enqueue(chunk)
      },
    })

    const readable = Readable.fromWeb(response.body.pipeThrough(countingStream) as NodeReadableStream)

    await pipeline(readable, writable)

    if (bytesWritten === 0) {
      throw new AppError('视频文件为空，无法继续解析', 502)
    }

    return {
      finalUrl: response.url,
      bytesWritten,
      contentType: response.headers.get('content-type') || undefined,
    }
  } catch (error: unknown) {
    if (error instanceof AppError) {
      throw error
    }

    if (error instanceof Error && error.name === 'AbortError') {
      throw new AppError('视频下载超时', 504)
    }

    throw new AppError('视频下载失败', 502)
  } finally {
    if (timer) {
      clearTimeout(timer)
    }
  }
}

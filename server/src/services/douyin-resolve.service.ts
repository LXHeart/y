import * as cheerio from 'cheerio'
import { fetchPageWithBrowser } from '../lib/browser.js'
import { env } from '../lib/env.js'
import { AppError } from '../lib/errors.js'
import { fetchText } from '../lib/http.js'
import { logger } from '../lib/logger.js'
import { getPersistedDouyinStorageStatePath, markDouyinSessionExpired, markDouyinSessionUsed } from './douyin-session.service.js'

const mobileShareUserAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

export interface DouyinSourceMaterial {
  sourceUrl: string
  resolvedUrl: string
  videoId?: string
  author?: string
  title?: string
  coverUrl?: string
  metaDescription?: string
  visibleText: string
  pageJsonSnippets: string[]
  browserJsonSnippets: string[]
  networkJsonSnippets: string[]
  mediaUrls: string[]
  isChallengePage: boolean
  challengeHints: string[]
  fetchMode: 'anonymous' | 'cookie' | 'storage_state'
  fetchStage: 'desktop_http' | 'mobile_http' | 'browser'
  usedSession: boolean
  attemptedSession: boolean
}

export interface DouyinVideoAsset {
  sourceUrl: string
  resolvedUrl: string
  videoId?: string
  coverUrl?: string
  playableVideoUrl: string
  requestHeaders?: Record<string, string>
  usedSession: boolean
  fetchStage: 'page_json' | 'browser_json' | 'browser_network'
  snippetRank: number
}

function extractVideoId(url: string): string | undefined {
  const match = url.match(/video\/(\d+)/) || url.match(/modal_id=(\d+)/) || url.match(/aweme_id=(\d+)/)
  return match?.[1]
}

function collectJsonSnippets(html: string): string[] {
  const scriptMatches = html.match(/<script[^>]*>([\s\S]*?)<\/script>/gi) || []
  return scriptMatches
    .map((script) => script.replace(/<script[^>]*>|<\/script>/gi, '').trim())
    .filter((content) => {
      return content.startsWith('{')
        || content.startsWith('window.__')
        || content.includes('SIGI_STATE')
        || content.includes('__INITIAL_STATE__')
        || content.includes('__NEXT_DATA__')
        || content.includes('RENDER_DATA')
        || content.includes('aweme')
        || content.includes('videoDetail')
      })
    .slice(0, 20)
}

function extractMetaContent($: cheerio.CheerioAPI, selectors: string[]): string | undefined {
  for (const selector of selectors) {
    const value = $(selector).attr('content')?.trim()
    if (value) {
      return value
    }
  }
  return undefined
}

function detectChallengePage(html: string, visibleText: string): { isChallengePage: boolean, challengeHints: string[] } {
  const hints = [
    'Please wait',
    'waf_js',
    '_wafchallengeid',
    'captcha',
    'verify',
    '安全验证',
    '验证中',
    'window.WAFJS',
    'argus-csp-token',
    'verifyCenter',
    'secsdk',
    'bdms',
  ].filter((token) => html.includes(token) || visibleText.includes(token))

  return {
    isChallengePage: hints.length > 0,
    challengeHints: hints,
  }
}

function parseShareMetaDescription(metaDescription?: string): {
  title?: string
  author?: string
  rawText?: string
} {
  if (!metaDescription) {
    return {}
  }

  const cleaned = metaDescription.replace(/\s+/g, ' ').trim()
  const parts = cleaned.split(/\s+-\s+/)
  const contentPart = parts[0]?.trim() || undefined
  const authorPart = parts[1]?.match(/(.+?)于\d{8}发布在抖音/)?.[1]?.trim()

  return {
    title: contentPart,
    author: authorPart,
    rawText: contentPart,
  }
}

function normalizeVisibleText(text: string): string {
  const normalized = text.replace(/\s+/g, ' ').trim()
  const scriptStart = normalized.search(/(?:!function\(|window\.|var\s+[a-zA-Z_$][\w$]*\s*=\s*function\()/)
  const trimmed = scriptStart >= 0 ? normalized.slice(0, scriptStart).trim() : normalized
  return trimmed.slice(0, 6000)
}

export function extractDouyinEntryUrl(input: string): string {
  const matches = input.match(/https:\/\/[^\s]+/g) || []

  for (const match of matches) {
    const normalized = match.replace(/[),.;!?]+$/g, '')

    try {
      const parsed = new URL(normalized)
      const hostname = parsed.hostname.toLowerCase()
      const isAllowedHost = hostname === 'douyin.com'
        || hostname === 'www.douyin.com'
        || hostname === 'v.douyin.com'
        || hostname === 'iesdouyin.com'
        || hostname === 'www.iesdouyin.com'

      if (parsed.protocol === 'https:' && isAllowedHost) {
        return normalized
      }
    } catch {
      continue
    }
  }

  throw new AppError('未能从分享文本中提取有效的抖音链接', 400)
}

function buildRequestHeaders(userAgent: string, referer: string, cookie: string | undefined): Record<string, string> {
  return {
    'User-Agent': userAgent,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    'Cache-Control': 'no-cache',
    Pragma: 'no-cache',
    Referer: referer,
    ...(cookie ? { Cookie: cookie } : {}),
  }
}

function getSessionConfig(): {
  mode: 'anonymous' | 'cookie_preferred' | 'cookie_required'
  cookie?: string
  desktopUserAgent: string
  mobileUserAgent: string
} {
  const cookie = env.DOUYIN_COOKIE
  const desktopUserAgent = env.DOUYIN_COOKIE_USER_AGENT || env.DOUYIN_USER_AGENT

  return {
    mode: env.DOUYIN_SESSION_MODE,
    cookie,
    desktopUserAgent,
    mobileUserAgent: mobileShareUserAgent,
  }
}

function hasSessionCookie(config: ReturnType<typeof getSessionConfig>): boolean {
  return Boolean(config.cookie)
}

function shouldTryCookieMode(config: ReturnType<typeof getSessionConfig>): boolean {
  return config.mode !== 'anonymous' && hasSessionCookie(config)
}

function shouldFallbackToAnonymous(config: ReturnType<typeof getSessionConfig>): boolean {
  return config.mode === 'cookie_preferred'
}

function summarizeCookie(cookie: string | undefined): {
  configured: boolean
  pairCount: number
} {
  if (!cookie) {
    return {
      configured: false,
      pairCount: 0,
    }
  }

  const pairCount = cookie
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .length

  return {
    configured: true,
    pairCount,
  }
}

function logFetchAttempt(event: string, payload: Record<string, unknown>): void {
  logger.info(payload, event)
}

function serializeError(error: unknown): Record<string, unknown> {
  if (error instanceof AppError) {
    return {
      name: error.name,
      message: error.message,
      statusCode: error.statusCode,
    }
  }

  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
    }
  }

  return {
    message: 'Unknown error',
  }
}

function logFetchFailure(event: string, payload: Record<string, unknown>, error: unknown): void {
  logger.warn({ ...payload, err: serializeError(error) }, event)
}

function summarizeResolvedUrl(url: string): { host: string, path: string } {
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

function summarizeMaterialForLog(material: DouyinSourceMaterial): Record<string, unknown> {
  return {
    resolvedTarget: summarizeResolvedUrl(material.resolvedUrl),
    videoId: material.videoId,
    fetchMode: material.fetchMode,
    fetchStage: material.fetchStage,
    usedSession: material.usedSession,
    attemptedSession: material.attemptedSession,
    isChallengePage: material.isChallengePage,
    challengeHints: material.challengeHints,
    isSharePage: material.resolvedUrl.includes('iesdouyin.com/share/video/'),
    pageJsonSnippetCount: material.pageJsonSnippets.length,
    browserJsonSnippetCount: material.browserJsonSnippets.length,
    networkJsonSnippetCount: material.networkJsonSnippets.length,
    visibleTextLength: material.visibleText.length,
    hasTitle: Boolean(material.title),
    hasAuthor: Boolean(material.author),
    hasMetaDescription: Boolean(material.metaDescription),
    hasCoverUrl: Boolean(material.coverUrl),
  }
}

function logSelectedMaterial(material: DouyinSourceMaterial): void {
  logger.info(summarizeMaterialForLog(material), 'Douyin resolve selected material')
}

function shouldPreferMaterial(candidate: DouyinSourceMaterial, current: DouyinSourceMaterial): boolean {
  if (candidate.isChallengePage !== current.isChallengePage) {
    return !candidate.isChallengePage
  }

  const candidateHasPlayableHints = candidate.networkJsonSnippets.length > 0 || candidate.browserJsonSnippets.length > 0
  const currentHasPlayableHints = current.networkJsonSnippets.length > 0 || current.browserJsonSnippets.length > 0
  if (candidateHasPlayableHints !== currentHasPlayableHints) {
    return candidateHasPlayableHints
  }

  const candidateHasTitle = Boolean(candidate.title)
  const currentHasTitle = Boolean(current.title)
  if (candidateHasTitle !== currentHasTitle) {
    return candidateHasTitle
  }

  const candidateIsSharePage = candidate.resolvedUrl.includes('iesdouyin.com/share/video/')
  const currentIsSharePage = current.resolvedUrl.includes('iesdouyin.com/share/video/')
  if (candidateIsSharePage !== currentIsSharePage) {
    return candidateIsSharePage
  }

  return candidate.visibleText.length > current.visibleText.length
}

function mergeMaterialFields(preferred: DouyinSourceMaterial, fallback: DouyinSourceMaterial): DouyinSourceMaterial {
  return {
    ...preferred,
    videoId: preferred.videoId || fallback.videoId,
    author: preferred.author || fallback.author,
    title: preferred.title || fallback.title,
    coverUrl: preferred.coverUrl || fallback.coverUrl,
    metaDescription: preferred.metaDescription || fallback.metaDescription,
    visibleText: preferred.visibleText || fallback.visibleText,
    pageJsonSnippets: mergeJsonSnippets(preferred.pageJsonSnippets, fallback.pageJsonSnippets),
    browserJsonSnippets: mergeJsonSnippets(preferred.browserJsonSnippets, fallback.browserJsonSnippets),
    networkJsonSnippets: mergeJsonSnippets(preferred.networkJsonSnippets, fallback.networkJsonSnippets),
    challengeHints: preferred.challengeHints.length > 0 ? preferred.challengeHints : fallback.challengeHints,
  }
}

function selectPreferredMaterial(current: DouyinSourceMaterial, candidate: DouyinSourceMaterial | undefined): DouyinSourceMaterial {
  if (!candidate) {
    return current
  }

  const preferred = shouldPreferMaterial(candidate, current) ? candidate : current
  const fallback = preferred === candidate ? current : candidate
  return mergeMaterialFields(preferred, fallback)
}

function rankJsonSnippet(content: string): number {
  let score = 0

  if (/aweme|aweme_detail|detail|videoDetail|itemInfo/i.test(content)) {
    score += 6
  }
  if (/desc|caption|author|nickname|unique_id/i.test(content)) {
    score += 4
  }
  if (/__INITIAL_STATE__|SIGI_STATE|__NEXT_DATA__|RENDER_DATA/i.test(content)) {
    score += 3
  }

  return score
}

function mergeJsonSnippets(primary: string[], extra: string[] = []): string[] {
  return [
    ...primary.map((content, index) => ({
      content,
      rank: rankJsonSnippet(content),
      sourcePriority: 0,
      index,
    })),
    ...extra.map((content, index) => ({
      content,
      rank: rankJsonSnippet(content),
      sourcePriority: 1,
      index,
    })),
  ]
    .sort((left, right) => {
      if (right.rank !== left.rank) {
        return right.rank - left.rank
      }
      if (left.sourcePriority !== right.sourcePriority) {
        return left.sourcePriority - right.sourcePriority
      }
      return left.index - right.index
    })
    .map((item) => item.content)
    .filter((content, index, array) => array.indexOf(content) === index)
    .slice(0, 20)
}

function parseSourceMaterial(
  sourceUrl: string,
  finalUrl: string,
  body: string,
  fetchMode: 'anonymous' | 'cookie' | 'storage_state',
  fetchStage: 'desktop_http' | 'mobile_http' | 'browser',
  extraPageJsonSnippets: string[] = [],
  extraNetworkJsonSnippets: string[] = [],
  extraMediaUrls: string[] = [],
): DouyinSourceMaterial {
  const parsedUrl = new URL(finalUrl)
  const isSharePage = parsedUrl.hostname.toLowerCase().endsWith('iesdouyin.com')
  const $ = cheerio.load(body)
  const pageTitle = $('title').text().trim() || undefined
  const title = extractMetaContent($, [
    'meta[property="og:title"]',
    'meta[name="title"]',
    'meta[name="twitter:title"]',
  ]) || pageTitle
  const metaDescription = extractMetaContent($, [
    'meta[name="description"]',
    'meta[property="og:description"]',
    'meta[name="twitter:description"]',
  ])
  const coverUrl = extractMetaContent($, [
    'meta[property="og:image"]',
    'meta[name="twitter:image"]',
  ])
  const author = extractMetaContent($, [
    'meta[name="author"]',
    'meta[property="og:site_name"]',
  ])
  const visibleText = normalizeVisibleText($('body').text())
  const normalizedTitle = title === '抖音-记录美好生活' ? undefined : title
  const normalizedMetaDescription = metaDescription === '抖音，记录美好生活' ? undefined : metaDescription
  const shareMeta = parseShareMetaDescription(normalizedMetaDescription)
  const hasVideoId = Boolean(extractVideoId(finalUrl))
  const looksLikeShareMetadata = isSharePage && (Boolean(normalizedMetaDescription) || hasVideoId)
  const contentText = [shareMeta.rawText, visibleText].filter(Boolean).join(' ')
  const pageJsonSnippets = mergeJsonSnippets(collectJsonSnippets(body), extraPageJsonSnippets)
  const browserJsonSnippets = fetchStage === 'browser' ? mergeJsonSnippets(extraPageJsonSnippets) : []
  const networkJsonSnippets = fetchStage === 'browser' ? mergeJsonSnippets(extraNetworkJsonSnippets) : []
  const { isChallengePage, challengeHints } = detectChallengePage(body, visibleText)

  if (!looksLikeShareMetadata && !contentText && !normalizedTitle && !normalizedMetaDescription && pageJsonSnippets.length === 0) {
    throw new AppError('未能从抖音页面提取有效内容', 502)
  }

  return {
    sourceUrl,
    resolvedUrl: finalUrl,
    videoId: extractVideoId(finalUrl),
    author: shareMeta.author || author,
    title: shareMeta.title || normalizedTitle,
    coverUrl,
    metaDescription: normalizedMetaDescription,
    visibleText: contentText.slice(0, 6000),
    pageJsonSnippets,
    browserJsonSnippets,
    networkJsonSnippets,
    mediaUrls: Array.from(new Set(extraMediaUrls)),
    isChallengePage,
    challengeHints,
    fetchMode,
    fetchStage,
    usedSession: fetchMode !== 'anonymous',
    attemptedSession: fetchMode !== 'anonymous',
  }
}

async function resolveDouyinSourceWithMode(
  url: string,
  fetchMode: 'anonymous' | 'cookie' | 'storage_state',
  cookie: string | undefined,
  desktopUserAgent: string,
  storageStatePath?: string,
): Promise<DouyinSourceMaterial> {
  const cookieSummary = summarizeCookie(cookie)

  logFetchAttempt('Douyin fetch start', {
    requestTarget: summarizeResolvedUrl(url),
    fetchMode,
    sessionConfigured: fetchMode === 'storage_state' ? Boolean(storageStatePath) : cookieSummary.configured,
    cookiePairCount: cookieSummary.pairCount,
    desktopUserAgent,
  })

  if (fetchMode === 'storage_state') {
    if (!storageStatePath) {
      throw new AppError('未找到可复用的抖音登录态', 502)
    }

    const browserResponse = await fetchPageWithBrowser(url, {
      desktopUserAgent,
      storageStatePath,
    })
    const browserMaterial = parseSourceMaterial(
      url,
      browserResponse.finalUrl,
      browserResponse.html,
      fetchMode,
      'browser',
      browserResponse.pageJsonSnippets,
      browserResponse.networkJsonSnippets,
      browserResponse.mediaUrls,
    )

    logFetchAttempt('Douyin fetch stage result', summarizeMaterialForLog(browserMaterial))

    return browserMaterial
  }

  let initialMaterial: DouyinSourceMaterial

  try {
    const initialResponse = await fetchText(
      url,
      {
        headers: buildRequestHeaders(desktopUserAgent, 'https://www.douyin.com/', cookie),
      },
      env.DOUYIN_FETCH_TIMEOUT_MS,
    )

    initialMaterial = parseSourceMaterial(url, initialResponse.finalUrl, initialResponse.body, fetchMode, 'desktop_http')
  } catch (error: unknown) {
    logFetchFailure('Douyin desktop fetch failed', {
      requestTarget: summarizeResolvedUrl(url),
      fetchMode,
      fetchStage: 'desktop_http',
    }, error)
    throw error
  }

  logFetchAttempt('Douyin fetch stage result', summarizeMaterialForLog(initialMaterial))

  if (
    initialMaterial.resolvedUrl.includes('iesdouyin.com/share/video/')
    && initialMaterial.title
    && !initialMaterial.isChallengePage
  ) {
    return initialMaterial
  }

  let bestMaterial = initialMaterial
  let mobileShareMaterial: DouyinSourceMaterial | undefined

  try {
    const mobileShareResponse = await fetchText(
      url,
      {
        headers: buildRequestHeaders(mobileShareUserAgent, 'https://www.iesdouyin.com/', cookie),
      },
      env.DOUYIN_FETCH_TIMEOUT_MS,
    )

    mobileShareMaterial = parseSourceMaterial(url, mobileShareResponse.finalUrl, mobileShareResponse.body, fetchMode, 'mobile_http')

    logFetchAttempt('Douyin fetch stage result', summarizeMaterialForLog(mobileShareMaterial))

    if (
      mobileShareMaterial.resolvedUrl.includes('iesdouyin.com/share/video/')
      && mobileShareMaterial.title
      && !mobileShareMaterial.isChallengePage
    ) {
      return mobileShareMaterial
    }

    bestMaterial = selectPreferredMaterial(bestMaterial, mobileShareMaterial)
  } catch (error: unknown) {
    logFetchFailure('Douyin mobile fetch failed', {
      requestTarget: summarizeResolvedUrl(url),
      fetchMode,
      fetchStage: 'mobile_http',
    }, error)
  }

  try {
    const browserResponse = await fetchPageWithBrowser(url, {
      desktopUserAgent,
      cookie,
      storageStatePath,
    })
    const browserMaterial = parseSourceMaterial(
      url,
      browserResponse.finalUrl,
      browserResponse.html,
      fetchMode,
      'browser',
      browserResponse.pageJsonSnippets,
      browserResponse.networkJsonSnippets,
      browserResponse.mediaUrls,
    )

    logFetchAttempt('Douyin fetch stage result', summarizeMaterialForLog(browserMaterial))

    return selectPreferredMaterial(bestMaterial, browserMaterial)
  } catch (error: unknown) {
    logFetchFailure('Douyin browser fetch failed', {
      requestTarget: summarizeResolvedUrl(url),
      fetchMode,
      fetchStage: 'browser',
    }, error)

    return bestMaterial
  }
}

function normalizeEscapedUrlContent(content: string): string {
  return content
    .replace(/\\u002F/g, '/')
    .replace(/\\u0026/g, '&')
    .replace(/\\\//g, '/')
}

function isPlayableVideoMediaUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    const hostname = parsed.hostname.toLowerCase()
    return hostname.includes('zjcdn.com') || hostname.includes('douyinvod.com') || hostname.includes('byteimg.com') || hostname.includes('bytedance.com')
  } catch {
    return false
  }
}

function extractPlayAddressFromSnippet(content: string): string | undefined {
  const normalizedContent = normalizeEscapedUrlContent(content)
  const matches = [
    normalizedContent.match(/https?:\/\/[^"'\\]+playwm[^"'\\]+/i),
    normalizedContent.match(/https?:\/\/[^"'\\]+play(?:\/|\?)[^"'\\]*/i),
    normalizedContent.match(/https?:\/\/[^"'\\]+download[^"'\\]+/i),
  ]

  const directMatch = matches.find(Boolean)?.[0]
  if (directMatch) {
    return directMatch
  }

  try {
    const parsed = JSON.parse(content) as Record<string, unknown>
    const serialized = normalizeEscapedUrlContent(JSON.stringify(parsed))
    return serialized.match(/https?:\/\/[^"'\\]+(?:playwm|play(?:\/|\?)|download)[^"'\\]*/i)?.[0]
  } catch {
    return undefined
  }
}

function summarizePlayableVideoUrl(url: string): { host: string, path: string } {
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

function buildVideoAsset(
  source: DouyinSourceMaterial,
  playableVideoUrl: string,
  fetchStage: DouyinVideoAsset['fetchStage'],
  snippetRank: number,
): DouyinVideoAsset {
  return {
    sourceUrl: source.sourceUrl,
    resolvedUrl: source.resolvedUrl,
    videoId: source.videoId,
    coverUrl: source.coverUrl,
    playableVideoUrl,
    requestHeaders: {
      'User-Agent': env.DOUYIN_USER_AGENT,
      Referer: source.resolvedUrl,
    },
    usedSession: source.usedSession,
    fetchStage,
    snippetRank,
  }
}

export function resolveDouyinVideoAsset(source: DouyinSourceMaterial): DouyinVideoAsset {
  for (const [index, mediaUrl] of source.mediaUrls.entries()) {
    if (!isPlayableVideoMediaUrl(mediaUrl)) {
      continue
    }

    const asset = buildVideoAsset(source, mediaUrl, 'browser_network', index)
    logger.info({
      resolvedTarget: summarizeResolvedUrl(source.resolvedUrl),
      videoId: source.videoId,
      fetchStage: asset.fetchStage,
      snippetRank: asset.snippetRank,
      playableTarget: summarizePlayableVideoUrl(asset.playableVideoUrl),
      selectedBy: 'browser_media_response',
    }, 'Douyin video asset selected')
    return asset
  }

  const snippetGroups: Array<{ snippets: string[], fetchStage: DouyinVideoAsset['fetchStage'] }> = [
    { snippets: source.networkJsonSnippets, fetchStage: 'browser_network' },
    { snippets: source.browserJsonSnippets, fetchStage: 'browser_json' },
    { snippets: source.pageJsonSnippets, fetchStage: 'page_json' },
  ]

  for (const group of snippetGroups) {
    for (const [index, snippet] of group.snippets.entries()) {
      const playableVideoUrl = extractPlayAddressFromSnippet(snippet)
      if (!playableVideoUrl) {
        continue
      }

      const asset = buildVideoAsset(source, playableVideoUrl, group.fetchStage, index)
      logger.info({
        resolvedTarget: summarizeResolvedUrl(source.resolvedUrl),
        videoId: source.videoId,
        fetchStage: asset.fetchStage,
        snippetRank: asset.snippetRank,
        playableTarget: summarizePlayableVideoUrl(asset.playableVideoUrl),
      }, 'Douyin video asset selected')
      return asset
    }
  }

  throw new AppError('未能从抖音页面或浏览器响应中解析到可下载视频地址', 502)
}

export async function resolveDouyinSource(url: string): Promise<DouyinSourceMaterial> {
  const sessionConfig = getSessionConfig()
  const storageStatePath = await getPersistedDouyinStorageStatePath()

  logFetchAttempt('Douyin resolve request', {
    requestTarget: summarizeResolvedUrl(url),
    sessionMode: sessionConfig.mode,
    hasCookie: hasSessionCookie(sessionConfig),
    hasPersistedSession: Boolean(storageStatePath),
    desktopUserAgent: sessionConfig.desktopUserAgent,
    mobileUserAgent: sessionConfig.mobileUserAgent,
  })

  if (sessionConfig.mode === 'cookie_required' && !hasSessionCookie(sessionConfig) && !storageStatePath) {
    throw new AppError('当前已启用 cookie_required，但既没有 DOUYIN_COOKIE，也没有可复用的登录态', 500)
  }

  let attemptedSession = false
  let sessionBackedMaterial: DouyinSourceMaterial | undefined

  if (storageStatePath) {
    attemptedSession = true

    try {
      const storageMaterial = await resolveDouyinSourceWithMode(
        url,
        'storage_state',
        undefined,
        sessionConfig.desktopUserAgent,
        storageStatePath,
      )

      if (!storageMaterial.isChallengePage) {
        await markDouyinSessionUsed()
        logSelectedMaterial(storageMaterial)
        return storageMaterial
      }

      sessionBackedMaterial = storageMaterial
      await markDouyinSessionExpired('当前登录态仍命中抖音校验页，请重新扫码登录。')
      logFetchAttempt('Douyin persisted session returned challenge page', {
        requestTarget: summarizeResolvedUrl(url),
        resolvedTarget: summarizeResolvedUrl(storageMaterial.resolvedUrl),
        challengeHints: storageMaterial.challengeHints,
        fetchStage: storageMaterial.fetchStage,
      })
    } catch (error: unknown) {
      logFetchFailure('Douyin persisted session fetch failed', {
        requestTarget: summarizeResolvedUrl(url),
      }, error)
    }
  }

  if (shouldTryCookieMode(sessionConfig)) {
    attemptedSession = true

    try {
      const cookieMaterial = await resolveDouyinSourceWithMode(url, 'cookie', sessionConfig.cookie, sessionConfig.desktopUserAgent)
      if (!cookieMaterial.isChallengePage || !shouldFallbackToAnonymous(sessionConfig)) {
        logSelectedMaterial(cookieMaterial)
        return cookieMaterial
      }

      sessionBackedMaterial = sessionBackedMaterial
        ? selectPreferredMaterial(sessionBackedMaterial, cookieMaterial)
        : cookieMaterial

      logFetchAttempt('Douyin cookie fetch returned challenge page', {
        requestTarget: summarizeResolvedUrl(url),
        resolvedTarget: summarizeResolvedUrl(cookieMaterial.resolvedUrl),
        challengeHints: cookieMaterial.challengeHints,
        fetchStage: cookieMaterial.fetchStage,
      })
    } catch (error: unknown) {
      logFetchFailure('Douyin cookie fetch failed', {
        requestTarget: summarizeResolvedUrl(url),
      }, error)

      if (!shouldFallbackToAnonymous(sessionConfig)) {
        throw new AppError('登录态抓取失败，请检查 DOUYIN_COOKIE 是否有效', 502)
      }
    }
  }

  try {
    const anonymousMaterial = await resolveDouyinSourceWithMode(url, 'anonymous', undefined, env.DOUYIN_USER_AGENT)
    const selectedMaterial = attemptedSession
      ? {
          ...anonymousMaterial,
          attemptedSession: true,
        }
      : anonymousMaterial

    logSelectedMaterial(selectedMaterial)
    return selectedMaterial
  } catch (error: unknown) {
    if (sessionBackedMaterial) {
      logFetchFailure('Douyin anonymous fallback failed after session attempt', {
        requestTarget: summarizeResolvedUrl(url),
      }, error)

      logSelectedMaterial(sessionBackedMaterial)
      return sessionBackedMaterial
    }

    throw error
  }
}

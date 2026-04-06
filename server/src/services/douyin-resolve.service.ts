import * as cheerio from 'cheerio'
import { fetchPageWithBrowser } from '../lib/browser.js'
import { env } from '../lib/env.js'
import { AppError } from '../lib/errors.js'
import { fetchText } from '../lib/http.js'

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
  isChallengePage: boolean
  challengeHints: string[]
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
    })
    .slice(0, 10)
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

function parseSourceMaterial(sourceUrl: string, finalUrl: string, body: string): DouyinSourceMaterial {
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
  const pageJsonSnippets = collectJsonSnippets(body)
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
    isChallengePage,
    challengeHints,
  }
}

export async function resolveDouyinSource(url: string): Promise<DouyinSourceMaterial> {
  const initialResponse = await fetchText(
    url,
    {
      headers: {
        'User-Agent': env.DOUYIN_USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
        Referer: 'https://www.douyin.com/',
      },
    },
    env.DOUYIN_FETCH_TIMEOUT_MS,
  )

  let initialMaterial = parseSourceMaterial(url, initialResponse.finalUrl, initialResponse.body)
  if (initialMaterial.resolvedUrl.includes('iesdouyin.com/share/video/') && initialMaterial.title) {
    return initialMaterial
  }

  if (!initialMaterial.isChallengePage) {
    const mobileShareResponse = await fetchText(
      url,
      {
        headers: {
          'User-Agent': mobileShareUserAgent,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache',
          Referer: 'https://www.iesdouyin.com/',
        },
      },
      env.DOUYIN_FETCH_TIMEOUT_MS,
    )

    const mobileShareMaterial = parseSourceMaterial(url, mobileShareResponse.finalUrl, mobileShareResponse.body)
    if (mobileShareMaterial.resolvedUrl.includes('iesdouyin.com/share/video/') && mobileShareMaterial.title) {
      return mobileShareMaterial
    }

    return initialMaterial
  }

  try {
    const browserResponse = await fetchPageWithBrowser(url)
    initialMaterial = parseSourceMaterial(url, browserResponse.finalUrl, browserResponse.html)
    return initialMaterial
  } catch {
    return initialMaterial
  }
}

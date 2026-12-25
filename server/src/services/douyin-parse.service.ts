interface ParsedPersonInfo {
  name?: string
  gender?: string
  ageRange?: string
  appearance?: string[]
  outfit?: string[]
  actions?: string[]
  personality?: string[]
}

interface ParsedSceneInfo {
  location?: string
  setting?: string
  timeOfDay?: string
  atmosphere?: string[]
  props?: string[]
  cameraLanguage?: string[]
}

interface ParsedCopyInfo {
  rawText?: string
  hooks?: string[]
  sellingPoints?: string[]
  callToAction?: string
  tone?: string[]
}

interface ParsedDouyinPayload {
  sourceUrl: string
  platform: 'douyin'
  videoId?: string
  author?: string
  title?: string
  coverUrl?: string
  localVideoUrl?: string
  people: ParsedPersonInfo[]
  scenes: ParsedSceneInfo[]
  copy: ParsedCopyInfo
  summary?: string
  summarySource?: 'challenge_notice' | 'model' | 'media_fallback' | 'page_fallback'
  rawTranscript?: string
  parseStatus?: 'complete' | 'challenge_partial' | 'fallback_partial'
  fallbackFieldsUsed?: {
    people?: boolean
    scenes?: boolean
    copy?: boolean
    transcript?: boolean
  }
  artifactId?: string
  cleanupToken?: string
  hasRetainedArtifacts?: boolean
  cleanupStatus?: 'pending' | 'deleted'
  hasVideoArtifacts?: boolean
  usedVideoAnalysis?: boolean
}

export interface ExtractedDouyinVideoPayload {
  sourceUrl: string
  platform: 'douyin'
  videoId?: string
  author?: string
  title?: string
  coverUrl?: string
  proxyVideoUrl: string
  usedSession: boolean
  fetchStage: 'page_json' | 'browser_json' | 'browser_network'
}

interface SummarySelectionResult {
  summary?: string
  summarySource?: ParsedDouyinPayload['summarySource']
}

interface MergedCopyResult {
  copy: ParsedCopyInfo
  usedFallback: boolean
}
import { AppError } from '../lib/errors.js'
import { logger } from '../lib/logger.js'
import { createDouyinArtifacts, removeDouyinArtifactsIfExists } from './douyin-media.service.js'
import { createDouyinProxyToken } from './douyin-proxy.service.js'
import { extractDouyinEntryUrl, resolveDouyinSource, resolveDouyinVideoAsset } from './douyin-resolve.service.js'
import { extractStructuredContent, isRetryableModelExtractionError } from './model-extract.service.js'

function sanitizeFallbackText(text: string | undefined): string | undefined {
  if (!text) {
    return undefined
  }

  const normalized = text.replace(/\s+/g, ' ').trim()
  if (!normalized) {
    return undefined
  }

  const scriptMarkers = [
    'var glb;',
    '_$jsvmprt=function',
    'window.WAFJS',
    'verifyCenter',
    'argus-csp-token',
  ]

  const markerPositions = scriptMarkers
    .map((marker) => normalized.indexOf(marker))
    .filter((position) => position >= 0)

  const cleaned = markerPositions.length > 0
    ? normalized.slice(0, Math.min(...markerPositions)).trim()
    : normalized

  return cleaned || undefined
}

function extractHashtags(text: string): string[] {
  const matches = text.match(/#([^#\s，。！？!,]+)/g) || []
  return Array.from(new Set(matches.map((tag) => tag.slice(1).trim()).filter(Boolean)))
}

function classifyHashtags(hashtags: string[]): {
  people: string[]
  sceneAtmosphere: string[]
  sellingPoints: string[]
  tone: string[]
} {
  const tone = hashtags.filter((tag) => /治愈|搞笑|热血|高级|浪漫|可爱|国风|日常/.test(tag))
  const sceneAtmosphere = hashtags.filter((tag) => /校园|办公室|户外|海边|街头|厨房|卧室|旅行|露营|咖啡|夜景|古风|夏日|冬日/.test(tag))
  const excludedPeopleTags = hashtags.filter((tag) => /计划|创作团|成长|日常|攻略|教程|记录|合集|作品|荣耀|官方|活动|挑战|话题/.test(tag))
  const people = hashtags.filter((tag) => {
    if (sceneAtmosphere.includes(tag) || tone.includes(tag) || excludedPeopleTags.includes(tag)) {
      return false
    }

    return /老师|同学|姐姐|哥哥|宝宝|女孩|男孩|李白|韩信|貂蝉|菠萝仔|小乔|妲己|露娜|鲁班|阿离|孙尚香/.test(tag)
  })
  const sellingPoints = hashtags.filter((tag) => !people.includes(tag) && !sceneAtmosphere.includes(tag) && !tone.includes(tag))

  return {
    people,
    sceneAtmosphere,
    sellingPoints,
    tone,
  }
}

function buildFallbackPeople(author: string | undefined, peopleTags: string[]): ParsedPersonInfo[] {
  const names = [author, ...peopleTags].filter(Boolean) as string[]
  return Array.from(new Set(names)).map((name) => ({ name }))
}

function buildFallbackScenes(sceneAtmosphere: string[]): ParsedSceneInfo[] {
  if (sceneAtmosphere.length === 0) {
    return []
  }

  return [{ atmosphere: sceneAtmosphere }]
}

function buildFallbackCopy(rawText: string | undefined, sellingPoints: string[], tone: string[]): ParsedCopyInfo {
  return {
    rawText,
    hooks: rawText ? [rawText] : [],
    sellingPoints,
    tone,
  }
}

function hasCopyContent(copy: ParsedCopyInfo): boolean {
  return Boolean(copy.rawText || copy.hooks?.length || copy.sellingPoints?.length || copy.callToAction || copy.tone?.length)
}

function deriveFallbackRawText(source: Awaited<ReturnType<typeof resolveDouyinSource>>): string | undefined {
  const sanitizedTitle = sanitizeFallbackText(source.title)?.slice(0, 1200)
  const sanitizedMetaDescription = sanitizeFallbackText(source.metaDescription)?.slice(0, 1200)
  const sanitizedVisibleText = sanitizeFallbackText(source.visibleText)?.slice(0, 1200)

  return sanitizedTitle || sanitizedMetaDescription || sanitizedVisibleText || undefined
}

function deriveFallbackCopy(source: Awaited<ReturnType<typeof resolveDouyinSource>>): ParsedCopyInfo {
  const sanitizedVisibleText = sanitizeFallbackText(source.visibleText)
  const hashtags = extractHashtags(source.title || source.metaDescription || sanitizedVisibleText || '')
  const classified = classifyHashtags(hashtags)
  const rawText = deriveFallbackRawText(source)

  return buildFallbackCopy(rawText, classified.sellingPoints, classified.tone)
}

function deriveFallbackTranscript(source: Awaited<ReturnType<typeof resolveDouyinSource>>): string | undefined {
  const sanitizedVisibleText = sanitizeFallbackText(source.visibleText)?.slice(0, 1200)
  return sanitizedVisibleText || deriveFallbackRawText(source)
}

function stripHashPrefix(value: string): string {
  return value.replace(/^#+/, '').trim()
}

function normalizeComparisonKey(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function normalizeMergedItem(value: string, options?: { stripHashPrefix?: boolean }): string {
  const trimmed = value.trim()
  return options?.stripHashPrefix ? stripHashPrefix(trimmed) : trimmed
}

function mergeStringArray(...args: Array<string[] | undefined | { stripHashPrefix?: boolean }>): string[] {
  const maybeOptions = args[args.length - 1]
  const options = typeof maybeOptions === 'object' && maybeOptions !== null && !Array.isArray(maybeOptions)
    ? maybeOptions as { stripHashPrefix?: boolean }
    : undefined
  const values = options ? args.slice(0, -1) : args

  const merged = values
    .flatMap((value) => Array.isArray(value) ? value : [])
    .map((item) => normalizeMergedItem(item, options))
    .filter(Boolean)

  const deduped = new Map<string, string>()

  for (const item of merged) {
    const key = normalizeComparisonKey(item)
    if (!deduped.has(key)) {
      deduped.set(key, item)
    }
  }

  return Array.from(deduped.values())
}

function normalizeCopyRawText(rawText: string | undefined, hooks: string[]): string | undefined {
  const normalizedRawText = rawText?.trim()
  if (normalizedRawText) {
    return normalizedRawText
  }

  return hooks[0]
}

function normalizeTranscriptText(rawTranscript: string | undefined): string | undefined {
  const normalized = rawTranscript?.trim()
  return normalized || undefined
}

function hasPrimaryCopyText(copy: ParsedCopyInfo, hooks: string[]): boolean {
  return Boolean(copy.rawText?.trim() || hooks.length > 0)
}

function mergeCopyWithFallback(copy: ParsedCopyInfo, fallbackCopy: ParsedCopyInfo, transcriptText?: string): MergedCopyResult {
  const primaryHooks = mergeStringArray(copy.hooks, copy.rawText ? [copy.rawText] : undefined, transcriptText ? [transcriptText] : undefined)
  const fallbackHooks = mergeStringArray(fallbackCopy.hooks, fallbackCopy.rawText ? [fallbackCopy.rawText] : undefined)
  const hasPrimaryText = hasPrimaryCopyText(copy, primaryHooks) || Boolean(transcriptText?.trim())
  const usedFallbackForText = !hasPrimaryText && fallbackHooks.length > 0
  const hooks = primaryHooks.length > 0 ? primaryHooks : fallbackHooks
  const sellingPoints = mergeStringArray(copy.sellingPoints, fallbackCopy.sellingPoints, { stripHashPrefix: true })
  const rawText = normalizeCopyRawText(copy.rawText || transcriptText, primaryHooks)
    || (usedFallbackForText ? normalizeCopyRawText(fallbackCopy.rawText, fallbackHooks) : undefined)
  const callToAction = copy.callToAction || fallbackCopy.callToAction
  const tone = mergeStringArray(copy.tone, fallbackCopy.tone)

  return {
    copy: {
      rawText,
      hooks,
      sellingPoints,
      callToAction,
      tone,
    },
    usedFallback: usedFallbackForText
      || sellingPoints.length > (copy.sellingPoints?.length || 0)
      || Boolean(!copy.callToAction && callToAction)
      || tone.length > (copy.tone?.length || 0),
  }
}

function buildArtifactVideoUrl(artifactId: string | undefined, hasRetainedArtifacts: boolean | undefined, cleanupStatus: ParsedDouyinPayload['cleanupStatus']): string | undefined {
  if (!artifactId || !hasRetainedArtifacts || cleanupStatus === 'deleted') {
    return undefined
  }

  return `/api/douyin/artifacts/${artifactId}/video`
}

function buildChallengeSummary(source: Awaited<ReturnType<typeof resolveDouyinSource>>): SummarySelectionResult {
  return {
    summary: source.attemptedSession
      ? `当前抓到的是抖音安全校验页，已尝试登录态抓取但仍未获取真实视频正文。命中特征：${source.challengeHints.join('、') || '未识别'}。`
      : `当前抓到的是抖音安全校验页，尚未获取真实视频正文。命中特征：${source.challengeHints.join('、') || '未识别'}。`,
    summarySource: 'challenge_notice',
  }
}

function selectFallbackSummary(source: Awaited<ReturnType<typeof resolveDouyinSource>>): SummarySelectionResult {
  return {
    summary: source.title
      ? source.usedSession
        ? '已通过登录态抓取到基础文案与作者信息，结构化人物和场景暂按兜底结果返回。'
        : '已从抖音分享页提取到基础文案与作者信息，结构化人物和场景暂按兜底结果返回。'
      : '已提取到部分分享页信息，但模型结构化抽取暂未完成。',
    summarySource: 'page_fallback',
  }
}

function selectParsedSummary(
  source: Awaited<ReturnType<typeof resolveDouyinSource>>,
  extractedSummary: string | undefined,
): SummarySelectionResult {
  if (source.isChallengePage) {
    return buildChallengeSummary(source)
  }

  const normalizedExtractedSummary = extractedSummary?.trim()
  if (normalizedExtractedSummary) {
    return {
      summary: normalizedExtractedSummary,
      summarySource: 'model',
    }
  }

  return {
    summary: '已结合页面信息与已下载的关键帧素材完成结构化整理。',
    summarySource: 'media_fallback',
  }
}

function summarizeResolvedTarget(url: string): { host: string, path: string } {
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

function logParseDecision(source: Awaited<ReturnType<typeof resolveDouyinSource>>, payload: {
  parseStatus?: ParsedDouyinPayload['parseStatus']
  usedFallback: boolean
  fallbackFieldsUsed?: ParsedDouyinPayload['fallbackFieldsUsed']
  peopleCount: number
  scenesCount: number
  hasCopy: boolean
}): void {
  logger.info({
    resolvedTarget: summarizeResolvedTarget(source.resolvedUrl),
    videoId: source.videoId,
    fetchMode: source.fetchMode,
    fetchStage: source.fetchStage,
    usedSession: source.usedSession,
    attemptedSession: source.attemptedSession,
    isChallengePage: source.isChallengePage,
    parseStatus: payload.parseStatus,
    usedFallback: payload.usedFallback,
    fallbackFieldsUsed: payload.fallbackFieldsUsed,
    peopleCount: payload.peopleCount,
    scenesCount: payload.scenesCount,
    hasCopy: payload.hasCopy,
  }, 'Douyin parse result summary')
}

function buildFallbackPayload(source: Awaited<ReturnType<typeof resolveDouyinSource>>): ParsedDouyinPayload {
  const sanitizedVisibleText = sanitizeFallbackText(source.visibleText)
  const hashtags = extractHashtags(source.title || source.metaDescription || sanitizedVisibleText || '')
  const classified = classifyHashtags(hashtags)
  const rawTranscript = deriveFallbackTranscript(source)
  const summarySelection = source.isChallengePage
    ? buildChallengeSummary(source)
    : selectFallbackSummary(source)

  const people = buildFallbackPeople(source.author, classified.people)
  const scenes = buildFallbackScenes(classified.sceneAtmosphere)
  const copy = deriveFallbackCopy(source)

  const payload: ParsedDouyinPayload = {
    sourceUrl: source.sourceUrl,
    platform: 'douyin',
    videoId: source.videoId,
    author: source.author,
    title: source.title,
    coverUrl: source.coverUrl,
    people,
    scenes,
    copy,
    summary: summarySelection.summary,
    summarySource: summarySelection.summarySource,
    rawTranscript,
    parseStatus: source.isChallengePage ? 'challenge_partial' : 'fallback_partial',
    fallbackFieldsUsed: {
      people: people.length > 0,
      scenes: scenes.length > 0,
      copy: hasCopyContent(copy),
      transcript: Boolean(rawTranscript),
    },
  }

  logParseDecision(source, {
    parseStatus: payload.parseStatus,
    usedFallback: true,
    fallbackFieldsUsed: payload.fallbackFieldsUsed,
    peopleCount: payload.people.length,
    scenesCount: payload.scenes.length,
    hasCopy: hasCopyContent(payload.copy),
  })

  return payload
}

export async function extractDouyinVideo(input: string): Promise<ExtractedDouyinVideoPayload> {
  const entryUrl = extractDouyinEntryUrl(input)
  const source = await resolveDouyinSource(entryUrl)
  const videoAsset = resolveDouyinVideoAsset(source)
  const proxyToken = createDouyinProxyToken({
    playableVideoUrl: videoAsset.playableVideoUrl,
    requestHeaders: videoAsset.requestHeaders,
  })

  return {
    sourceUrl: source.sourceUrl,
    platform: 'douyin',
    videoId: source.videoId,
    author: source.author,
    title: source.title,
    coverUrl: source.coverUrl,
    proxyVideoUrl: `/api/douyin/proxy/${encodeURIComponent(proxyToken)}`,
    usedSession: videoAsset.usedSession,
    fetchStage: videoAsset.fetchStage,
  }
}

export async function parseDouyinUrl(input: string): Promise<ParsedDouyinPayload> {
  const entryUrl = extractDouyinEntryUrl(input)
  const source = await resolveDouyinSource(entryUrl)
  let artifactIdToCleanup: string | undefined
  let retainedArtifactSummary: {
    artifactId: string
    cleanupToken: string
    hasRetainedArtifacts: boolean
    cleanupStatus: 'pending' | 'deleted'
  } | undefined

  try {
    const videoAsset = resolveDouyinVideoAsset(source)
    const artifactContext = await createDouyinArtifacts(videoAsset)
    artifactIdToCleanup = artifactContext.summary.artifactId
    retainedArtifactSummary = {
      artifactId: artifactContext.summary.artifactId,
      cleanupToken: artifactContext.summary.cleanupToken,
      hasRetainedArtifacts: artifactContext.summary.hasRetainedArtifacts,
      cleanupStatus: artifactContext.summary.cleanupStatus,
    }

    const extracted = await extractStructuredContent(source, {
      normalizedVideoPath: artifactContext.normalizedVideoPath,
      audioPath: artifactContext.audioPath,
      framePaths: artifactContext.framePaths,
      artifactId: artifactContext.summary.artifactId,
      originalVideoBytes: artifactContext.summary.originalVideoBytes,
      normalizedVideoBytes: artifactContext.summary.normalizedVideoBytes,
      audioBytes: artifactContext.summary.audioBytes,
      frameCount: artifactContext.summary.frameCount,
      videoDurationSeconds: artifactContext.summary.videoDurationSeconds,
      videoWidth: artifactContext.summary.videoWidth,
      videoHeight: artifactContext.summary.videoHeight,
    })
    const extractedTranscript = normalizeTranscriptText(sanitizeFallbackText(extracted.rawTranscript))
    const fallbackCopy = deriveFallbackCopy(source)
    const mergedCopy = mergeCopyWithFallback({
      rawText: extracted.copy.rawText,
      hooks: extracted.copy.hooks || [],
      sellingPoints: extracted.copy.sellingPoints || [],
      callToAction: extracted.copy.callToAction,
      tone: extracted.copy.tone || [],
    }, fallbackCopy, extractedTranscript)
    const copy = mergedCopy.copy
    const fallbackTranscript = deriveFallbackTranscript(source)
    const summarySelection = source.isChallengePage
      ? buildChallengeSummary(source)
      : selectParsedSummary(source, extracted.summary)
    const usesFallbackTranscript = Boolean(!extractedTranscript && fallbackTranscript)
    const rawTranscript = usesFallbackTranscript ? fallbackTranscript : extractedTranscript
    const usesFallbackCopy = mergedCopy.usedFallback
    const usedFallback = usesFallbackCopy || usesFallbackTranscript
    const fallbackFieldsUsed = source.isChallengePage || usedFallback
      ? {
          people: false,
          scenes: false,
          copy: usesFallbackCopy,
          transcript: usesFallbackTranscript,
        }
      : undefined
    const parseStatus: ParsedDouyinPayload['parseStatus'] = source.isChallengePage
      ? 'challenge_partial'
      : usedFallback
        ? 'fallback_partial'
        : 'complete'

    const payload: ParsedDouyinPayload = {
      sourceUrl: source.sourceUrl,
      platform: 'douyin',
      videoId: source.videoId,
      author: source.author,
      title: source.title,
      coverUrl: source.coverUrl,
      people: extracted.people,
      scenes: extracted.scenes,
      copy,
      summary: summarySelection.summary,
      summarySource: summarySelection.summarySource,
      rawTranscript,
      parseStatus,
      fallbackFieldsUsed,
      localVideoUrl: buildArtifactVideoUrl(
        artifactContext.summary.artifactId,
        artifactContext.summary.hasRetainedArtifacts,
        artifactContext.summary.cleanupStatus,
      ),
      artifactId: artifactContext.summary.artifactId,
      cleanupToken: artifactContext.summary.cleanupToken,
      hasRetainedArtifacts: artifactContext.summary.hasRetainedArtifacts,
      cleanupStatus: artifactContext.summary.cleanupStatus,
      hasVideoArtifacts: true,
      usedVideoAnalysis: true,
    }

    logParseDecision(source, {
      parseStatus: payload.parseStatus,
      usedFallback,
      fallbackFieldsUsed: payload.fallbackFieldsUsed,
      peopleCount: payload.people.length,
      scenesCount: payload.scenes.length,
      hasCopy: hasCopyContent(payload.copy),
    })

    return payload
  } catch (error: unknown) {
    logger.warn({
      resolvedTarget: summarizeResolvedTarget(source.resolvedUrl),
      videoId: source.videoId,
      artifactIdToCleanup,
      err: error instanceof Error
        ? {
            name: error.name,
            message: error.message,
          }
        : {
            message: 'Unknown error',
          },
    }, 'Douyin parse pipeline failed, falling back')

    const shouldRetainArtifacts = isRetryableModelExtractionError(error)

    if (artifactIdToCleanup && !shouldRetainArtifacts) {
      await removeDouyinArtifactsIfExists(artifactIdToCleanup)
    }

    if (error instanceof AppError) {
      const fallbackPayload = buildFallbackPayload(source)
      return {
        ...fallbackPayload,
        localVideoUrl: buildArtifactVideoUrl(
          shouldRetainArtifacts ? retainedArtifactSummary?.artifactId : undefined,
          shouldRetainArtifacts ? retainedArtifactSummary?.hasRetainedArtifacts : false,
          shouldRetainArtifacts ? retainedArtifactSummary?.cleanupStatus : undefined,
        ),
        artifactId: shouldRetainArtifacts ? retainedArtifactSummary?.artifactId : undefined,
        cleanupToken: shouldRetainArtifacts ? retainedArtifactSummary?.cleanupToken : undefined,
        hasRetainedArtifacts: shouldRetainArtifacts ? retainedArtifactSummary?.hasRetainedArtifacts : false,
        cleanupStatus: shouldRetainArtifacts ? retainedArtifactSummary?.cleanupStatus : undefined,
        hasVideoArtifacts: shouldRetainArtifacts,
        usedVideoAnalysis: false,
      }
    }

    throw error
  }
}

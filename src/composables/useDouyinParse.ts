import { ref } from 'vue'
import type {
  ApiResponse,
  DouyinArtifactCleanupResult,
  ExtractedDouyinVideoPayload,
  ParsedCopyInfo,
  ParsedDouyinPayload,
  ParsedPersonInfo,
  ParsedSceneInfo,
} from '../types/douyin'

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return []
  }

  return value.filter((item): item is string => typeof item === 'string')
}

function normalizePerson(value: unknown): ParsedPersonInfo {
  const person = isPlainObject(value) ? value : {}
  return {
    name: typeof person.name === 'string' ? person.name : undefined,
    gender: typeof person.gender === 'string' ? person.gender : undefined,
    ageRange: typeof person.ageRange === 'string' ? person.ageRange : undefined,
    appearance: asStringArray(person.appearance),
    outfit: asStringArray(person.outfit),
    actions: asStringArray(person.actions),
    personality: asStringArray(person.personality),
  }
}

function normalizeScene(value: unknown): ParsedSceneInfo {
  const scene = isPlainObject(value) ? value : {}
  return {
    location: typeof scene.location === 'string' ? scene.location : undefined,
    setting: typeof scene.setting === 'string' ? scene.setting : undefined,
    timeOfDay: typeof scene.timeOfDay === 'string' ? scene.timeOfDay : undefined,
    atmosphere: asStringArray(scene.atmosphere),
    props: asStringArray(scene.props),
    cameraLanguage: asStringArray(scene.cameraLanguage),
  }
}

function normalizeCopy(value: unknown): ParsedCopyInfo {
  const copy = isPlainObject(value) ? value : {}
  return {
    rawText: typeof copy.rawText === 'string' ? copy.rawText : undefined,
    hooks: asStringArray(copy.hooks),
    sellingPoints: asStringArray(copy.sellingPoints),
    callToAction: typeof copy.callToAction === 'string' ? copy.callToAction : undefined,
    tone: asStringArray(copy.tone),
  }
}

function normalizeExtractedDouyinVideoPayload(value: unknown): ExtractedDouyinVideoPayload | null {
  if (!isPlainObject(value) || typeof value.sourceUrl !== 'string' || typeof value.proxyVideoUrl !== 'string') {
    return null
  }

  return {
    sourceUrl: value.sourceUrl,
    platform: 'douyin',
    videoId: typeof value.videoId === 'string' ? value.videoId : undefined,
    author: typeof value.author === 'string' ? value.author : undefined,
    title: typeof value.title === 'string' ? value.title : undefined,
    coverUrl: typeof value.coverUrl === 'string' ? value.coverUrl : undefined,
    proxyVideoUrl: value.proxyVideoUrl,
    usedSession: typeof value.usedSession === 'boolean' ? value.usedSession : false,
    fetchStage: value.fetchStage === 'page_json' || value.fetchStage === 'browser_json' || value.fetchStage === 'browser_network'
      ? value.fetchStage
      : 'page_json',
  }
}

function normalizeParsedDouyinPayload(value: unknown): ParsedDouyinPayload | null {
  if (!isPlainObject(value) || typeof value.sourceUrl !== 'string') {
    return null
  }

  return {
    sourceUrl: value.sourceUrl,
    platform: 'douyin',
    videoId: typeof value.videoId === 'string' ? value.videoId : undefined,
    author: typeof value.author === 'string' ? value.author : undefined,
    title: typeof value.title === 'string' ? value.title : undefined,
    coverUrl: typeof value.coverUrl === 'string' ? value.coverUrl : undefined,
    localVideoUrl: typeof value.localVideoUrl === 'string' ? value.localVideoUrl : undefined,
    people: Array.isArray(value.people) ? value.people.map(normalizePerson) : [],
    scenes: Array.isArray(value.scenes) ? value.scenes.map(normalizeScene) : [],
    copy: normalizeCopy(value.copy),
    summary: typeof value.summary === 'string' ? value.summary : undefined,
    summarySource: value.summarySource === 'challenge_notice' || value.summarySource === 'model' || value.summarySource === 'media_fallback' || value.summarySource === 'page_fallback'
      ? value.summarySource
      : undefined,
    rawTranscript: typeof value.rawTranscript === 'string' ? value.rawTranscript : undefined,
    parseStatus: value.parseStatus === 'complete' || value.parseStatus === 'challenge_partial' || value.parseStatus === 'fallback_partial'
      ? value.parseStatus
      : undefined,
    fallbackFieldsUsed: isPlainObject(value.fallbackFieldsUsed)
      ? {
          people: typeof value.fallbackFieldsUsed.people === 'boolean' ? value.fallbackFieldsUsed.people : undefined,
          scenes: typeof value.fallbackFieldsUsed.scenes === 'boolean' ? value.fallbackFieldsUsed.scenes : undefined,
          copy: typeof value.fallbackFieldsUsed.copy === 'boolean' ? value.fallbackFieldsUsed.copy : undefined,
          transcript: typeof value.fallbackFieldsUsed.transcript === 'boolean' ? value.fallbackFieldsUsed.transcript : undefined,
        }
      : undefined,
    artifactId: typeof value.artifactId === 'string' ? value.artifactId : undefined,
    cleanupToken: typeof value.cleanupToken === 'string' ? value.cleanupToken : undefined,
    hasRetainedArtifacts: typeof value.hasRetainedArtifacts === 'boolean' ? value.hasRetainedArtifacts : undefined,
    cleanupStatus: value.cleanupStatus === 'pending' || value.cleanupStatus === 'deleted' ? value.cleanupStatus : undefined,
    hasVideoArtifacts: typeof value.hasVideoArtifacts === 'boolean' ? value.hasVideoArtifacts : undefined,
    usedVideoAnalysis: typeof value.usedVideoAnalysis === 'boolean' ? value.usedVideoAnalysis : undefined,
  }
}

function normalizeCleanupResult(value: unknown): DouyinArtifactCleanupResult | null {
  if (!isPlainObject(value) || typeof value.artifactId !== 'string' || typeof value.cleanupToken !== 'string' || typeof value.hasRetainedArtifacts !== 'boolean') {
    return null
  }

  if (value.cleanupStatus !== 'pending' && value.cleanupStatus !== 'deleted') {
    return null
  }

  return {
    artifactId: value.artifactId,
    cleanupToken: value.cleanupToken,
    hasRetainedArtifacts: value.hasRetainedArtifacts,
    cleanupStatus: value.cleanupStatus,
    originalVideoBytes: typeof value.originalVideoBytes === 'number' ? value.originalVideoBytes : 0,
    normalizedVideoBytes: typeof value.normalizedVideoBytes === 'number' ? value.normalizedVideoBytes : undefined,
    audioBytes: typeof value.audioBytes === 'number' ? value.audioBytes : undefined,
    frameCount: typeof value.frameCount === 'number' ? value.frameCount : 0,
    videoDurationSeconds: typeof value.videoDurationSeconds === 'number' ? value.videoDurationSeconds : undefined,
    videoWidth: typeof value.videoWidth === 'number' ? value.videoWidth : undefined,
    videoHeight: typeof value.videoHeight === 'number' ? value.videoHeight : undefined,
  }
}

export function useDouyinParse() {
  const extractedVideo = ref<ExtractedDouyinVideoPayload | null>(null)
  const videoLoading = ref(false)
  const videoError = ref('')
  const parsed = ref<ParsedDouyinPayload | null>(null)
  const loading = ref(false)
  const error = ref('')

  async function extractVideo(input: string): Promise<ExtractedDouyinVideoPayload | null> {
    const normalizedInput = input.trim()

    if (!normalizedInput) {
      extractedVideo.value = null
      videoError.value = '请输入抖音分享文本或链接'
      return null
    }

    videoLoading.value = true
    videoError.value = ''
    extractedVideo.value = null

    try {
      const response = await fetch('/api/douyin/extract-video', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ input: normalizedInput }),
      })

      const contentType = response.headers.get('content-type') || ''
      if (!contentType.includes('application/json')) {
        const fallbackText = await response.text()
        throw new Error(fallbackText || '提取视频失败，请稍后重试')
      }

      const body = await response.json() as ApiResponse<unknown>
      const normalizedData = normalizeExtractedDouyinVideoPayload(body.data)

      if (!response.ok || !body.success || !normalizedData) {
        throw new Error(body.error || '提取视频失败，请稍后重试')
      }

      extractedVideo.value = normalizedData
      return normalizedData
    } catch (requestError: unknown) {
      videoError.value = requestError instanceof Error ? requestError.message : '提取视频失败，请稍后重试'
      return null
    } finally {
      videoLoading.value = false
    }
  }

  async function parse(input: string): Promise<ParsedDouyinPayload | null> {
    const normalizedInput = input.trim()

    if (!normalizedInput) {
      parsed.value = null
      error.value = '请输入抖音分享文本或链接'
      return null
    }

    loading.value = true
    error.value = ''
    parsed.value = null

    try {
      const response = await fetch('/api/douyin/parse', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ input: normalizedInput }),
      })

      const contentType = response.headers.get('content-type') || ''
      if (!contentType.includes('application/json')) {
        const fallbackText = await response.text()
        throw new Error(fallbackText || '解析服务暂不可用，请稍后重试')
      }

      const body = await response.json() as ApiResponse<unknown>
      const normalizedData = normalizeParsedDouyinPayload(body.data)

      if (!response.ok || !body.success || !normalizedData) {
        throw new Error(body.error || '解析失败，请稍后重试')
      }

      parsed.value = normalizedData
      return normalizedData
    } catch (requestError: unknown) {
      error.value = requestError instanceof Error ? requestError.message : '解析失败，请稍后重试'
      return null
    } finally {
      loading.value = false
    }
  }

  async function cleanupArtifacts(artifactId: string, cleanupToken: string): Promise<boolean> {
    try {
      const response = await fetch(`/api/douyin/artifacts/${encodeURIComponent(artifactId)}/cleanup`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ token: cleanupToken }),
      })

      const contentType = response.headers.get('content-type') || ''
      if (!contentType.includes('application/json')) {
        const fallbackText = await response.text()
        throw new Error(fallbackText || '清理临时视频失败，请稍后重试')
      }

      const body = await response.json() as ApiResponse<unknown>
      const cleanupResult = normalizeCleanupResult(body.data)
      if (!response.ok || !body.success || !cleanupResult) {
        throw new Error(body.error || '清理临时视频失败，请稍后重试')
      }

      if (parsed.value?.artifactId === cleanupResult.artifactId) {
        parsed.value = {
          ...parsed.value,
          cleanupToken: cleanupResult.cleanupToken,
          hasRetainedArtifacts: cleanupResult.hasRetainedArtifacts,
          cleanupStatus: cleanupResult.cleanupStatus,
          localVideoUrl: undefined,
        }
      }

      error.value = ''
      return true
    } catch (requestError: unknown) {
      error.value = requestError instanceof Error ? requestError.message : '清理临时视频失败，请稍后重试'
      return false
    }
  }

  function reset(): void {
    extractedVideo.value = null
    videoLoading.value = false
    videoError.value = ''
    parsed.value = null
    loading.value = false
    error.value = ''
  }

  return {
    extractedVideo,
    videoLoading,
    videoError,
    parsed,
    loading,
    error,
    extractVideo,
    parse,
    cleanupArtifacts,
    reset,
  }
}

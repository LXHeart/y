import { ref } from 'vue'
import type { ApiResponse, ParsedCopyInfo, ParsedDouyinPayload, ParsedPersonInfo, ParsedSceneInfo } from '../types/douyin'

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
    people: Array.isArray(value.people) ? value.people.map(normalizePerson) : [],
    scenes: Array.isArray(value.scenes) ? value.scenes.map(normalizeScene) : [],
    copy: normalizeCopy(value.copy),
    summary: typeof value.summary === 'string' ? value.summary : undefined,
    rawTranscript: typeof value.rawTranscript === 'string' ? value.rawTranscript : undefined,
    parseStatus: value.parseStatus === 'complete' || value.parseStatus === 'challenge_partial' || value.parseStatus === 'fallback_partial'
      ? value.parseStatus
      : undefined,
    inferredFields: isPlainObject(value.inferredFields)
      ? {
          people: typeof value.inferredFields.people === 'boolean' ? value.inferredFields.people : undefined,
          scenes: typeof value.inferredFields.scenes === 'boolean' ? value.inferredFields.scenes : undefined,
          copy: typeof value.inferredFields.copy === 'boolean' ? value.inferredFields.copy : undefined,
        }
      : undefined,
  }
}

function isValidDouyinUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    const hostname = parsed.hostname.toLowerCase().replace(/^www\./, '')
    const allowedHosts = new Set(['douyin.com', 'v.douyin.com', 'www.douyin.com'])
    return parsed.protocol === 'https:' && allowedHosts.has(hostname)
  } catch {
    return false
  }
}

export function useDouyinParse() {
  const parsed = ref<ParsedDouyinPayload | null>(null)
  const loading = ref(false)
  const error = ref('')

  async function parse(url: string): Promise<ParsedDouyinPayload | null> {
    const normalizedUrl = url.trim()

    if (!normalizedUrl) {
      parsed.value = null
      error.value = '请输入抖音链接'
      return null
    }

    if (!isValidDouyinUrl(normalizedUrl)) {
      parsed.value = null
      error.value = '请输入有效的抖音 HTTPS 链接'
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
        body: JSON.stringify({ url: normalizedUrl }),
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

  function reset(): void {
    parsed.value = null
    loading.value = false
    error.value = ''
  }

  return {
    parsed,
    loading,
    error,
    parse,
    reset,
  }
}

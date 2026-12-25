import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { ZodError } from 'zod'
import { env } from '../lib/env.js'
import { AppError } from '../lib/errors.js'
import { postSseText } from '../lib/http.js'
import { logger } from '../lib/logger.js'
import { modelExtractResponseSchema } from '../schemas/douyin.js'

const retryableModelExtractionErrors = new Set([
  '模型未返回可解析内容',
  '模型返回的 JSON 无法解析',
  '模型返回结构不符合预期',
])
import type { DouyinSourceMaterial } from './douyin-resolve.service.js'

export interface MediaAnalysisContext {
  normalizedVideoPath: string
  audioPath: string
  framePaths: string[]
  artifactId: string
  originalVideoBytes: number
  normalizedVideoBytes?: number
  audioBytes?: number
  frameCount: number
  videoDurationSeconds?: number
  videoWidth?: number
  videoHeight?: number
}

type ModelMessageContentPart =
  | { type: 'text', text: string }
  | { type: 'image_url', image_url: { url: string, detail: 'auto' } }
  | { type: 'input_audio', input_audio: { data: string, format: 'wav' | 'mp3' } }

function countImageParts(parts: ModelMessageContentPart[]): number {
  return parts.filter((part) => part.type === 'image_url').length
}

function hasAudioInputPart(parts: ModelMessageContentPart[]): boolean {
  return parts.some((part) => part.type === 'input_audio')
}

async function buildFrameContentParts(framePaths: string[]): Promise<ModelMessageContentPart[]> {
  const selectedPaths = framePaths.slice(0, 3)

  const parts = await Promise.all(selectedPaths.map(async (framePath, index) => {
    try {
      const buffer = await readFile(framePath)
      const extension = path.extname(framePath).slice(1).toLowerCase()
      const mimeType = extension === 'png' ? 'image/png' : 'image/jpeg'

      return [
        {
          type: 'text' as const,
          text: `关键帧${index + 1}`,
        },
        {
          type: 'image_url' as const,
          image_url: {
            url: `data:${mimeType};base64,${buffer.toString('base64')}`,
            detail: 'auto' as const,
          },
        },
      ]
    } catch {
      return [{
        type: 'text' as const,
        text: `关键帧${index + 1}：读取失败`,
      }]
    }
  }))

  return parts.flat()
}

async function buildAudioContentPart(audioPath: string): Promise<ModelMessageContentPart[]> {
  try {
    const buffer = await readFile(audioPath)
    const format = path.extname(audioPath).slice(1).toLowerCase() === 'mp3' ? 'mp3' : 'wav'

    return [{
      type: 'input_audio',
      input_audio: {
        data: buffer.toString('base64'),
        format,
      },
    }]
  } catch {
    return [{
      type: 'text',
      text: '音频素材：读取失败',
    }]
  }
}

function normalizeOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined
  }

  const normalized = value.trim()
  return normalized || undefined
}

async function buildExtractionPrompt(
  source: DouyinSourceMaterial,
  mediaContext?: MediaAnalysisContext,
  mediaSummary?: { imageCount: number, hasAudio: boolean },
): Promise<string> {
  return [
    '请根据以下抖音页面信息与视频分析素材，提取结构化内容。',
    '要求：',
    '1. 只基于给定信息，不要臆造。',
    '2. 不确定的信息留空或返回空数组。',
    '3. 仅输出 JSON，不要输出额外说明。',
    '4. JSON 结构必须包含：people, scenes, copy, summary, rawTranscript。',
    '5. 如果提供了关键帧或音频信息，优先依据视频素材判断人物、场景、动作和口播；页面文案仅作辅助。',
    '6. people 中每个人物都尽量补充 appearance、outfit、actions；只有在素材里完全看不出来时才留空数组。',
    '7. 对 appearance / outfit / actions 使用简短短语数组，不要写整句，不要把明显可见的信息省略。',
    '8. 如果同一人物在多帧里重复出现，请合并成同一个人物条目，不要拆成多个空人物。',
    '9. 禁止为了凑人数输出内容为空的人物；识别不到就减少 people 数量。',
    '10. scenes 中每个场景都尽量补充 location / setting / atmosphere / props / cameraLanguage；只有素材里完全看不出来时才留空。',
    '11. cameraLanguage 只写镜头语言短语，例如“近景特写”“对视镜头”“侧面构图”“推近镜头”，不要写成剧情总结。',
    '12. props 只写画面中能看见的物件或环境元素，例如“红色蝴蝶结”“绿色背景植被”“洞穴岩壁”“铠甲肩甲”。',
    '13. 禁止输出内容为空的场景条目；识别不到就减少 scenes 数量。',
    '',
    `原始链接：${source.sourceUrl}`,
    `解析后链接：${source.resolvedUrl}`,
    `视频ID：${source.videoId || '未提取'}`,
    `标题：${source.title || '未提取'}`,
    `作者：${source.author || '未提取'}`,
    `封面：${source.coverUrl || '未提取'}`,
    `Meta 描述：${source.metaDescription || '未提取'}`,
    '',
    '【视频素材信息】',
    mediaContext
      ? `artifactId：${mediaContext.artifactId}\n视频时长：${mediaContext.videoDurationSeconds || '未提取'}\n分辨率：${mediaContext.videoWidth || '未提取'}x${mediaContext.videoHeight || '未提取'}\n原视频字节数：${mediaContext.originalVideoBytes}\n标准化视频字节数：${mediaContext.normalizedVideoBytes || '未提取'}\n音频字节数：${mediaContext.audioBytes || '未提取'}\n关键帧数量：${mediaContext.frameCount}`
      : '未提供视频素材',
    '',
    '【多模态素材】',
    mediaSummary
      ? `本次请求附带关键帧图片 ${mediaSummary.imageCount} 张，${mediaSummary.hasAudio ? '并附带音频输入。' : '未附带音频输入。'}`
      : '未提供关键帧或音频素材',
    '',
    '【页面可见文本】',
    source.visibleText || '未提取',
    '',
    '【页面 JSON 片段】',
    source.pageJsonSnippets.join('\n\n').slice(0, 4000) || '未提取',
    '',
    `是否命中安全校验页：${source.isChallengePage ? '是' : '否'}`,
    `安全校验特征：${source.challengeHints.join('、') || '无'}`,
  ].join('\n')
}

async function buildUserContent(
  source: DouyinSourceMaterial,
  mediaContext?: MediaAnalysisContext,
  includeMedia = true,
): Promise<{ content: ModelMessageContentPart[], mediaSummary?: { imageCount: number, hasAudio: boolean } }> {
  if (!mediaContext || !includeMedia) {
    return {
      content: [{
        type: 'text',
        text: await buildExtractionPrompt(source, mediaContext),
      }],
    }
  }

  const frameParts = await buildFrameContentParts(mediaContext.framePaths)
  const audioParts = await buildAudioContentPart(mediaContext.audioPath)
  const mediaSummary = {
    imageCount: countImageParts(frameParts),
    hasAudio: hasAudioInputPart(audioParts),
  }

  return {
    content: [
      {
        type: 'text',
        text: await buildExtractionPrompt(source, mediaContext, mediaSummary),
      },
      ...frameParts,
      ...audioParts,
    ],
    mediaSummary,
  }
}

async function requestModelExtraction(
  source: DouyinSourceMaterial,
  useJsonResponseFormat: boolean,
  mediaContext?: MediaAnalysisContext,
  includeMedia = true,
): Promise<string> {
  const userContent = await buildUserContent(source, mediaContext, includeMedia)
  const requestBody: Record<string, unknown> = {
    model: env.MODEL_NAME,
    stream: true,
    messages: [
      {
        role: 'system',
        content: '你是一个严谨的视频内容抽取助手，只返回合法 JSON。',
      },
      {
        role: 'user',
        content: userContent.content,
      },
    ],
  }

  if (useJsonResponseFormat) {
    requestBody.response_format = { type: 'json_object' }
  }

  return postSseText(
    `${env.MODEL_BASE_URL.replace(/\/$/, '')}/v1/chat/completions`,
    requestBody,
    {
      Authorization: `Bearer ${env.MODEL_API_KEY}`,
    },
    env.MODEL_TIMEOUT_MS,
  )
}

function logModelExtractionResponse(source: DouyinSourceMaterial, mediaContext: MediaAnalysisContext | undefined, content: string | null | undefined, useJsonResponseFormat: boolean): void {
  logger.info({
    videoId: source.videoId,
    hasMediaContext: Boolean(mediaContext),
    modelName: env.MODEL_NAME,
    hasContent: Boolean(content),
    contentPreview: typeof content === 'string' ? content.slice(0, 500) : undefined,
    usedJsonResponseFormat: useJsonResponseFormat,
  }, useJsonResponseFormat ? 'Douyin model extraction response received' : 'Douyin model extraction fallback response received')
}

function normalizeStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item) => {
      if (typeof item === 'string') {
        return item.trim() ? [item.trim()] : []
      }

      if (item && typeof item === 'object' && 'text' in item && typeof item.text === 'string') {
        return item.text.trim() ? [item.text.trim()] : []
      }

      return []
    })
  }

  if (typeof value === 'string') {
    const normalized = value.trim()
    return normalized ? [normalized] : []
  }

  return []
}

function hasMeaningfulPersonContent(person: {
  name?: string
  gender?: string
  ageRange?: string
  appearance: string[]
  outfit: string[]
  actions: string[]
  personality: string[]
}): boolean {
  return Boolean(
    person.name
      || person.gender
      || person.ageRange
      || person.appearance.length > 0
      || person.outfit.length > 0
      || person.actions.length > 0
      || person.personality.length > 0,
  )
}

function hasMeaningfulSceneContent(scene: {
  location?: string
  setting?: string
  timeOfDay?: string
  atmosphere: string[]
  props: string[]
  cameraLanguage: string[]
}): boolean {
  return Boolean(
    scene.location
      || scene.setting
      || scene.timeOfDay
      || scene.atmosphere.length > 0
      || scene.props.length > 0
      || scene.cameraLanguage.length > 0,
  )
}

function mergeNormalizedStringArrays(...values: unknown[]): string[] {
  return Array.from(new Set(values.flatMap((value) => normalizeStringArray(value))))
}

function stripHashPrefix(value: string): string {
  return value.replace(/^#+/, '').trim()
}

function normalizeCopyText(value: unknown): string | undefined {
  const normalized = normalizeOptionalString(value)
  return normalized || undefined
}

function normalizeTagArray(...values: unknown[]): string[] {
  return Array.from(new Set(
    values
      .flatMap((value) => normalizeStringArray(value))
      .map(stripHashPrefix)
      .filter(Boolean),
  ))
}

function normalizeHookArray(...values: unknown[]): string[] {
  return Array.from(new Set(
    values
      .flatMap((value) => normalizeStringArray(value))
      .map((item) => item.trim())
      .filter(Boolean),
  ))
}

function normalizeModelExtractionPayload(parsed: unknown): unknown {
  if (!parsed || typeof parsed !== 'object') {
    return parsed
  }

  const record = parsed as Record<string, unknown>
  const normalizedPeople = Array.isArray(record.people)
    ? record.people.map((person) => {
        if (!person || typeof person !== 'object') {
          return null
        }

        const personRecord = person as Record<string, unknown>
        const normalizedPerson = {
          name: normalizeOptionalString(personRecord.name),
          gender: normalizeOptionalString(personRecord.gender),
          ageRange: normalizeOptionalString(personRecord.ageRange)
            ?? normalizeOptionalString(personRecord.age),
          appearance: normalizeStringArray(personRecord.appearance),
          outfit: normalizeStringArray(personRecord.outfit ?? personRecord.clothing),
          actions: normalizeStringArray(personRecord.actions),
          personality: normalizeStringArray(personRecord.personality),
        }

        return hasMeaningfulPersonContent(normalizedPerson) ? normalizedPerson : null
      }).filter((person): person is NonNullable<typeof person> => Boolean(person))
    : []

  const normalizedScenes = Array.isArray(record.scenes)
    ? record.scenes.map((scene) => {
        if (!scene || typeof scene !== 'object') {
          return null
        }

        const sceneRecord = scene as Record<string, unknown>
        const normalizedScene = {
          location: normalizeOptionalString(sceneRecord.location)
            ?? normalizeOptionalString(sceneRecord.scene),
          setting: normalizeOptionalString(sceneRecord.setting),
          timeOfDay: normalizeOptionalString(sceneRecord.timeOfDay)
            ?? normalizeOptionalString(sceneRecord.timeRange),
          atmosphere: mergeNormalizedStringArrays(sceneRecord.atmosphere, sceneRecord.visualStyle),
          props: mergeNormalizedStringArrays(sceneRecord.props, sceneRecord.elements),
          cameraLanguage: mergeNormalizedStringArrays(sceneRecord.cameraLanguage, sceneRecord.visuals, sceneRecord.shots),
        }

        return hasMeaningfulSceneContent(normalizedScene) ? normalizedScene : null
      }).filter((scene): scene is NonNullable<typeof scene> => Boolean(scene))
    : []

  const copyRecord = record.copy && typeof record.copy === 'object'
    ? record.copy as Record<string, unknown>
    : {}
  const normalizedRawTranscript = normalizeStringArray(record.rawTranscript).join('\n') || undefined

  return {
    people: normalizedPeople,
    scenes: normalizedScenes,
    copy: {
      rawText: normalizeCopyText(copyRecord.rawText)
        ?? normalizeCopyText(copyRecord.title)
        ?? normalizeCopyText(copyRecord.subtitleText)
        ?? normalizedRawTranscript,
      hooks: normalizeHookArray(copyRecord.hooks, copyRecord.subtitleText),
      sellingPoints: normalizeTagArray(copyRecord.sellingPoints, copyRecord.hashtags),
      callToAction: normalizeCopyText(copyRecord.callToAction),
      tone: normalizeHookArray(copyRecord.tone),
    },
    summary: normalizeCopyText(record.summary),
    rawTranscript: normalizedRawTranscript,
  }
}

function parseModelExtractionContent(source: DouyinSourceMaterial, content: string | null | undefined) {
  if (!content) {
    throw new AppError('模型未返回可解析内容', 502)
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(content)
  } catch {
    throw new AppError('模型返回的 JSON 无法解析', 502)
  }

  const normalizedParsed = normalizeModelExtractionPayload(parsed)

  try {
    return modelExtractResponseSchema.parse(normalizedParsed)
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      logger.warn({
        videoId: source.videoId,
        issues: error.issues,
        parsed,
        normalizedParsed,
      }, 'Douyin model extraction schema validation failed')
      throw new AppError('模型返回结构不符合预期', 502)
    }

    throw error
  }
}

export function isRetryableModelExtractionError(error: unknown): boolean {
  return error instanceof AppError && retryableModelExtractionErrors.has(error.message)
}

export async function extractStructuredContent(source: DouyinSourceMaterial, mediaContext?: MediaAnalysisContext) {
  const attempts: Array<{ useJsonResponseFormat: boolean, includeMedia: boolean }> = mediaContext
    ? [
        { useJsonResponseFormat: true, includeMedia: true },
        { useJsonResponseFormat: false, includeMedia: true },
        { useJsonResponseFormat: false, includeMedia: false },
      ]
    : [
        { useJsonResponseFormat: true, includeMedia: false },
        { useJsonResponseFormat: false, includeMedia: false },
      ]

  let lastError: unknown

  for (const attempt of attempts) {
    try {
      const content = await requestModelExtraction(
        source,
        attempt.useJsonResponseFormat,
        mediaContext,
        attempt.includeMedia,
      )

      logModelExtractionResponse(source, mediaContext, content, attempt.useJsonResponseFormat)
      return parseModelExtractionContent(source, content)
    } catch (error: unknown) {
      lastError = error
      if (!isRetryableModelExtractionError(error)) {
        throw error
      }
    }
  }

  throw lastError
}

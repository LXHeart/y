import { ZodError } from 'zod'
import { env } from '../lib/env.js'
import { AppError } from '../lib/errors.js'
import { postJson } from '../lib/http.js'
import { modelExtractResponseSchema } from '../schemas/douyin.js'
import type { DouyinSourceMaterial } from './douyin-resolve.service.js'

interface ModelResponse {
  choices?: Array<{
    message?: {
      content?: string
    }
  }>
}

function buildExtractionPrompt(source: DouyinSourceMaterial): string {
  return [
    '请根据以下抖音页面信息，提取结构化内容。',
    '要求：',
    '1. 只基于给定信息，不要臆造。',
    '2. 不确定的信息留空或返回空数组。',
    '3. 仅输出 JSON，不要输出额外说明。',
    '4. JSON 结构必须包含：people, scenes, copy, summary, rawTranscript。',
    '',
    `原始链接：${source.sourceUrl}`,
    `解析后链接：${source.resolvedUrl}`,
    `视频ID：${source.videoId || '未提取'}`,
    `标题：${source.title || '未提取'}`,
    `作者：${source.author || '未提取'}`,
    `封面：${source.coverUrl || '未提取'}`,
    `Meta 描述：${source.metaDescription || '未提取'}`,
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

export async function extractStructuredContent(source: DouyinSourceMaterial) {
  const response = await postJson<ModelResponse>(
    `${env.MODEL_BASE_URL.replace(/\/$/, '')}/v1/chat/completions`,
    {
      model: env.MODEL_NAME,
      messages: [
        {
          role: 'system',
          content: '你是一个严谨的视频内容抽取助手，只返回合法 JSON。',
        },
        {
          role: 'user',
          content: buildExtractionPrompt(source),
        },
      ],
      response_format: { type: 'json_object' },
    },
    {
      Authorization: `Bearer ${env.MODEL_API_KEY}`,
    },
    env.MODEL_TIMEOUT_MS,
  )

  const content = response.choices?.[0]?.message?.content
  if (!content) {
    throw new AppError('模型未返回可解析内容', 502)
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(content)
  } catch {
    throw new AppError('模型返回的 JSON 无法解析', 502)
  }

  try {
    return modelExtractResponseSchema.parse(parsed)
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      throw new AppError('模型返回结构不符合预期', 502)
    }

    throw error
  }
}

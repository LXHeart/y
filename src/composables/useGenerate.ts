import { ref } from 'vue'
import type { ApiConfig } from './useApiConfig'
import type { ParsedDouyinPayload } from '../types/douyin'
import SYSTEM_PROMPT from '../prompts/seedance.md?raw'

export interface ImageItem {
  id: string
  name: string
  dataUrl: string
  mimeType: string
}

export interface GenerateOptions {
  description: string
  duration: number
  ratio: '16:9' | '9:16'
  scene: string
  images: ImageItem[]
  parsedContext?: ParsedDouyinPayload | null
  sourceMode?: 'manual' | 'douyin'
}


function formatList(items?: string[]): string {
  return items && items.length > 0 ? items.join('、') : '未提取'
}

function buildDouyinContext(parsedContext: ParsedDouyinPayload): string {
  const people = parsedContext.people.length > 0
    ? parsedContext.people.map((person, index) => [
        `人物${index + 1}：${person.name || '未命名人物'}`,
        `- 性别：${person.gender || '未提取'}`,
        `- 年龄：${person.ageRange || '未提取'}`,
        `- 外形：${formatList(person.appearance)}`,
        `- 穿搭：${formatList(person.outfit)}`,
        `- 动作：${formatList(person.actions)}`,
        `- 气质：${formatList(person.personality)}`,
      ].join('\n')).join('\n\n')
    : '未提取到人物信息'

  const scenes = parsedContext.scenes.length > 0
    ? parsedContext.scenes.map((scene, index) => [
        `场景${index + 1}：${scene.location || scene.setting || '未命名场景'}`,
        `- 设定：${scene.setting || '未提取'}`,
        `- 时间：${scene.timeOfDay || '未提取'}`,
        `- 氛围：${formatList(scene.atmosphere)}`,
        `- 道具：${formatList(scene.props)}`,
        `- 镜头：${formatList(scene.cameraLanguage)}`,
      ].join('\n')).join('\n\n')
    : '未提取到场景信息'

  const transcript = parsedContext.rawTranscript
    ? `\n【字幕摘录】\n${parsedContext.rawTranscript.slice(0, 800)}\n`
    : ''

  return [
    '以下是从抖音视频中解析出的结构化参考信息，请提炼后用于重新创作，不要机械照搬。',
    `来源模式：${parsedContext.platform}`,
    `视频标题：${parsedContext.title || '未提取'}`,
    `作者：${parsedContext.author || '未提取'}`,
    `内容摘要：${parsedContext.summary || '未提取'}`,
    '',
    '【人物信息】',
    people,
    '',
    '【场景信息】',
    scenes,
    '',
    '【文案信息】',
    `原文案：${parsedContext.copy.rawText || '未提取'}`,
    `钩子：${formatList(parsedContext.copy.hooks)}`,
    `卖点：${formatList(parsedContext.copy.sellingPoints)}`,
    `行动引导：${parsedContext.copy.callToAction || '未提取'}`,
    `语气：${formatList(parsedContext.copy.tone)}`,
    transcript,
  ].join('\n')
}

export function useGenerate() {
  const result = ref('')
  const loading = ref(false)
  const error = ref('')

  async function generate(config: ApiConfig, options: GenerateOptions) {
    if (!config.apiKey) {
      error.value = '请先配置 API Key'
      return
    }
    if (!options.description.trim()) {
      error.value = '请输入内容描述'
      return
    }

    loading.value = true
    error.value = ''
    result.value = ''

    try {
      const userContent: unknown[] = []

      // Add images first
      for (let i = 0; i < options.images.length; i++) {
        const img = options.images[i]
        userContent.push({
          type: 'image_url',
          image_url: { url: img.dataUrl },
        })
      }

      // Build text prompt
      const imageNote = options.images.length > 0
        ? `用户上传了 ${options.images.length} 张参考图片（依次为 ${options.images.map((_, i) => `@图片${i + 1}`).join('、')}），请在提示词中合理引用。\n\n`
        : ''

      const sceneNote = options.scene && options.scene !== '不限' ? `用途场景：${options.scene}\n` : ''
      const durationNote = `视频时长：${options.duration}秒\n`
      const ratioNote = `画面比例：${options.ratio === '16:9' ? '横屏 16:9' : '竖屏 9:16'}\n`
      const sourceNote = options.sourceMode === 'douyin' ? '素材来源：抖音视频解析\n' : ''
      const douyinContext = options.parsedContext ? `${buildDouyinContext(options.parsedContext)}\n\n` : ''

      const textPrompt = `${imageNote}${sourceNote}${sceneNote}${durationNote}${ratioNote}${douyinContext}用户需求：${options.description}\n\n请生成 2-3 个不同风格版本的 Seedance 2.0 视频提示词。`

      userContent.push({ type: 'text', text: textPrompt })

      const baseUrl = config.baseUrl.replace(/\/$/, '')
      const resp = await fetch('/api-proxy/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${config.apiKey}`,
          'X-Target-URL': baseUrl,
        },
        body: JSON.stringify({
          model: config.model,
          stream: true,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: userContent },
          ],
        }),
      })

      if (!resp.ok) {
        const errText = await resp.text()
        throw new Error(`API 错误 ${resp.status}: ${errText}`)
      }

      const reader = resp.body?.getReader()
      if (!reader) throw new Error('无法读取响应流')

      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) {
          buffer += decoder.decode()
        } else {
          buffer += decoder.decode(value, { stream: true })
        }

        const frames = buffer.split('\n')
        buffer = frames.pop() || ''

        if (done && buffer) {
          frames.push(buffer)
          buffer = ''
        }

        let shouldStop = false
        for (const line of frames) {
          if (!line.startsWith('data: ')) {
            continue
          }

          const data = line.slice(6).trim()
          if (data === '[DONE]') {
            shouldStop = true
            break
          }

          try {
            const parsed = JSON.parse(data)
            const delta = parsed.choices?.[0]?.delta?.content
            if (delta) result.value += delta
          } catch {
            continue
          }
        }

        if (done || shouldStop) {
          break
        }
      }
    } catch (e: unknown) {
      error.value = e instanceof Error ? e.message : '生成失败，请检查配置'
    } finally {
      loading.value = false
    }
  }

  return { result, loading, error, generate }
}

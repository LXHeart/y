import { ref } from 'vue'
import type { ApiConfig } from './useApiConfig'
import type { ImageItem } from './useGenerate'
import CREATIVE_DIRECTOR_PROMPT from '../prompts/creative-director.md?raw'

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string | unknown[]
}

export function useChat() {
  const messages = ref<ChatMessage[]>([])
  const loading = ref(false)
  const error = ref('')
  const currentReply = ref('')

  async function send(config: ApiConfig, userText: string, images?: ImageItem[]) {
    if (!config.apiKey) {
      error.value = '请先配置 API Key'
      return
    }

    error.value = ''

    // Build user content - only include images on first message
    const isFirstMessage = messages.value.length === 0
    let userContent: unknown

    if (isFirstMessage && images && images.length > 0) {
      const parts: unknown[] = []
      for (const img of images) {
        parts.push({ type: 'image_url', image_url: { url: img.dataUrl } })
      }
      parts.push({ type: 'text', text: userText })
      userContent = parts
    } else {
      userContent = userText
    }

    messages.value.push({ role: 'user', content: userContent as string | unknown[] })
    currentReply.value = ''
    loading.value = true

    try {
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
            { role: 'system', content: CREATIVE_DIRECTOR_PROMPT },
            ...messages.value,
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
      let done = false
      let buffer = ''

      while (!done) {
        const { done: streamDone, value } = await reader.read()
        if (streamDone) {
          buffer += decoder.decode()
        } else {
          buffer += decoder.decode(value, { stream: true })
        }

        const frames = buffer.split('\n')
        buffer = frames.pop() || ''

        if (streamDone && buffer) {
          frames.push(buffer)
          buffer = ''
        }

        for (const line of frames) {
          if (!line.startsWith('data: ')) {
            continue
          }

          const data = line.slice(6).trim()
          if (data === '[DONE]') {
            done = true
            break
          }

          try {
            const parsed = JSON.parse(data)
            const delta = parsed.choices?.[0]?.delta?.content
            if (delta) currentReply.value += delta
          } catch {
            continue
          }
        }

        if (streamDone) {
          break
        }
      }

      messages.value.push({ role: 'assistant', content: currentReply.value })
      currentReply.value = ''
    } catch (e) {
      error.value = e instanceof Error ? e.message : '未知错误'
      // remove the user message we just added
      messages.value.pop()
    } finally {
      loading.value = false
    }
  }

  function reset() {
    messages.value = []
    currentReply.value = ''
    error.value = ''
  }

  return { messages, loading, error, currentReply, send, reset }
}

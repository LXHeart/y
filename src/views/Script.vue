<template>
  <main class="app-main">
    <div class="left-col">
      <ImageUpload v-model:images="images" />

      <div class="glass-card input-card">
        <label class="input-label">创作需求</label>
        <textarea
          v-model="brief"
          class="brief-input"
          placeholder="描述你的视频想法，例如：品牌名称、风格、核心信息、目标人群…"
          rows="5"
          :disabled="started"
        />
      </div>

      <button
        v-if="!started"
        class="btn-generate"
        :disabled="!brief.trim() || loading"
        @click="handleStart"
      >
        <span class="generate-content">
          <span class="generate-icon">✦</span>
          开始创作
        </span>
      </button>

      <template v-else>
        <button
          class="btn-secondary"
          :disabled="loading"
          @click="handleReset"
        >
          重新开始
        </button>

        <button
          v-if="lastAssistantMessage"
          class="btn-generate"
          @click="handleUseScript"
        >
          <span class="generate-content">
            <span class="generate-icon">→</span>
            用此剧本生成提示词
          </span>
        </button>
      </template>
    </div>

    <div class="right-col chat-col">
      <div v-if="!started" class="empty-state glass-card">
        <div class="empty-icon">🎬</div>
        <div class="empty-title">剧本创作</div>
        <div class="empty-desc">上传参考图片，描述你的想法<br>AI 创意总监将通过多轮对话帮你打磨剧本</div>
      </div>

      <div v-else class="chat-wrapper glass-card">
        <div class="chat-messages" ref="chatEl">
          <template v-for="(msg, i) in messages" :key="i">
            <div
              v-if="typeof msg.content === 'string'"
              :class="['chat-bubble', msg.role]"
            >
              <div class="bubble-inner" v-html="renderMd(msg.content)" />
            </div>
            <div v-else :class="['chat-bubble', msg.role]">
              <div class="bubble-inner">
                <template v-for="(part, j) in (msg.content as unknown[])"
  :key="j">
                  <img
                    v-if="(part as any).type === 'image_url'"
                    :src="(part as any).image_url.url"
                    class="chat-image"
                  />
                  <span v-else-if="(part as any).type === 'text'">{{ (part as any).text }}</span>
                </template>
              </div>
            </div>
          </template>

          <div v-if="currentReply" class="chat-bubble assistant">
            <div class="bubble-inner" v-html="renderMd(currentReply)" />
          </div>

          <div v-if="loading && !currentReply" class="chat-bubble assistant">
            <div class="bubble-inner typing">
              <span /><span /><span />
            </div>
          </div>
        </div>

        <div v-if="error" class="chat-error">{{ error }}</div>

        <div class="chat-input-row">
          <textarea
            v-model="followUp"
            class="chat-input"
            placeholder="继续和 AI 讨论，或提出修改意见…"
            rows="2"
            :disabled="loading"
            @keydown.enter.exact.prevent="handleFollowUp"
          />
          <button
            class="btn-send"
            :disabled="loading || !followUp.trim()"
            @click="handleFollowUp"
          >
            发送
          </button>
        </div>
      </div>
    </div>
  </main>
</template>

<script setup lang="ts">
import { ref, computed, nextTick, watch } from 'vue'
import { useRouter } from 'vue-router'
import ImageUpload from '../components/ImageUpload.vue'
import { useApiConfig } from '../composables/useApiConfig'
import { useChat } from '../composables/useChat'
import type { ImageItem } from '../composables/useGenerate'

const router = useRouter()
const { config: apiConfig } = useApiConfig()
const { messages, loading, error, currentReply, send, reset } = useChat()

const images = ref<ImageItem[]>([])
const brief = ref('')
const followUp = ref('')
const started = ref(false)
const chatEl = ref<HTMLElement | null>(null)

const lastAssistantMessage = computed(() => {
  const msgs = messages.value
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].role === 'assistant') return msgs[i].content as string
  }
  return ''
})

function renderMd(text: string): string {
  // minimal markdown: bold, newlines
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br>')
}

async function scrollToBottom() {
  await nextTick()
  if (chatEl.value) {
    chatEl.value.scrollTop = chatEl.value.scrollHeight
  }
}

watch([() => messages.value.length, currentReply], scrollToBottom)

async function handleStart() {
  if (!brief.value.trim()) return
  started.value = true
  await send(apiConfig.value, brief.value, images.value)
}

async function handleFollowUp() {
  if (!followUp.value.trim() || loading.value) return
  const text = followUp.value
  followUp.value = ''
  await send(apiConfig.value, text)
}

function handleReset() {
  reset()
  started.value = false
  brief.value = ''
  followUp.value = ''
  images.value = []
}

function handleUseScript() {
  localStorage.setItem('script_content', lastAssistantMessage.value)
  localStorage.setItem('script_images', JSON.stringify(images.value))
  router.push('/')
}
</script>

<style scoped>
.chat-col {
  display: flex;
  flex-direction: column;
}

.chat-wrapper {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 500px;
  padding: 0;
  overflow: hidden;
}

.chat-messages {
  flex: 1;
  overflow-y: auto;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.chat-bubble {
  max-width: 80%;
  display: flex;
}

.chat-bubble.user {
  align-self: flex-end;
}

.chat-bubble.assistant {
  align-self: flex-start;
}

.bubble-inner {
  padding: 10px 14px;
  border-radius: 12px;
  font-size: 0.9rem;
  line-height: 1.6;
  word-break: break-word;
}

.chat-bubble.user .bubble-inner {
  background: var(--accent);
  color: white;
  border-bottom-right-radius: 3px;
}

.chat-bubble.assistant .bubble-inner {
  background: rgba(255,255,255,0.07);
  color: var(--text-primary);
  border-bottom-left-radius: 3px;
}

.chat-image {
  max-width: 120px;
  max-height: 120px;
  border-radius: 6px;
  display: block;
  margin-bottom: 6px;
}

.typing {
  display: flex;
  gap: 4px;
  align-items: center;
  padding: 14px;
}

.typing span {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-muted);
  animation: blink 1.2s infinite;
}

.typing span:nth-child(2) { animation-delay: 0.2s; }
.typing span:nth-child(3) { animation-delay: 0.4s; }

@keyframes blink {
  0%, 80%, 100% { opacity: 0.2; }
  40% { opacity: 1; }
}

.chat-error {
  padding: 8px 20px;
  color: #ff6b6b;
  font-size: 0.85rem;
}

.chat-input-row {
  display: flex;
  gap: 8px;
  padding: 12px 16px;
  border-top: 1px solid var(--border);
  align-items: flex-end;
}

.chat-input {
  flex: 1;
  background: rgba(255,255,255,0.05);
  border: 1px solid var(--border);
  border-radius: 8px;
  color: var(--text-primary);
  padding: 8px 12px;
  font-size: 0.9rem;
  resize: none;
  font-family: inherit;
  line-height: 1.5;
}

.chat-input:focus {
  outline: none;
  border-color: var(--accent);
}

.btn-send {
  background: var(--accent);
  color: white;
  border: none;
  border-radius: 8px;
  padding: 8px 16px;
  cursor: pointer;
  font-size: 0.9rem;
  white-space: nowrap;
  transition: opacity 0.2s;
}

.btn-send:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.btn-secondary {
  width: 100%;
  padding: 12px;
  background: rgba(255,255,255,0.07);
  color: var(--text-secondary);
  border: 1px solid var(--border);
  border-radius: 10px;
  cursor: pointer;
  font-size: 0.95rem;
  transition: background 0.2s;
}

.btn-secondary:hover:not(:disabled) {
  background: rgba(255,255,255,0.12);
}

.btn-secondary:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.input-card {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.input-label {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.brief-input {
  background: rgba(255,255,255,0.05);
  border: 1px solid var(--border);
  border-radius: 8px;
  color: var(--text-primary);
  padding: 10px 12px;
  font-size: 0.9rem;
  resize: vertical;
  font-family: inherit;
  line-height: 1.5;
}

.brief-input:focus {
  outline: none;
  border-color: var(--accent);
}

.brief-input:disabled {
  opacity: 0.5;
}
</style>

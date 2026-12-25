<template>
  <main class="app-main">
    <div class="left-col">
      <div class="step-card glass-card">
        <div class="step-label">创作流程</div>
        <div class="step-list">
          <button
            class="step-item"
            :class="{ active: phase === 'douyin' }"
            @click="phase = 'douyin'"
          >
            1. 提取视频
          </button>
          <button
            class="step-item"
            :class="{ active: phase === 'script' }"
            :disabled="!canEnterScript"
            @click="phase = 'script'"
          >
            2. 剧本整理
          </button>
          <button
            class="step-item"
            :class="{ active: phase === 'prompt' }"
            :disabled="!canEnterPrompt"
            @click="phase = 'prompt'"
          >
            3. 生成提示词
          </button>
        </div>
      </div>

      <ImageUpload v-model:images="images" />

      <template v-if="phase === 'douyin'">
        <div class="glass-card input-card">
          <label class="input-label">抖音分享文本或链接</label>
          <textarea
            v-model="douyinUrl"
            class="brief-input"
            placeholder="粘贴抖音 App 复制出来的整段分享文本，或直接粘贴抖音链接"
            rows="4"
            :disabled="parseLoading"
          />
          <p class="field-hint">
            先提取可播放视频，右侧可直接在线播放；如需人物、场景和文案，再继续解析内容。
          </p>
          <button
            class="btn-secondary optional-session-toggle"
            :disabled="parseLoading"
            @click="showSessionPanel = !showSessionPanel"
          >
            {{ showSessionPanel ? '收起登录增强' : '解析失败时再尝试登录增强' }}
          </button>
        </div>

        <DouyinSessionPanel
          v-if="showSessionPanel"
          :session="douyinSession"
          :loading="sessionLoading"
          :error="sessionError"
          @start="startDouyinSession"
          @refresh="refreshDouyinSession"
          @logout="logoutDouyinSession"
        />

          <button
            class="btn-generate"
            :class="{ loading: videoLoading }"
            :disabled="videoLoading || !douyinUrl.trim()"
            @click="handleExtractDouyinVideo"
          >
            <span v-if="!videoLoading" class="generate-content">
              <span class="generate-icon">✦</span>
              提取视频
            </span>
            <span v-else class="generate-content">
              <span class="spinner"></span>
              提取中...
            </span>
          </button>

          <button
            class="btn-secondary"
            :disabled="parseLoading || !douyinUrl.trim()"
            @click="handleParseDouyin"
          >
            {{ parseLoading ? '解析中...' : '解析内容' }}
          </button>

          <button class="btn-secondary" :disabled="videoLoading || parseLoading" @click="handleSkipDouyin">
            跳过，直接手动创作
          </button>
      </template>

      <template v-else-if="phase === 'script'">
        <div class="glass-card input-card">
          <label class="input-label">创作需求</label>
          <textarea
            v-model="brief"
            class="brief-input"
            placeholder="描述你的视频想法，例如：品牌名称、风格、核心信息、目标人群…"
            rows="7"
            :disabled="chatStarted"
          />
        </div>

        <button
          v-if="!chatStarted"
          class="btn-generate"
          :disabled="!brief.trim() || chatLoading"
          @click="handleStart"
        >
          <span class="generate-content">
            <span class="generate-icon">✦</span>
            开始创作剧本
          </span>
        </button>

        <template v-else>
          <button class="btn-secondary" :disabled="chatLoading" @click="handleResetChat">
            重新开始剧本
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

        <button class="btn-back" @click="phase = 'douyin'">
          ← 返回抖音解析
        </button>
      </template>

      <template v-else>
        <PromptInput
          v-model:description="description"
          v-model:duration="duration"
          v-model:ratio="ratio"
          v-model:scene="scene"
        />

        <button class="btn-back" @click="phase = parsed ? 'douyin' : 'script'">
          ← 返回上一步
        </button>

        <button
          class="btn-generate"
          :class="{ loading: generateLoading }"
          :disabled="generateLoading"
          @click="handleGenerate"
        >
          <span v-if="!generateLoading" class="generate-content">
            <span class="generate-icon">✦</span>
            生成提示词
          </span>
          <span v-else class="generate-content">
            <span class="spinner"></span>
            生成中...
          </span>
        </button>
      </template>

      <button class="btn-ghost" @click="handleResetAll">
        清空全部内容
      </button>
    </div>

    <div class="right-col">
      <template v-if="phase === 'douyin'">
        <DouyinParsePanel
          :key="parsedResultKey"
          :extracted-video="extractedVideo"
          :video-loading="videoLoading"
          :video-error="videoError"
          :parsed="parsed"
          :loading="parseLoading"
          :error="parseError"
          @retry="handleParseDouyin"
          @cleanup-artifacts="handleCleanupArtifacts"
          @use-for-script="handleUseParsedForScript"
          @use-directly="handleUseParsedDirectly"
        />

        <div v-if="!videoLoading && !parseLoading && !videoError && !parseError && !extractedVideo && !parsed" class="empty-state glass-card">
          <div class="empty-icon">🎥</div>
          <div class="empty-title">先提取视频</div>
          <div class="empty-desc">
            输入抖音分享文本或链接后，先提取可在线播放的视频；<br>
            如需人物、场景和文案，再继续解析内容。
          </div>
        </div>
      </template>

      <template v-else-if="phase === 'script'">
        <div v-if="!chatStarted" class="empty-state glass-card">
          <div class="empty-icon">🎬</div>
          <div class="empty-title">剧本创作</div>
          <div class="empty-desc">上传参考图片，描述你的想法<br>AI 创意总监将通过多轮对话帮你打磨剧本</div>
        </div>

        <div v-else class="chat-wrapper glass-card">
          <div ref="chatEl" class="chat-messages">
            <template v-for="(msg, i) in chatMessages" :key="i">
              <div
                v-if="typeof msg.content === 'string'"
                :class="['chat-bubble', msg.role]"
              >
                <div class="bubble-inner" v-html="renderMd(msg.content)" />
              </div>
              <div v-else :class="['chat-bubble', msg.role]">
                <div class="bubble-inner">
                  <template v-for="(part, j) in msg.content" :key="j">
                    <img
                      v-if="isImagePart(part)"
                      :src="part.image_url.url"
                      class="chat-image"
                    >
                    <span v-else-if="isTextPart(part)">
                      {{ part.text }}
                    </span>
                  </template>
                </div>
              </div>
            </template>

            <div v-if="currentReply" class="chat-bubble assistant">
              <div class="bubble-inner" v-html="renderMd(currentReply)" />
            </div>

            <div v-if="chatLoading && !currentReply" class="chat-bubble assistant">
              <div class="bubble-inner typing">
                <span /><span /><span />
              </div>
            </div>
          </div>

          <div v-if="chatError" class="chat-error">{{ chatError }}</div>

          <div class="chat-input-row">
            <textarea
              v-model="followUp"
              class="chat-input"
              placeholder="继续和 AI 讨论，或提出修改意见…"
              rows="2"
              :disabled="chatLoading"
              @keydown.enter.exact.prevent="handleFollowUp"
            />
            <button
              class="btn-send"
              :disabled="!followUp.trim() || chatLoading"
              @click="handleFollowUp"
            >
              发送
            </button>
          </div>
        </div>
      </template>

      <template v-else>
        <ResultPanel
          :result="generateResult"
          :loading="generateLoading"
          :error="generateError"
          @regenerate="handleGenerate"
        />
        <div v-if="!generateResult && !generateLoading && !generateError" class="empty-state glass-card">
          <div class="empty-icon">✦</div>
          <div class="empty-title">准备好了</div>
          <div class="empty-desc">调整参数后点击「生成提示词」</div>
        </div>
      </template>
    </div>
  </main>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import DouyinParsePanel from '../components/DouyinParsePanel.vue'
import DouyinSessionPanel from '../components/DouyinSessionPanel.vue'
import ImageUpload from '../components/ImageUpload.vue'
import PromptInput from '../components/PromptInput.vue'
import ResultPanel from '../components/ResultPanel.vue'
import { useApiConfig } from '../composables/useApiConfig'
import { useChat } from '../composables/useChat'
import { useDouyinParse } from '../composables/useDouyinParse'
import { useDouyinSession } from '../composables/useDouyinSession'
import { useGenerate } from '../composables/useGenerate'
import type { ImageItem } from '../composables/useGenerate'
import type {
  ExtractedDouyinVideoPayload,
  ParsedCopyInfo,
  ParsedDouyinPayload,
  ParsedPersonInfo,
  ParsedSceneInfo,
} from '../types/douyin'

type MessageImagePart = {
  type: 'image_url'
  image_url: {
    url: string
  }
}

type MessageTextPart = {
  type: 'text'
  text: string
}

type MessageContentPart = MessageImagePart | MessageTextPart

const { config: apiConfig } = useApiConfig()
const { result: generateResult, loading: generateLoading, error: generateError, generate } = useGenerate()
const { messages: chatMessages, loading: chatLoading, error: chatError, currentReply, send, reset: chatReset } = useChat()
const {
  extractedVideo,
  videoLoading,
  videoError,
  parsed,
  loading: parseLoading,
  error: parseError,
  extractVideo,
  parse,
  cleanupArtifacts,
  reset: resetParse,
} = useDouyinParse()
const {
  state: douyinSession,
  loading: sessionLoading,
  error: sessionError,
  refresh: refreshDouyinSession,
  start: startDouyinSession,
  logout: logoutDouyinSession,
} = useDouyinSession()

const phase = ref<'douyin' | 'script' | 'prompt'>('douyin')
const generationSource = ref<'manual' | 'douyin'>('manual')
const showSessionPanel = ref(false)
const douyinUrl = ref('')
const images = ref<ImageItem[]>([])
const brief = ref('')
const followUp = ref('')
const chatStarted = ref(false)
const chatEl = ref<HTMLElement | null>(null)

const description = ref('')
const duration = ref(8)
const ratio = ref<'16:9' | '9:16'>('16:9')
const scene = ref('不限')

const parsedResultKey = computed(() => {
  return JSON.stringify({
    extractedVideo: extractedVideo.value
      ? {
          sourceUrl: extractedVideo.value.sourceUrl,
          title: extractedVideo.value.title,
          author: extractedVideo.value.author,
          videoId: extractedVideo.value.videoId,
          proxyVideoUrl: extractedVideo.value.proxyVideoUrl,
        }
      : null,
    parsed: parsed.value
      ? {
          sourceUrl: parsed.value.sourceUrl,
          title: parsed.value.title,
          author: parsed.value.author,
          rawText: parsed.value.copy.rawText,
          rawTranscript: parsed.value.rawTranscript,
          summary: parsed.value.summary,
          people: parsed.value.people.map((person) => person.name || ''),
          scenes: parsed.value.scenes.map((scene) => scene.location || scene.setting || ''),
          parseStatus: parsed.value.parseStatus,
          artifactId: parsed.value.artifactId,
          hasRetainedArtifacts: parsed.value.hasRetainedArtifacts,
          cleanupStatus: parsed.value.cleanupStatus,
          usedVideoAnalysis: parsed.value.usedVideoAnalysis,
        }
      : null,
  })
})
const canEnterScript = computed(() => Boolean(parsed.value) || chatStarted.value || brief.value.trim())
const canEnterPrompt = computed(() => Boolean(parsed.value) || Boolean(lastAssistantMessage.value) || Boolean(description.value.trim()))

const lastAssistantMessage = computed(() => {
  const msgs = chatMessages.value
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].role === 'assistant' && typeof msgs[i].content === 'string') {
      return msgs[i].content as string
    }
  }
  return ''
})

function isImagePart(part: unknown): part is MessageImagePart {
  return typeof part === 'object' && part !== null && 'type' in part && part.type === 'image_url' && 'image_url' in part
}

function isTextPart(part: unknown): part is MessageTextPart {
  return typeof part === 'object' && part !== null && 'type' in part && part.type === 'text' && 'text' in part
}

function renderMd(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/\n/g, '<br>')
}

function scrollToBottom(): void {
  nextTick(() => {
    if (chatEl.value) {
      chatEl.value.scrollTop = chatEl.value.scrollHeight
    }
  })
}

watch([() => chatMessages.value.length, currentReply], scrollToBottom)

void refreshDouyinSession()

function formatList(items?: string[]): string {
  return items && items.length > 0 ? items.join('、') : '未提取'
}

function formatPerson(person: ParsedPersonInfo, index: number): string {
  return [
    `人物${index + 1}：${person.name || '未命名人物'}`,
    `- 性别：${person.gender || '未提取'}`,
    `- 年龄：${person.ageRange || '未提取'}`,
    `- 外形：${formatList(person.appearance)}`,
    `- 穿搭：${formatList(person.outfit)}`,
    `- 动作：${formatList(person.actions)}`,
    `- 气质：${formatList(person.personality)}`,
  ].join('\n')
}

function formatScene(sceneItem: ParsedSceneInfo, index: number): string {
  return [
    `场景${index + 1}：${sceneItem.location || sceneItem.setting || '未命名场景'}`,
    `- 设定：${sceneItem.setting || '未提取'}`,
    `- 时间：${sceneItem.timeOfDay || '未提取'}`,
    `- 氛围：${formatList(sceneItem.atmosphere)}`,
    `- 道具：${formatList(sceneItem.props)}`,
    `- 镜头：${formatList(sceneItem.cameraLanguage)}`,
  ].join('\n')
}

function formatCopy(copy: ParsedCopyInfo): string {
  return [
    `原文案：${copy.rawText || '未提取'}`,
    `钩子：${formatList(copy.hooks)}`,
    `卖点：${formatList(copy.sellingPoints)}`,
    `行动引导：${copy.callToAction || '未提取'}`,
    `语气：${formatList(copy.tone)}`,
  ].join('\n')
}

function buildParsedSummary(data: ParsedDouyinPayload): string {
  const people = data.people.length > 0 ? data.people.map(formatPerson).join('\n\n') : '未提取到人物信息'
  const scenes = data.scenes.length > 0 ? data.scenes.map(formatScene).join('\n\n') : '未提取到场景信息'
  const summaryParts = [
    `来源链接：${data.sourceUrl}`,
    `视频标题：${data.title || '未提取'}`,
    `作者：${data.author || '未提取'}`,
    `内容摘要：${data.summary || '未提取'}`,
    '',
    '【人物信息】',
    people,
    '',
    '【场景信息】',
    scenes,
    '',
    '【文案信息】',
    formatCopy(data.copy),
  ]

  if (data.rawTranscript) {
    summaryParts.push('', '【字幕摘录】', data.rawTranscript.slice(0, 800))
  }

  return summaryParts.join('\n')
}

function buildScriptSeed(data: ParsedDouyinPayload): string {
  return [
    '请基于以下抖音视频拆解结果，帮我整理成一个可复用的创意剧本。',
    '要求重点梳理人物设定、场景氛围、文案逻辑和镜头组织，并给出可继续优化的方向。',
    '',
    buildParsedSummary(data),
  ].join('\n')
}

function buildPromptDescription(data: ParsedDouyinPayload): string {
  return [
    '请基于这条抖音视频的核心结构，生成可直接用于视频创作的提示词。',
    '重点保留人物设定、场景氛围和文案节奏，但要适合重新创作，不要简单复述原视频。',
    '',
    buildParsedSummary(data),
  ].join('\n')
}

function buildVideoSeed(data: ExtractedDouyinVideoPayload): string {
  return [
    `来源链接：${data.sourceUrl}`,
    `视频标题：${data.title || '未提取'}`,
    `作者：${data.author || '未提取'}`,
    '已先完成视频提取，可在右侧直接在线播放。',
  ].join('\n')
}

async function handleExtractDouyinVideo(): Promise<void> {
  const data = await extractVideo(douyinUrl.value)
  if (!data) {
    showSessionPanel.value = true
    return
  }

  generationSource.value = 'douyin'
  if (!brief.value.trim()) {
    brief.value = buildVideoSeed(data)
  }
}

async function handleParseDouyin(): Promise<void> {
  const data = await parse(douyinUrl.value)
  if (!data) {
    showSessionPanel.value = true
    return
  }

  generationSource.value = 'douyin'
  brief.value = buildScriptSeed(data)
  description.value = buildPromptDescription(data)
}

function handleSkipDouyin(): void {
  generationSource.value = 'manual'
  phase.value = 'script'
}

function handleUseParsedForScript(): void {
  if (!parsed.value) {
    return
  }

  brief.value = buildScriptSeed(parsed.value)
  phase.value = 'script'
}

function handleUseParsedDirectly(): void {
  if (!parsed.value) {
    return
  }

  description.value = buildPromptDescription(parsed.value)
  phase.value = 'prompt'
}

async function handleCleanupArtifacts(artifactId: string): Promise<void> {
  if (!parsed.value?.cleanupToken) {
    return
  }

  await cleanupArtifacts(artifactId, parsed.value.cleanupToken)
}

async function handleStart(): Promise<void> {
  if (!brief.value.trim()) {
    return
  }

  chatStarted.value = true
  await send(apiConfig.value, brief.value, images.value)
}

async function handleFollowUp(): Promise<void> {
  if (!followUp.value.trim() || chatLoading.value) {
    return
  }

  const text = followUp.value
  followUp.value = ''
  await send(apiConfig.value, text)
}

function handleResetChat(): void {
  chatReset()
  chatStarted.value = false
  followUp.value = ''
  if (parsed.value) {
    brief.value = buildScriptSeed(parsed.value)
    return
  }
  brief.value = ''
}

function handleUseScript(): void {
  description.value = lastAssistantMessage.value
  phase.value = 'prompt'
}

async function handleGenerate(): Promise<void> {
  await generate(apiConfig.value, {
    description: description.value,
    duration: duration.value,
    ratio: ratio.value,
    scene: scene.value,
    images: images.value,
    parsedContext: parsed.value,
    sourceMode: generationSource.value,
  })
}

function handleResetAll(): void {
  resetParse()
  chatReset()
  phase.value = 'douyin'
  generationSource.value = 'manual'
  showSessionPanel.value = false
  douyinUrl.value = ''
  images.value = []
  brief.value = ''
  followUp.value = ''
  chatStarted.value = false
  description.value = ''
  duration.value = 8
  ratio.value = '16:9'
  scene.value = '不限'
}
</script>

<style scoped>
.app-main {
  max-width: 1200px;
  margin: 0 auto;
  padding: 32px 24px;
  display: grid;
  grid-template-columns: 360px 1fr;
  gap: 24px;
  align-items: start;
}

.left-col {
  display: flex;
  flex-direction: column;
  gap: 16px;
  position: sticky;
  top: 88px;
}

.right-col {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-height: 500px;
}

.step-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.step-label {
  font-size: 0.78rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--text-muted);
}

.step-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.step-item {
  width: 100%;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: rgba(255,255,255,0.03);
  color: var(--text-secondary);
  text-align: left;
  cursor: pointer;
  transition: all 0.2s;
}

.step-item.active {
  color: var(--text-primary);
  border-color: rgba(139,92,246,0.45);
  background: rgba(139,92,246,0.12);
}

.step-item:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.input-card {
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

.field-hint {
  margin: 0;
  color: var(--text-muted);
  font-size: 0.82rem;
  line-height: 1.6;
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

.btn-generate {
  width: 100%;
  padding: 14px;
  border-radius: 12px;
  border: none;
  background: var(--gradient-btn);
  color: white;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: opacity 0.2s, transform 0.1s;
}

.btn-generate:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-generate:not(:disabled):hover {
  opacity: 0.9;
}

.btn-generate:not(:disabled):active {
  transform: scale(0.98);
}

.btn-secondary,
.btn-ghost {
  width: 100%;
  padding: 10px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text-secondary);
  font-size: 0.9rem;
  cursor: pointer;
  transition: all 0.2s;
}

.btn-secondary:hover,
.btn-ghost:hover {
  background: rgba(255,255,255,0.05);
  color: var(--text-primary);
}

.optional-session-toggle {
  margin-top: 6px;
}

.btn-back {
  width: 100%;
  padding: 8px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: var(--text-muted);
  font-size: 0.85rem;
  cursor: pointer;
  text-align: left;
  transition: color 0.2s;
}

.btn-back:hover {
  color: var(--text-secondary);
}

.generate-content {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.generate-icon {
  font-size: 1rem;
}

.chat-wrapper {
  display: flex;
  flex-direction: column;
  height: 600px;
}

.chat-messages {
  flex: 1;
  overflow-y: auto;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.chat-bubble {
  max-width: 85%;
  padding: 10px 14px;
  border-radius: 12px;
  font-size: 0.9rem;
  line-height: 1.6;
}

.chat-bubble.user {
  align-self: flex-end;
  background: rgba(139,92,246,0.2);
  border: 1px solid rgba(139,92,246,0.3);
  color: var(--text-primary);
}

.chat-bubble.assistant {
  align-self: flex-start;
  background: rgba(255,255,255,0.05);
  border: 1px solid var(--border);
  color: var(--text-primary);
}

.bubble-inner code {
  background: rgba(255,255,255,0.1);
  padding: 1px 4px;
  border-radius: 3px;
  font-family: monospace;
  font-size: 0.85em;
}

.typing {
  display: flex;
  gap: 4px;
  align-items: center;
  height: 20px;
}

.typing span {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-muted);
  animation: bounce 1.2s infinite;
}

.typing span:nth-child(2) { animation-delay: 0.2s; }
.typing span:nth-child(3) { animation-delay: 0.4s; }

@keyframes bounce {
  0%, 60%, 100% { transform: translateY(0); }
  30% { transform: translateY(-6px); }
}

.chat-error {
  padding: 8px 16px;
  color: #f87171;
  font-size: 0.85rem;
}

.chat-input-row {
  display: flex;
  gap: 8px;
  padding: 12px 16px;
  border-top: 1px solid var(--border);
}

.chat-input {
  flex: 1;
  background: rgba(255,255,255,0.05);
  border: 1px solid var(--border);
  border-radius: 8px;
  color: var(--text-primary);
  padding: 8px 12px;
  font-size: 0.9rem;
  font-family: inherit;
  resize: none;
  line-height: 1.5;
}

.chat-input:focus {
  outline: none;
  border-color: var(--accent);
}

.btn-send {
  padding: 8px 16px;
  border-radius: 8px;
  border: none;
  background: var(--accent);
  color: white;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: opacity 0.2s;
}

.btn-send:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.chat-image {
  max-width: 120px;
  border-radius: 6px;
  display: block;
  margin-bottom: 6px;
}

.empty-state {
  padding: 60px 32px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.empty-icon {
  font-size: 2.5rem;
  opacity: 0.3;
}

.empty-title {
  font-size: 1rem;
  font-weight: 600;
  color: var(--text-secondary);
}

.empty-desc {
  font-size: 0.85rem;
  color: var(--text-muted);
  line-height: 1.7;
}

.spinner {
  width: 16px;
  height: 16px;
  border: 2px solid rgba(255,255,255,0.3);
  border-top-color: white;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 800px) {
  .app-main {
    grid-template-columns: 1fr;
    padding: 20px 16px;
  }

  .left-col {
    position: static;
  }
}
</style>

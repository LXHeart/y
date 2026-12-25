<template>
  <div v-if="videoLoading || loading || videoError || error || extractedVideo || parsed" class="parse-panel fade-in">
    <div v-if="videoError" class="error-box glass-card">
      <span class="error-icon">⚠</span> {{ videoError }}
    </div>

    <div v-if="error" class="error-box glass-card">
      <span class="error-icon">⚠</span> {{ error }}
    </div>

    <div v-if="videoLoading" class="loading-box glass-card">
      <div class="loading-dots">
        <span></span><span></span><span></span>
      </div>
      <div class="loading-text">正在提取视频...</div>
    </div>

    <div v-if="loading" class="loading-box glass-card">
      <div class="loading-dots">
        <span></span><span></span><span></span>
      </div>
      <div class="loading-text">正在解析抖音视频...</div>
    </div>

    <div v-if="extractedVideo || parsed" class="parse-box glass-card">
      <div class="parse-header">
        <div>
          <div class="parse-label">抖音处理结果</div>
          <div class="parse-title">{{ displayTitle }}</div>
          <div class="parse-meta">
            <span v-if="displayAuthor">作者：{{ displayAuthor }}</span>
            <span v-if="displayVideoId">视频ID：{{ displayVideoId }}</span>
          </div>
        </div>

        <img
          v-if="displayCoverUrl"
          :src="displayCoverUrl"
          alt="视频封面"
          class="cover-image"
        >
      </div>

      <div v-if="proxyVideoUrl" class="section-block video-preview-block">
        <div class="section-title">视频预览（在线代理）</div>
        <video
          :src="proxyVideoUrl"
          :poster="displayCoverUrl"
          controls
          playsinline
          preload="metadata"
          class="video-player"
        />
      </div>

      <div v-if="parsed?.localVideoUrl" class="section-block video-preview-block">
        <div class="section-title">解析产物视频（本地缓存）</div>
        <video
          :src="parsed.localVideoUrl"
          :poster="parsed.coverUrl"
          controls
          playsinline
          preload="metadata"
          class="video-player"
        />
      </div>

      <div v-if="partialWarning" class="warning-box" role="status" aria-live="polite">
        <div class="warning-title">{{ partialTitle }}</div>
        <p class="warning-copy">{{ partialWarning }}</p>
      </div>

      <div v-if="artifactNotice" class="artifact-box" role="status" aria-live="polite">
        <div class="artifact-title">视频产物状态</div>
        <p class="artifact-copy">{{ artifactNotice }}</p>
      </div>

      <div v-if="provenanceLegendItems.length > 0" class="provenance-box" role="status" aria-live="polite">
        <div class="provenance-title">解析说明</div>
        <ul class="provenance-list">
          <li v-for="item in provenanceLegendItems" :key="item.label" class="provenance-item">
            <span :class="item.badgeClass">{{ item.label }}</span>
            <span class="provenance-copy">{{ item.description }}</span>
          </li>
        </ul>
      </div>

      <template v-if="parsed">
        <div v-if="parsed.summary" class="section-block">
          <div class="section-title-row">
            <div class="section-title">内容摘要</div>
            <span v-if="summarySourceLabel" class="summary-badge" :class="summarySourceBadgeClass">{{ summarySourceLabel }}</span>
          </div>
          <p class="section-copy">{{ parsed.summary }}</p>
        </div>

        <div class="section-grid">
          <section class="section-block">
            <div class="section-title-row">
              <div class="section-title">人物信息</div>
              <span v-if="props.parsed?.fallbackFieldsUsed?.people" class="inferred-badge">推测</span>
            </div>
            <template v-if="parsed.people.length > 0">
              <div v-for="(person, index) in parsed.people" :key="index" class="item-card">
                <div class="item-title">{{ person.name || `人物 ${index + 1}` }}</div>
                <ul class="detail-list">
                  <li v-if="person.gender">性别：{{ person.gender }}</li>
                  <li v-if="person.ageRange">年龄：{{ person.ageRange }}</li>
                  <li v-if="person.appearance?.length">外形：{{ person.appearance.join('、') }}</li>
                  <li v-if="person.outfit?.length">穿搭：{{ person.outfit.join('、') }}</li>
                  <li v-if="person.actions?.length">动作：{{ person.actions.join('、') }}</li>
                  <li v-if="person.personality?.length">气质：{{ person.personality.join('、') }}</li>
                </ul>
              </div>
            </template>
            <p v-else class="empty-text">暂未提取到人物信息</p>
          </section>

          <section class="section-block">
            <div class="section-title-row">
              <div class="section-title">场景信息</div>
              <span v-if="props.parsed?.fallbackFieldsUsed?.scenes" class="inferred-badge">推测</span>
            </div>
            <template v-if="parsed.scenes.length > 0">
              <div v-for="(scene, index) in parsed.scenes" :key="index" class="item-card">
                <div class="item-title">{{ scene.location || scene.setting || `场景 ${index + 1}` }}</div>
                <ul class="detail-list">
                  <li v-if="scene.setting">设定：{{ scene.setting }}</li>
                  <li v-if="scene.timeOfDay">时间：{{ scene.timeOfDay }}</li>
                  <li v-if="scene.atmosphere?.length">氛围：{{ scene.atmosphere.join('、') }}</li>
                  <li v-if="scene.props?.length">道具：{{ scene.props.join('、') }}</li>
                  <li v-if="scene.cameraLanguage?.length">镜头：{{ scene.cameraLanguage.join('、') }}</li>
                </ul>
              </div>
            </template>
            <p v-else class="empty-text">暂未提取到场景信息</p>
          </section>
        </div>

        <section class="section-block">
          <div class="section-title-row">
            <div class="section-title">文案信息</div>
            <span v-if="props.parsed?.fallbackFieldsUsed?.copy" class="inferred-badge">页面兜底</span>
            <span v-if="props.parsed?.fallbackFieldsUsed?.transcript" class="inferred-badge transcript-badge">页面文本兜底</span>
          </div>
          <ul class="detail-list">
            <li v-if="parsed.copy.rawText">原文案：{{ parsed.copy.rawText }}</li>
            <li v-else-if="parsed.rawTranscript">
              {{ transcriptLabel }}：{{ parsed.rawTranscript }}
            </li>
            <li v-if="parsed.copy.hooks?.length">钩子：{{ parsed.copy.hooks.join('、') }}</li>
            <li v-if="parsed.copy.sellingPoints?.length">卖点：{{ parsed.copy.sellingPoints.join('、') }}</li>
            <li v-if="parsed.copy.callToAction">行动引导：{{ parsed.copy.callToAction }}</li>
            <li v-if="parsed.copy.tone?.length">语气：{{ parsed.copy.tone.join('、') }}</li>
          </ul>
          <p v-if="!hasCopyContent" class="empty-text">暂未提取到文案信息</p>
        </section>
      </template>

      <div class="actions-row">
        <button v-if="parsed" class="btn-secondary" @click="$emit('retry')">重新解析</button>
        <button
          v-if="props.parsed?.artifactId && props.parsed.hasRetainedArtifacts"
          class="btn-secondary"
          @click="$emit('cleanup-artifacts', props.parsed.artifactId)"
        >
          删除临时视频
        </button>
        <button v-if="parsed" class="btn-secondary" @click="$emit('use-directly')">直接生成提示词</button>
        <button v-if="parsed" class="btn-primary" @click="$emit('use-for-script')">进入剧本整理</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { ExtractedDouyinVideoPayload, ParsedDouyinPayload } from '../types/douyin'

const props = defineProps<{
  extractedVideo: ExtractedDouyinVideoPayload | null
  videoLoading: boolean
  videoError: string
  parsed: ParsedDouyinPayload | null
  loading: boolean
  error: string
}>()

defineEmits<{
  retry: []
  'use-directly': []
  'use-for-script': []
  'cleanup-artifacts': [artifactId: string]
}>()

function truncateText(value: string | undefined, maxLength: number): string {
  if (!value) {
    return ''
  }

  return value.length > maxLength ? `${value.slice(0, maxLength).trim()}…` : value
}

const displayTitle = computed(() => {
  const candidate = props.parsed?.title
    || props.extractedVideo?.title
    || props.parsed?.copy.rawText
    || props.parsed?.rawTranscript

  return truncateText(candidate, 48) || '未提取到标题'
})

const displayAuthor = computed(() => {
  return props.parsed?.author || props.extractedVideo?.author || ''
})

const displayVideoId = computed(() => {
  return props.parsed?.videoId || props.extractedVideo?.videoId || ''
})

const displayCoverUrl = computed(() => {
  return props.parsed?.coverUrl || props.extractedVideo?.coverUrl || ''
})

const proxyVideoUrl = computed(() => props.extractedVideo?.proxyVideoUrl || '')

const summarySourceLabel = computed(() => {
  switch (props.parsed?.summarySource) {
    case 'model':
      return '模型摘要'
    case 'media_fallback':
      return '媒体兜底'
    case 'page_fallback':
      return '页面兜底'
    case 'challenge_notice':
      return '验证页提示'
    default:
      return ''
  }
})

const summarySourceBadgeClass = computed(() => {
  switch (props.parsed?.summarySource) {
    case 'model':
      return 'summary-badge--model'
    case 'media_fallback':
      return 'summary-badge--media'
    case 'page_fallback':
      return 'summary-badge--page'
    case 'challenge_notice':
      return 'summary-badge--challenge'
    default:
      return ''
  }
})

const provenanceLegendItems = computed(() => {
  if (!props.parsed) {
    return []
  }

  const items: Array<{ label: string, description: string, badgeClass: string }> = []

  if (props.parsed.fallbackFieldsUsed?.copy) {
    items.push({
      label: '页面兜底',
      description: '文案字段混入了页面标题、简介或可见文本的兜底结果，仅供参考。',
      badgeClass: 'inferred-badge',
    })
  }

  if (props.parsed.fallbackFieldsUsed?.transcript) {
    items.push({
      label: '页面文本兜底',
      description: '当前“原文案”来自页面可见文本，不是稳定的转写结果。',
      badgeClass: 'inferred-badge transcript-badge',
    })
  }

  return items
})

const transcriptLabel = computed(() => {
  if (props.parsed?.fallbackFieldsUsed?.transcript) {
    return '页面兜底文本'
  }

  return '原文案'
})

const hasCopyContent = computed(() => {
  if (!props.parsed) {
    return false
  }

  const { copy } = props.parsed
  return Boolean(
    copy.rawText ||
    copy.callToAction ||
    copy.hooks?.length ||
    copy.sellingPoints?.length ||
    copy.tone?.length ||
    props.parsed.rawTranscript,
  )
})

const partialTitle = computed(() => {
  if (!props.parsed?.parseStatus || props.parsed.parseStatus === 'complete') {
    return ''
  }

  if (props.parsed.summarySource === 'challenge_notice') {
    return '验证页导致部分解析'
  }

  if (props.parsed.summarySource === 'page_fallback') {
    return '已使用页面兜底结果'
  }

  if (props.parsed.summarySource === 'media_fallback') {
    return '摘要使用媒体兜底'
  }

  if (props.parsed.summarySource === 'model') {
    return '部分字段仍有兜底'
  }

  return '当前结果存在部分兜底'
})

const partialWarning = computed(() => {
  if (!props.parsed?.parseStatus || props.parsed.parseStatus === 'complete') {
    return ''
  }

  if (props.parsed.summarySource === 'challenge_notice') {
    return '当前抓到的是抖音验证页。已尽量保留可用的视频分析结果，但页面正文、摘要、转写或文案字段可能仍不完整。建议先重试解析；如仍不完整，可继续用当前结果进入剧本整理。'
  }

  if (props.parsed.summarySource === 'media_fallback') {
    return '当前主链路已完成视频分析，但模型没有返回稳定摘要，所以顶部摘要使用了媒体分析兜底说明；其余字段可继续结合下方内容判断。'
  }

  if (props.parsed.summarySource === 'model') {
    return '当前摘要仍来自模型提取，但转写或文案等其他字段可能用了兜底信息。请结合下方标记判断整体可信度。'
  }

  return '当前结果包含页面标题、简介或可见文本的兜底信息。人物和场景可继续参考，但摘要和文案建议再结合视频内容确认。'
})

const artifactNotice = computed(() => {
  if (!props.parsed) {
    return ''
  }

  if (props.parsed.hasRetainedArtifacts && props.parsed.artifactId) {
    return props.parsed.usedVideoAnalysis
      ? '本次解析已下载并保留后端临时视频素材，并已将视频线索用于结构化整理。确认不再需要后，可手动删除临时视频。'
      : '本次解析已下载并保留后端临时视频素材，当前结果主要结合页面信息与关键帧线索整理而成。确认不再需要后，可手动删除临时视频。'
  }

  if (props.parsed.cleanupStatus === 'deleted') {
    return '本次解析生成的临时视频已删除。'
  }

  return ''
})
</script>

<style scoped>
.parse-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.error-box {
  padding: 14px 18px;
  color: #f87171;
  border-color: rgba(248, 113, 113, 0.2);
  background: rgba(248, 113, 113, 0.05);
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.9rem;
}

.loading-box {
  padding: 32px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
}

.loading-dots {
  display: flex;
  gap: 6px;
}

.loading-dots span {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--accent-purple);
  animation: bounce 1.2s infinite;
}

.loading-dots span:nth-child(2) { animation-delay: 0.2s; }
.loading-dots span:nth-child(3) { animation-delay: 0.4s; }

@keyframes bounce {
  0%, 80%, 100% { transform: scale(0.6); opacity: 0.4; }
  40% { transform: scale(1); opacity: 1; }
}

.loading-text {
  color: var(--text-muted);
  font-size: 0.88rem;
}

.parse-box {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.parse-header {
  display: flex;
  justify-content: space-between;
  gap: 16px;
}

.parse-label {
  font-size: 0.78rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--text-muted);
  margin-bottom: 6px;
}

.parse-title {
  font-size: 1.1rem;
  font-weight: 700;
  color: var(--text-primary);
}

.parse-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 8px;
  color: var(--text-muted);
  font-size: 0.82rem;
}

.cover-image {
  width: 120px;
  height: 160px;
  border-radius: 14px;
  object-fit: cover;
  border: 1px solid var(--border);
}

.warning-box,
.artifact-box,
.provenance-box {
  padding: 14px 16px;
  border-radius: 14px;
}

.warning-box {
  border: 1px solid rgba(250, 204, 21, 0.22);
  background: rgba(250, 204, 21, 0.08);
}

.artifact-box {
  border: 1px solid rgba(96, 165, 250, 0.22);
  background: rgba(96, 165, 250, 0.08);
}

.provenance-box {
  border: 1px solid rgba(167, 139, 250, 0.18);
  background: rgba(167, 139, 250, 0.08);
}

.warning-title {
  color: #facc15;
}

.artifact-title {
  color: #93c5fd;
}

.provenance-title {
  color: #c4b5fd;
}

.warning-title,
.artifact-title,
.provenance-title {
  font-size: 0.88rem;
  font-weight: 700;
  margin-bottom: 6px;
}

.warning-copy,
.artifact-copy {
  margin: 0;
  font-size: 0.88rem;
  line-height: 1.6;
  color: var(--text-secondary);
}

.provenance-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.provenance-item {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 10px;
}

.provenance-copy {
  flex: 1;
  min-width: 220px;
  font-size: 0.86rem;
  line-height: 1.6;
  color: var(--text-secondary);
}

.video-preview-block {
  gap: 12px;
}

.video-player {
  width: 100%;
  border-radius: 18px;
  background: rgba(0, 0, 0, 0.35);
  border: 1px solid var(--border);
}

.section-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.section-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.section-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.section-title {
  font-size: 0.88rem;
  font-weight: 600;
  color: var(--text-secondary);
}

.inferred-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 700;
  color: #fbbf24;
  background: rgba(251, 191, 36, 0.12);
  border: 1px solid rgba(251, 191, 36, 0.22);
}

.summary-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 700;
  border: 1px solid transparent;
}

.summary-badge--model {
  color: #86efac;
  background: rgba(134, 239, 172, 0.12);
  border-color: rgba(134, 239, 172, 0.22);
}

.summary-badge--media {
  color: #c4b5fd;
  background: rgba(196, 181, 253, 0.12);
  border-color: rgba(196, 181, 253, 0.22);
}

.summary-badge--page {
  color: #fbbf24;
  background: rgba(251, 191, 36, 0.12);
  border-color: rgba(251, 191, 36, 0.22);
}

.summary-badge--challenge {
  color: #fca5a5;
  background: rgba(252, 165, 165, 0.12);
  border-color: rgba(252, 165, 165, 0.22);
}

.transcript-badge {
  color: #93c5fd;
  background: rgba(147, 197, 253, 0.12);
  border-color: rgba(147, 197, 253, 0.22);
}

.inline-hint {
  color: var(--text-muted);
  font-size: 0.82rem;
}

.section-note {
  margin: 0;
  font-size: 0.84rem;
  line-height: 1.6;
  color: var(--text-muted);
}

.section-copy {
  margin: 0;
  color: var(--text-primary);
  line-height: 1.7;
  font-size: 0.92rem;
}

.item-card {
  padding: 12px;
  border-radius: 14px;
  background: rgba(255,255,255,0.04);
  border: 1px solid var(--border);
}

.item-title {
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 8px;
}

.detail-list {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  color: var(--text-secondary);
  font-size: 0.88rem;
  line-height: 1.6;
}

.empty-text {
  margin: 0;
  font-size: 0.88rem;
  color: var(--text-muted);
}

.actions-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.btn-secondary,
.btn-primary {
  padding: 10px 16px;
  border-radius: 10px;
  font-size: 0.88rem;
  font-weight: 600;
  cursor: pointer;
  transition: opacity 0.2s, transform 0.1s;
}

.btn-secondary {
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text-secondary);
}

.btn-primary {
  border: none;
  background: var(--gradient-btn);
  color: white;
}

.btn-secondary:hover,
.btn-primary:hover {
  opacity: 0.92;
}

.btn-secondary:active,
.btn-primary:active {
  transform: scale(0.98);
}

@media (max-width: 800px) {
  .parse-header {
    flex-direction: column;
  }

  .cover-image {
    width: 100%;
    max-width: 240px;
    height: auto;
    aspect-ratio: 3 / 4;
  }

  .section-grid {
    grid-template-columns: 1fr;
  }
}
</style>

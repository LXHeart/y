<template>
  <div v-if="loading || error || parsed" class="parse-panel fade-in">
    <div v-if="error" class="error-box glass-card">
      <span class="error-icon">⚠</span> {{ error }}
    </div>

    <div v-if="loading" class="loading-box glass-card">
      <div class="loading-dots">
        <span></span><span></span><span></span>
      </div>
      <div class="loading-text">正在解析抖音视频...</div>
    </div>

    <div v-if="parsed" class="parse-box glass-card">
      <div class="parse-header">
        <div>
          <div class="parse-label">抖音解析结果</div>
          <div class="parse-title">{{ parsed.title || '未提取到标题' }}</div>
          <div class="parse-meta">
            <span v-if="parsed.author">作者：{{ parsed.author }}</span>
            <span v-if="parsed.videoId">视频ID：{{ parsed.videoId }}</span>
          </div>
        </div>

        <img
          v-if="parsed.coverUrl"
          :src="parsed.coverUrl"
          alt="视频封面"
          class="cover-image"
        >
      </div>

      <div v-if="partialWarning" class="warning-box" role="status" aria-live="polite">
        <div class="warning-title">部分解析成功</div>
        <p class="warning-copy">{{ partialWarning }}</p>
      </div>

      <div v-if="parsed.summary" class="section-block">
        <div class="section-title">内容摘要</div>
        <p class="section-copy">{{ parsed.summary }}</p>
      </div>

      <div class="section-grid">
        <section class="section-block">
          <div class="section-title-row">
            <div class="section-title">人物信息</div>
            <span v-if="props.parsed?.inferredFields?.people" class="inferred-badge">推测</span>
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
            <span v-if="props.parsed?.inferredFields?.scenes" class="inferred-badge">推测</span>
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
          <span v-if="props.parsed?.inferredFields?.copy" class="inferred-badge">推测</span>
        </div>
        <ul class="detail-list">
          <li v-if="parsed.copy.rawText">原文案：{{ parsed.copy.rawText }}</li>
          <li v-if="parsed.copy.hooks?.length">钩子：{{ parsed.copy.hooks.join('、') }}</li>
          <li v-if="parsed.copy.sellingPoints?.length">卖点：{{ parsed.copy.sellingPoints.join('、') }}</li>
          <li v-if="parsed.copy.callToAction">行动引导：{{ parsed.copy.callToAction }}</li>
          <li v-if="parsed.copy.tone?.length">语气：{{ parsed.copy.tone.join('、') }}</li>
        </ul>
        <p v-if="!hasCopyContent" class="empty-text">暂未提取到文案信息</p>
      </section>

      <div class="actions-row">
        <button class="btn-secondary" @click="$emit('retry')">重新解析</button>
        <button class="btn-secondary" @click="$emit('use-directly')">直接生成提示词</button>
        <button class="btn-primary" @click="$emit('use-for-script')">进入剧本整理</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { ParsedDouyinPayload } from '../types/douyin'

const props = defineProps<{
  parsed: ParsedDouyinPayload | null
  loading: boolean
  error: string
}>()

defineEmits<{
  retry: []
  'use-directly': []
  'use-for-script': []
}>()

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
    copy.tone?.length,
  )
})

const partialWarning = computed(() => {
  if (!props.parsed?.parseStatus || props.parsed.parseStatus === 'complete') {
    return ''
  }

  if (props.parsed.parseStatus === 'challenge_partial') {
    return '当前只提取到基础标题、作者或人物线索。由于抖音返回了验证页，场景和文案信息可能不完整。建议先重试解析；如仍不完整，可继续用当前结果进入剧本整理。'
  }

  return '当前结果来自兜底解析，基础标题、作者或人物线索可用，但场景和文案信息可能不完整。你可以先继续创作，也可以稍后重试解析。'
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

.warning-box {
  padding: 14px 16px;
  border-radius: 14px;
  border: 1px solid rgba(250, 204, 21, 0.22);
  background: rgba(250, 204, 21, 0.08);
}

.warning-title {
  font-size: 0.88rem;
  font-weight: 700;
  color: #facc15;
  margin-bottom: 6px;
}

.warning-copy {
  margin: 0;
  font-size: 0.88rem;
  line-height: 1.6;
  color: var(--text-secondary);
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

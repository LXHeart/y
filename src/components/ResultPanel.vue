<template>
  <div v-if="result || loading || error" class="result-panel fade-in">
    <div v-if="error" class="error-box glass-card">
      <span class="error-icon">⚠</span> {{ error }}
    </div>

    <div v-if="loading && !result" class="loading-placeholder glass-card">
      <div class="loading-dots">
        <span></span><span></span><span></span>
      </div>
      <div class="loading-text">正在生成提示词...</div>
    </div>

    <div v-if="result" class="result-box glass-card">
      <div class="result-header">
        <div class="result-title">
          <span class="result-icon">✦</span>
          生成结果
          <span v-if="loading" class="streaming-indicator">生成中</span>
        </div>
        <div class="result-actions">
          <button class="btn-ghost" @click="$emit('regenerate')">重新生成</button>
          <button class="btn-copy" :class="{ copied }" @click="copyResult">
            {{ copied ? '✓ 已复制' : '复制' }}
          </button>
        </div>
      </div>
      <div class="result-content" v-html="renderedResult"></div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'

const props = defineProps<{
  result: string
  loading: boolean
  error: string
}>()

defineEmits<{ regenerate: [] }>()

const copied = ref(false)

function copyResult() {
  navigator.clipboard.writeText(props.result).then(() => {
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  })
}

const renderedResult = computed(() => {
  return props.result
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>')
    .replace(/(版本[一二三四五\d]+[：:]?)/g, '<span class="version-tag">$1</span>')
    .replace(/(@图片\d+|@视频\d+|@音频\d+)/g, '<span class="ref-tag">$1</span>')
})
</script>

<style scoped>
.result-panel {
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

.loading-placeholder {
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

.result-box {
  padding: 20px;
}

.result-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}

.result-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
  font-size: 0.9rem;
  color: var(--text-primary);
}

.result-icon {
  background: var(--gradient-text);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}

.streaming-indicator {
  font-size: 0.7rem;
  padding: 2px 8px;
  border-radius: 20px;
  background: rgba(139,92,246,0.15);
  color: var(--accent-purple);
  border: 1px solid rgba(139,92,246,0.3);
  animation: pulse 1.5s infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}

.result-actions {
  display: flex;
  gap: 8px;
}

.btn-copy {
  padding: 6px 16px;
  border-radius: 8px;
  font-size: 0.85rem;
  font-weight: 500;
  background: rgba(139,92,246,0.15);
  color: var(--accent-purple);
  border: 1px solid rgba(139,92,246,0.3);
  transition: all 0.2s;
  cursor: pointer;
}

.btn-copy:hover {
  background: rgba(139,92,246,0.25);
}

.btn-copy.copied {
  background: rgba(6,182,212,0.15);
  color: var(--accent-cyan);
  border-color: rgba(6,182,212,0.3);
}

.result-content {
  font-size: 0.92rem;
  line-height: 1.8;
  color: var(--text-primary);
  white-space: pre-wrap;
  word-break: break-word;
}

:deep(.version-tag) {
  display: inline-block;
  font-weight: 700;
  background: var(--gradient-text);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  margin-top: 12px;
}

:deep(.ref-tag) {
  font-weight: 600;
  color: var(--accent-cyan);
  font-family: monospace;
  font-size: 0.88em;
  background: rgba(6,182,212,0.1);
  padding: 1px 5px;
  border-radius: 4px;
}
</style>

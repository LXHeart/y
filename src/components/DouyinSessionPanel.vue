<template>
  <section class="session-panel glass-card">
    <div class="session-header">
      <div>
        <div class="session-label">Optional Douyin Login</div>
        <h3 class="session-title">可选登录增强</h3>
      </div>
      <span class="session-status" :class="`status-${session?.status || 'missing'}`">
        {{ statusText }}
      </span>
    </div>

    <p class="session-desc">
      大多数链接可直接解析并播放视频；少数链接命中校验或只返回分享页信息时，再尝试登录增强即可。
    </p>

    <div v-if="session?.qrImageUrl && shouldShowQr" class="qr-card">
      <img :src="session.qrImageUrl" alt="抖音扫码二维码" class="qr-image">
      <p class="qr-hint">请使用抖音 App 扫码，并在手机上确认登录。</p>
    </div>

    <div class="session-meta" role="status" aria-live="polite">
      <p class="session-guidance-title">{{ guidanceTitle }}</p>
      <p class="session-guidance-copy">{{ guidanceCopy }}</p>
      <p v-if="actionHint" class="session-guidance-action">{{ actionHint }}</p>
      <p v-if="showRawMessage && session?.message" class="session-message">{{ session.message }}</p>
      <p v-if="session?.lastAuthenticatedAt" class="session-timestamp">
        最近登录：{{ formatDate(session.lastAuthenticatedAt) }}
      </p>
      <p v-if="session?.lastUsedAt" class="session-timestamp">
        最近解析复用：{{ formatDate(session.lastUsedAt) }}
      </p>
    </div>

    <div v-if="error" class="session-error">{{ error }}</div>

    <div class="session-actions">
      <button class="btn-primary" :disabled="loading" @click="$emit('start')">
        {{ primaryActionText }}
      </button>
      <button class="btn-secondary" :disabled="loading" @click="$emit('refresh')">
        刷新状态
      </button>
      <button
        v-if="session?.hasPersistedSession || shouldShowQr"
        class="btn-secondary"
        :disabled="loading"
        @click="$emit('logout')"
      >
        断开连接
      </button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { DouyinSessionState } from '../types/douyin'

const props = defineProps<{
  session: DouyinSessionState | null
  loading: boolean
  error: string
}>()

defineEmits<{
  start: []
  refresh: []
  logout: []
}>()

const statusText = computed(() => {
  switch (props.session?.status) {
    case 'launching':
      return '启动中'
    case 'qr_ready':
      return '待扫码'
    case 'waiting_for_confirm':
      return '待确认'
    case 'authenticated':
      return '已连接'
    case 'expired':
      return '已失效'
    case 'error':
      return '异常'
    default:
      return '未连接'
  }
})

const shouldShowQr = computed(() => props.session?.status === 'qr_ready' || props.session?.status === 'waiting_for_confirm')

const sessionStateKey = computed(() => props.session?.detailCode || props.session?.status || 'missing')

const guidanceTitle = computed(() => {
  switch (sessionStateKey.value) {
    case 'authenticated':
      return '当前已启用登录增强'
    case 'launching':
      return '正在准备登录增强'
    case 'qr_ready':
      return '扫码后可启用登录增强'
    case 'waiting_for_confirm':
      return '确认后可保存登录增强状态'
    case 'timeout':
    case 'session_expired':
      return '登录增强已失效'
    case 'login_failed':
      return '登录增强暂时异常'
    default:
      return '当前未启用登录增强'
  }
})

const guidanceCopy = computed(() => {
  switch (sessionStateKey.value) {
    case 'authenticated':
      return '当前已启用后端登录增强。大多数链接仍可直接解析；遇到命中校验的链接时，可优先复用该增强状态。'
    case 'launching':
      return '后端正在打开抖音网页登录页。页面准备好后，会显示二维码供手机扫码。'
    case 'qr_ready':
      return '完成扫码并确认后，后端通常会保存可复用登录态，供少数难解析链接提升命中率。'
    case 'waiting_for_confirm':
      return '手机端确认完成后，后端会尝试保存当前设备的网页登录态，作为解析增强使用。'
    case 'timeout':
    case 'session_expired':
      return '当前未启用登录增强，但这不影响你直接粘贴链接解析与播放视频。只有少数链接失败时才建议重新扫码。'
    case 'login_failed':
      return '登录增强暂不可用，但你仍可继续直接输入链接解析与播放视频。'
    default:
      return '当前未登录，不影响直接解析与播放视频。只有少数链接失败时，才需要尝试登录增强。'
  }
})

const actionHint = computed(() => {
  switch (sessionStateKey.value) {
    case 'launching':
      return '请稍等二维码加载完成。'
    case 'qr_ready':
      return '请使用抖音 App 扫码，并在手机上确认登录。'
    case 'waiting_for_confirm':
      return '请回到手机完成确认；如果长时间无响应，可重新生成二维码。'
    case 'timeout':
    case 'session_expired':
      return '只有当某些链接解析失败时，才建议重新扫码启用登录增强。'
    case 'login_failed':
      return '你可以先继续直接解析，也可以稍后重试登录增强。'
    default:
      return ''
  }
})

const showRawMessage = computed(() => sessionStateKey.value === 'timeout' || sessionStateKey.value === 'session_expired' || sessionStateKey.value === 'login_failed')

const primaryActionText = computed(() => {
  if (props.session?.status === 'authenticated') {
    return '重新连接'
  }

  if (props.session?.status === 'waiting_for_confirm') {
    return '重新生成二维码'
  }

  if (props.session?.status === 'expired' || props.session?.status === 'error') {
    return '重新扫码登录'
  }

  return '连接抖音'
})

function formatDate(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }

  return date.toLocaleString('zh-CN', {
    hour12: false,
  })
}
</script>

<style scoped>
.session-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.session-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.session-label {
  font-size: 0.78rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--text-muted);
}

.session-title {
  margin: 6px 0 0;
  font-size: 1rem;
  color: var(--text-primary);
}

.session-status {
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 0.74rem;
  font-weight: 700;
  border: 1px solid transparent;
}

.status-missing,
.status-launching {
  color: var(--text-muted);
  background: rgba(255,255,255,0.06);
  border-color: var(--border);
}

.status-qr_ready,
.status-waiting_for_confirm {
  color: #fbbf24;
  background: rgba(251, 191, 36, 0.12);
  border-color: rgba(251, 191, 36, 0.24);
}

.status-authenticated {
  color: #34d399;
  background: rgba(52, 211, 153, 0.12);
  border-color: rgba(52, 211, 153, 0.24);
}

.status-expired,
.status-error {
  color: #f87171;
  background: rgba(248, 113, 113, 0.12);
  border-color: rgba(248, 113, 113, 0.24);
}

.session-desc,
.session-guidance-title,
.session-guidance-copy,
.session-guidance-action,
.session-message,
.session-timestamp,
.qr-hint {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.88rem;
  line-height: 1.6;
}

.session-guidance-title {
  color: var(--text-primary);
  font-weight: 600;
}

.session-guidance-action {
  color: var(--text-muted);
}

.qr-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 16px;
  border-radius: 14px;
  background: rgba(255,255,255,0.04);
  border: 1px solid var(--border);
}

.qr-image {
  width: min(220px, 100%);
  aspect-ratio: 1;
  object-fit: contain;
  border-radius: 12px;
  background: white;
  padding: 10px;
}

.session-meta {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.session-error {
  color: #f87171;
  font-size: 0.85rem;
}

.session-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.btn-primary,
.btn-secondary {
  padding: 10px 16px;
  border-radius: 10px;
  font-size: 0.88rem;
  font-weight: 600;
  cursor: pointer;
  transition: opacity 0.2s, transform 0.1s;
}

.btn-primary {
  border: none;
  background: var(--gradient-btn);
  color: white;
}

.btn-secondary {
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text-secondary);
}

.btn-primary:disabled,
.btn-secondary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>

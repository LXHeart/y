<template>
  <div class="glass-card api-config">
    <button class="config-header" @click="expanded = !expanded">
      <div class="config-header-left">
        <span class="config-icon">⚙</span>
        <span class="config-title">API 配置</span>
        <span class="config-status" :class="{ configured: isConfigured }">
          {{ isConfigured ? '已配置' : '未配置' }}
        </span>
      </div>
      <span class="chevron" :class="{ open: expanded }">›</span>
    </button>

    <div v-if="expanded" class="config-body fade-in">
      <div class="field">
        <div class="section-label">API Base URL</div>
        <input
          v-model="config.baseUrl"
          type="url"
          placeholder="https://api.openai.com"
        />
      </div>
      <div class="field">
        <div class="section-label">API Key</div>
        <input
          v-model="config.apiKey"
          :type="showKey ? 'text' : 'password'"
          placeholder="sk-..."
        />
        <button class="btn-ghost toggle-key" @click="showKey = !showKey">
          {{ showKey ? '隐藏' : '显示' }}
        </button>
      </div>
      <div class="field">
        <div class="section-label">Model</div>
        <input
          v-model="config.model"
          type="text"
          placeholder="gpt-4o"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import type { ApiConfig } from '../composables/useApiConfig'

const props = defineProps<{ config: ApiConfig }>()
const emit = defineEmits<{ 'update:config': [ApiConfig] }>()

const expanded = ref(!props.config.apiKey)
const showKey = ref(false)

const config = computed({
  get: () => props.config,
  set: (val) => emit('update:config', val),
})

const isConfigured = computed(() => !!props.config.apiKey && !!props.config.baseUrl)
</script>

<style scoped>
.api-config {
  padding: 0;
  overflow: hidden;
}

.config-header {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 20px;
  background: transparent;
  cursor: pointer;
  color: var(--text-primary);
  transition: background 0.2s;
}

.config-header:hover {
  background: rgba(255,255,255,0.03);
}

.config-header-left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.config-icon {
  font-size: 1rem;
  opacity: 0.7;
}

.config-title {
  font-weight: 600;
  font-size: 0.9rem;
}

.config-status {
  font-size: 0.75rem;
  padding: 2px 8px;
  border-radius: 20px;
  background: rgba(255,255,255,0.06);
  color: var(--text-muted);
  border: 1px solid var(--border);
}

.config-status.configured {
  background: rgba(6, 182, 212, 0.1);
  color: var(--accent-cyan);
  border-color: rgba(6, 182, 212, 0.3);
}

.chevron {
  font-size: 1.2rem;
  color: var(--text-muted);
  transition: transform 0.2s;
  line-height: 1;
}

.chevron.open {
  transform: rotate(90deg);
}

.config-body {
  padding: 0 20px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  border-top: 1px solid var(--border);
  padding-top: 16px;
}

.field {
  position: relative;
}

.toggle-key {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  margin-top: 11px;
  padding: 3px 10px;
  font-size: 0.75rem;
}
</style>

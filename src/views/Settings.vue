<template>
  <main class="settings-main">
    <div class="settings-container">
      <div class="settings-header">
        <RouterLink to="/" class="back-btn">← 返回</RouterLink>
        <h1 class="settings-title">API 配置</h1>
      </div>

      <div class="glass-card settings-card">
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
          <div class="key-row">
            <input
              v-model="config.apiKey"
              :type="showKey ? 'text' : 'password'"
              placeholder="sk-..."
            />
            <button class="btn-ghost toggle-key" @click="showKey = !showKey">
              {{ showKey ? '隐藏' : '显示' }}
            </button>
          </div>
        </div>
        <div class="field">
          <div class="section-label">Model</div>
          <input
            v-model="config.model"
            type="text"
            placeholder="gpt-4o"
          />
        </div>

        <div class="save-row">
          <span class="save-status" :class="{ visible: saved }">已保存 ✓</span>
          <RouterLink to="/" class="btn-primary">完成</RouterLink>
        </div>
      </div>
    </div>
  </main>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useApiConfig } from '../composables/useApiConfig'

const { config } = useApiConfig()
const showKey = ref(false)
const saved = ref(false)

let saveTimer: ReturnType<typeof setTimeout>
watch(config, () => {
  saved.value = true
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => { saved.value = false }, 2000)
}, { deep: true })
</script>

<style scoped>
.settings-main {
  flex: 1;
  display: flex;
  justify-content: center;
  padding: 40px 24px;
}

.settings-container {
  width: 100%;
  max-width: 560px;
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.settings-header {
  display: flex;
  align-items: center;
  gap: 16px;
}

.back-btn {
  color: var(--text-muted);
  text-decoration: none;
  font-size: 0.9rem;
  transition: color 0.2s;
}

.back-btn:hover {
  color: var(--text-primary);
}

.settings-title {
  font-size: 1.4rem;
  font-weight: 700;
  margin: 0;
  background: linear-gradient(135deg, var(--accent-purple), var(--accent-cyan));
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}

.settings-card {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 28px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.key-row {
  position: relative;
  display: flex;
}

.key-row input {
  flex: 1;
}

.toggle-key {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  padding: 3px 10px;
  font-size: 0.75rem;
}

.save-row {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 16px;
  padding-top: 8px;
  border-top: 1px solid var(--border);
}

.save-status {
  font-size: 0.85rem;
  color: var(--accent-cyan);
  opacity: 0;
  transition: opacity 0.3s;
}

.save-status.visible {
  opacity: 1;
}

.btn-primary {
  padding: 10px 24px;
  background: linear-gradient(135deg, var(--accent-purple), var(--accent-cyan));
  border: none;
  border-radius: 10px;
  color: white;
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
  text-decoration: none;
  transition: opacity 0.2s;
}

.btn-primary:hover {
  opacity: 0.85;
}
</style>

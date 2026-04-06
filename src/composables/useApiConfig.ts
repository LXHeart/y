import { ref, watch } from 'vue'

export interface ApiConfig {
  baseUrl: string
  apiKey: string
  model: string
}

const STORAGE_KEY = 'seedance_api_config'

const defaultConfig: ApiConfig = {
  baseUrl: 'https://api.openai.com',
  apiKey: '',
  model: 'gpt-4o',
}

function loadConfig(): ApiConfig {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) return { ...defaultConfig, ...JSON.parse(stored) }
  } catch {}
  return { ...defaultConfig }
}

export function useApiConfig() {
  const config = ref<ApiConfig>(loadConfig())

  watch(config, (val) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(val))
  }, { deep: true })

  return { config }
}

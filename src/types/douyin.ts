export interface ApiResponse<T> {
  success: boolean
  data?: T
  error?: string
}

export interface ExtractedDouyinVideoPayload {
  sourceUrl: string
  platform: 'douyin'
  videoId?: string
  author?: string
  title?: string
  coverUrl?: string
  proxyVideoUrl: string
  usedSession: boolean
  fetchStage: 'page_json' | 'browser_json' | 'browser_network'
}

export interface ParsedPersonInfo {
  name?: string
  gender?: string
  ageRange?: string
  appearance?: string[]
  outfit?: string[]
  actions?: string[]
  personality?: string[]
}

export interface ParsedSceneInfo {
  location?: string
  setting?: string
  timeOfDay?: string
  atmosphere?: string[]
  props?: string[]
  cameraLanguage?: string[]
}

export interface ParsedCopyInfo {
  rawText?: string
  hooks?: string[]
  sellingPoints?: string[]
  callToAction?: string
  tone?: string[]
}

export interface ParsedDouyinPayload {
  sourceUrl: string
  platform: 'douyin'
  videoId?: string
  author?: string
  title?: string
  coverUrl?: string
  localVideoUrl?: string
  people: ParsedPersonInfo[]
  scenes: ParsedSceneInfo[]
  copy: ParsedCopyInfo
  summary?: string
  summarySource?: 'challenge_notice' | 'model' | 'media_fallback' | 'page_fallback'
  rawTranscript?: string
  parseStatus?: 'complete' | 'challenge_partial' | 'fallback_partial'
  fallbackFieldsUsed?: {
    people?: boolean
    scenes?: boolean
    copy?: boolean
    transcript?: boolean
  }
  artifactId?: string
  cleanupToken?: string
  hasRetainedArtifacts?: boolean
  cleanupStatus?: 'pending' | 'deleted'
  hasVideoArtifacts?: boolean
  usedVideoAnalysis?: boolean
}

export interface ApiResponse<T> {
  success: boolean
  data?: T
  error?: string
}

export interface DouyinArtifactCleanupResult {
  artifactId: string
  cleanupToken: string
  hasRetainedArtifacts: boolean
  cleanupStatus: 'pending' | 'deleted'
  originalVideoBytes: number
  normalizedVideoBytes?: number
  audioBytes?: number
  frameCount: number
  videoDurationSeconds?: number
  videoWidth?: number
  videoHeight?: number
}

export interface DouyinSessionState {
  status: 'missing' | 'launching' | 'qr_ready' | 'waiting_for_confirm' | 'authenticated' | 'expired' | 'error'
  hasPersistedSession: boolean
  qrImageUrl?: string
  detailCode?: 'missing' | 'launching' | 'qr_ready' | 'waiting_for_confirm' | 'authenticated' | 'timeout' | 'session_expired' | 'login_failed'
  message?: string
  lastAuthenticatedAt?: string
  lastUsedAt?: string
}

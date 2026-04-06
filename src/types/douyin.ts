export interface ApiResponse<T> {
  success: boolean
  data?: T
  error?: string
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
  people: ParsedPersonInfo[]
  scenes: ParsedSceneInfo[]
  copy: ParsedCopyInfo
  summary?: string
  rawTranscript?: string
  parseStatus?: 'complete' | 'challenge_partial' | 'fallback_partial'
  inferredFields?: {
    people?: boolean
    scenes?: boolean
    copy?: boolean
  }
}

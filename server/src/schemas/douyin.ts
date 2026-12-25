import { z } from 'zod'

const allowedHosts = [
  'douyin.com',
  'www.douyin.com',
  'v.douyin.com',
  'iesdouyin.com',
  'www.iesdouyin.com',
]

function hasAllowedDouyinUrl(input: string): boolean {
  const matches = input.match(/https:\/\/[^\s]+/g) || []

  return matches.some((value) => {
    try {
      const parsed = new URL(value)
      const hostname = parsed.hostname.toLowerCase()
      return parsed.protocol === 'https:' && allowedHosts.includes(hostname)
    } catch {
      return false
    }
  })
}

export const parseDouyinRequest = z.object({
  input: z.string().trim().min(1, '请输入抖音分享文本或链接').refine(hasAllowedDouyinUrl, '请输入包含有效抖音 HTTPS 链接的分享文本或链接'),
})

export const extractDouyinVideoRequest = parseDouyinRequest

export const cleanupDouyinArtifactRequest = z.object({
  token: z.string().trim()
    .min(1, '缺少清理凭证')
    .regex(/^[a-f0-9]{64}$/, '清理凭证格式无效'),
})

export const proxyDouyinVideoRequestParams = z.object({
  token: z.string().trim().min(1, '缺少视频代理凭证'),
})

export const douyinSessionResponseSchema = z.object({
  status: z.enum(['missing', 'launching', 'qr_ready', 'waiting_for_confirm', 'authenticated', 'expired', 'error']),
  hasPersistedSession: z.boolean(),
  qrImageUrl: z.string().optional(),
  detailCode: z.enum(['missing', 'launching', 'qr_ready', 'waiting_for_confirm', 'authenticated', 'timeout', 'session_expired', 'login_failed']).optional(),
  message: z.string().optional(),
  lastAuthenticatedAt: z.string().optional(),
  lastUsedAt: z.string().optional(),
})

export const modelExtractResponseSchema = z.object({
  people: z.array(z.object({
    name: z.string().optional(),
    gender: z.string().optional(),
    ageRange: z.string().optional(),
    appearance: z.array(z.string()).optional(),
    outfit: z.array(z.string()).optional(),
    actions: z.array(z.string()).optional(),
    personality: z.array(z.string()).optional(),
  })).default([]),
  scenes: z.array(z.object({
    location: z.string().optional(),
    setting: z.string().optional(),
    timeOfDay: z.string().optional(),
    atmosphere: z.array(z.string()).optional(),
    props: z.array(z.string()).optional(),
    cameraLanguage: z.array(z.string()).optional(),
  })).default([]),
  copy: z.object({
    rawText: z.string().optional(),
    hooks: z.array(z.string()).optional(),
    sellingPoints: z.array(z.string()).optional(),
    callToAction: z.string().optional(),
    tone: z.array(z.string()).optional(),
  }).default({}),
  summary: z.string().optional(),
  rawTranscript: z.string().optional(),
})
import { config as loadDotenv } from 'dotenv'
import { z } from 'zod'

loadDotenv()

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  MODEL_BASE_URL: z.string().url().default('https://api.openai.com'),
  MODEL_API_KEY: z.string().min(1, 'MODEL_API_KEY is required'),
  MODEL_NAME: z.string().default('gpt-4o-mini'),
  MODEL_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  DOUYIN_FETCH_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  DOUYIN_LOGIN_TIMEOUT_MS: z.coerce.number().int().positive().default(180000),
  DOUYIN_LOGIN_URL: z.string().url().default('https://www.douyin.com/'),
  DOUYIN_STORAGE_STATE_PATH: z.string().trim().default('server/.data/douyin-storage-state.json'),
  DOUYIN_ARTIFACTS_DIR: z.string().trim().default('server/.data/douyin-artifacts'),
  DOUYIN_DOWNLOAD_TIMEOUT_MS: z.coerce.number().int().positive().default(90000),
  DOUYIN_MEDIA_PROCESS_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  DOUYIN_MAX_VIDEO_BYTES: z.coerce.number().int().positive().default(104857600),
  FFMPEG_PATH: z.string().trim().default('ffmpeg'),
  FFPROBE_PATH: z.string().trim().default('ffprobe'),
  DOUYIN_ARTIFACT_TOKEN_SECRET: z.string().min(32, 'DOUYIN_ARTIFACT_TOKEN_SECRET must be at least 32 characters'),
  DOUYIN_USER_AGENT: z.string().default(
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
  ),
  DOUYIN_SESSION_MODE: z.enum(['anonymous', 'cookie_preferred', 'cookie_required']).default('anonymous'),
  DOUYIN_COOKIE: z.string().trim().optional().transform((value) => value || undefined),
  DOUYIN_COOKIE_USER_AGENT: z.string().trim().optional().transform((value) => value || undefined),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  TRUST_PROXY: z.enum(['0', '1']).optional(),
}).superRefine((value, context) => {
  if (value.DOUYIN_SESSION_MODE === 'cookie_required' && !value.DOUYIN_COOKIE) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['DOUYIN_COOKIE'],
      message: 'DOUYIN_COOKIE is required when DOUYIN_SESSION_MODE=cookie_required',
    })
  }
})

export const env = envSchema.parse(process.env)

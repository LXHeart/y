import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';
loadDotenv();
const envSchema = z.object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    CORS_ORIGIN: z.string().default('http://localhost:5173'),
    MODEL_BASE_URL: z.string().url().default('https://api.openai.com'),
    MODEL_API_KEY: z.string().min(1, 'MODEL_API_KEY is required'),
    MODEL_NAME: z.string().default('gpt-4o-mini'),
    MODEL_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
    DOUYIN_FETCH_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
    DOUYIN_USER_AGENT: z.string().default('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    TRUST_PROXY: z.enum(['0', '1']).optional(),
});
export const env = envSchema.parse(process.env);
//# sourceMappingURL=env.js.map
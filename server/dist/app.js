import cors from 'cors';
import express from 'express';
import path from 'path';
import { pinoHttp } from 'pino-http';
import { fileURLToPath } from 'url';
import douyinRouter from './routes/douyin.js';
import { env } from './lib/env.js';
import { AppError } from './lib/errors.js';
import { logger } from './lib/logger.js';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, '../../dist');
export function createApp() {
    const app = express();
    if (env.TRUST_PROXY === '1') {
        app.set('trust proxy', 1);
    }
    app.use(pinoHttp({ logger }));
    app.use(cors({ origin: env.CORS_ORIGIN }));
    app.use(express.json({ limit: '1mb' }));
    app.get('/health', (_req, res) => {
        res.json({ success: true });
    });
    app.use('/api/douyin', douyinRouter);
    app.use('/api-proxy', (_req, res) => {
        res.status(501).json({
            success: false,
            error: '生产环境暂未提供 /api-proxy，请直接配置前端调用真实模型服务或在后端补充代理实现。',
        });
    });
    if (env.NODE_ENV === 'production') {
        app.use(express.static(distDir));
        app.get(/^(?!\/api\/).*/, (_req, res) => {
            res.sendFile(path.join(distDir, 'index.html'));
        });
    }
    app.use((err, _req, res, _next) => {
        if (err instanceof AppError) {
            res.status(err.statusCode).json({
                success: false,
                error: err.message,
            });
            return;
        }
        logger.error({ err }, 'Unhandled server error');
        res.status(500).json({
            success: false,
            error: '服务暂时不可用，请稍后重试',
        });
    });
    return app;
}
//# sourceMappingURL=app.js.map
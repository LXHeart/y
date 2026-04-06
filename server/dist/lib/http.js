import { AppError } from './errors.js';
const allowedDouyinHosts = new Set(['douyin.com', 'www.douyin.com', 'v.douyin.com']);
function assertAllowedDouyinHost(url) {
    const parsed = new URL(url);
    if (!allowedDouyinHosts.has(parsed.hostname.toLowerCase())) {
        throw new AppError('抖音链接跳转到了不受信任的目标地址', 502);
    }
}
export async function fetchText(url, init, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await fetch(url, {
            ...init,
            redirect: 'follow',
            signal: controller.signal,
        });
        if (!response.ok) {
            throw new AppError(`上游请求失败：${response.status}`, 502);
        }
        assertAllowedDouyinHost(response.url);
        return {
            finalUrl: response.url,
            body: await response.text(),
        };
    }
    catch (error) {
        if (error instanceof AppError) {
            throw error;
        }
        if (error instanceof Error && error.name === 'AbortError') {
            throw new AppError('请求抖音页面超时', 504);
        }
        throw new AppError('请求抖音页面失败', 502);
    }
    finally {
        clearTimeout(timer);
    }
}
export async function postJson(url, body, headers, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...headers,
            },
            body: JSON.stringify(body),
            signal: controller.signal,
        });
        if (!response.ok) {
            const text = await response.text();
            throw new AppError(text || `模型请求失败：${response.status}`, 502);
        }
        return await response.json();
    }
    catch (error) {
        if (error instanceof AppError) {
            throw error;
        }
        if (error instanceof Error && error.name === 'AbortError') {
            throw new AppError('模型请求超时', 504);
        }
        throw new AppError('模型请求失败', 502);
    }
    finally {
        clearTimeout(timer);
    }
}
//# sourceMappingURL=http.js.map
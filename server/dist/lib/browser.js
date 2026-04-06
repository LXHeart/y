import { chromium } from 'playwright';
import { env } from './env.js';
import { AppError } from './errors.js';
const allowedDouyinHosts = new Set(['douyin.com', 'www.douyin.com', 'v.douyin.com']);
function assertAllowedDouyinHost(url) {
    const parsed = new URL(url);
    if (!allowedDouyinHosts.has(parsed.hostname.toLowerCase())) {
        throw new AppError('浏览器抓取跳转到了不受信任的目标地址', 502);
    }
}
export async function fetchPageWithBrowser(url) {
    const browser = await chromium.launch({ headless: true });
    try {
        const page = await browser.newPage({
            userAgent: env.DOUYIN_USER_AGENT,
            locale: 'zh-CN',
        });
        await page.goto(url, {
            waitUntil: 'domcontentloaded',
            timeout: env.DOUYIN_FETCH_TIMEOUT_MS,
        });
        await page.waitForTimeout(3000);
        const finalUrl = page.url();
        assertAllowedDouyinHost(finalUrl);
        return {
            finalUrl,
            html: await page.content(),
        };
    }
    catch (error) {
        if (error instanceof AppError) {
            throw error;
        }
        throw new AppError('浏览器抓取抖音页面失败', 502);
    }
    finally {
        await browser.close();
    }
}
//# sourceMappingURL=browser.js.map
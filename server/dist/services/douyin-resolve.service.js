import * as cheerio from 'cheerio';
import { fetchPageWithBrowser } from '../lib/browser.js';
import { env } from '../lib/env.js';
import { AppError } from '../lib/errors.js';
import { fetchText } from '../lib/http.js';
function extractVideoId(url) {
    const match = url.match(/video\/(\d+)/) || url.match(/modal_id=(\d+)/) || url.match(/aweme_id=(\d+)/);
    return match?.[1];
}
function collectJsonSnippets(html) {
    const scriptMatches = html.match(/<script[^>]*>([\s\S]*?)<\/script>/gi) || [];
    return scriptMatches
        .map((script) => script.replace(/<script[^>]*>|<\/script>/gi, '').trim())
        .filter((content) => {
        return content.startsWith('{')
            || content.startsWith('window.__')
            || content.includes('SIGI_STATE')
            || content.includes('__INITIAL_STATE__');
    })
        .slice(0, 10);
}
function extractMetaContent($, selectors) {
    for (const selector of selectors) {
        const value = $(selector).attr('content')?.trim();
        if (value) {
            return value;
        }
    }
    return undefined;
}
function detectChallengePage(html, visibleText) {
    const hints = [
        'Please wait',
        'waf_js',
        '_wafchallengeid',
        'captcha',
        'verify',
        '安全验证',
        '验证中',
        'window.WAFJS',
    ].filter((token) => html.includes(token) || visibleText.includes(token));
    return {
        isChallengePage: hints.length > 0,
        challengeHints: hints,
    };
}
function parseSourceMaterial(sourceUrl, finalUrl, body) {
    const $ = cheerio.load(body);
    const title = extractMetaContent($, [
        'meta[property="og:title"]',
        'meta[name="title"]',
        'meta[name="twitter:title"]',
    ]) || $('title').text().trim() || undefined;
    const metaDescription = extractMetaContent($, [
        'meta[name="description"]',
        'meta[property="og:description"]',
        'meta[name="twitter:description"]',
    ]);
    const coverUrl = extractMetaContent($, [
        'meta[property="og:image"]',
        'meta[name="twitter:image"]',
    ]);
    const author = extractMetaContent($, [
        'meta[name="author"]',
        'meta[property="og:site_name"]',
    ]);
    const visibleText = $('body').text().replace(/\s+/g, ' ').trim().slice(0, 6000);
    const pageJsonSnippets = collectJsonSnippets(body);
    const { isChallengePage, challengeHints } = detectChallengePage(body, visibleText);
    if (!visibleText && !title && !metaDescription && pageJsonSnippets.length === 0) {
        throw new AppError('未能从抖音页面提取有效内容', 502);
    }
    return {
        sourceUrl,
        resolvedUrl: finalUrl,
        videoId: extractVideoId(finalUrl),
        author,
        title,
        coverUrl,
        metaDescription,
        visibleText,
        pageJsonSnippets,
        isChallengePage,
        challengeHints,
    };
}
export async function resolveDouyinSource(url) {
    const initialResponse = await fetchText(url, {
        headers: {
            'User-Agent': env.DOUYIN_USER_AGENT,
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
            'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
            'Cache-Control': 'no-cache',
            Pragma: 'no-cache',
            Referer: 'https://www.douyin.com/',
        },
    }, env.DOUYIN_FETCH_TIMEOUT_MS);
    const initialMaterial = parseSourceMaterial(url, initialResponse.finalUrl, initialResponse.body);
    if (!initialMaterial.isChallengePage) {
        return initialMaterial;
    }
    const browserResponse = await fetchPageWithBrowser(url);
    return parseSourceMaterial(url, browserResponse.finalUrl, browserResponse.html);
}
//# sourceMappingURL=douyin-resolve.service.js.map
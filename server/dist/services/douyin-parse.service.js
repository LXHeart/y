import { resolveDouyinSource } from './douyin-resolve.service.js';
import { extractStructuredContent } from './model-extract.service.js';
export async function parseDouyinUrl(url) {
    const source = await resolveDouyinSource(url);
    const extracted = await extractStructuredContent(source);
    const summary = source.isChallengePage
        ? `当前抓到的是抖音安全校验页，尚未获取真实视频正文。命中特征：${source.challengeHints.join('、') || '未识别'}。`
        : extracted.summary;
    const rawTranscript = source.isChallengePage
        ? source.visibleText.slice(0, 1200)
        : extracted.rawTranscript;
    return {
        sourceUrl: source.sourceUrl,
        platform: 'douyin',
        videoId: source.videoId,
        author: source.author,
        title: source.title,
        coverUrl: source.coverUrl,
        people: extracted.people,
        scenes: extracted.scenes,
        copy: {
            rawText: extracted.copy.rawText,
            hooks: extracted.copy.hooks || [],
            sellingPoints: extracted.copy.sellingPoints || [],
            callToAction: extracted.copy.callToAction,
            tone: extracted.copy.tone || [],
        },
        summary,
        rawTranscript,
    };
}
//# sourceMappingURL=douyin-parse.service.js.map
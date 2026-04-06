import { z } from 'zod';
const allowedHosts = ['douyin.com', 'www.douyin.com', 'v.douyin.com'];
export const parseDouyinRequest = z.object({
    url: z.string().trim().url().refine((value) => {
        try {
            const parsed = new URL(value);
            const hostname = parsed.hostname.toLowerCase();
            return parsed.protocol === 'https:' && allowedHosts.includes(hostname);
        }
        catch {
            return false;
        }
    }, '请输入有效的抖音 HTTPS 链接'),
});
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
});
//# sourceMappingURL=douyin.js.map
interface ParsedPersonInfo {
  name?: string
  gender?: string
  ageRange?: string
  appearance?: string[]
  outfit?: string[]
  actions?: string[]
  personality?: string[]
}

interface ParsedSceneInfo {
  location?: string
  setting?: string
  timeOfDay?: string
  atmosphere?: string[]
  props?: string[]
  cameraLanguage?: string[]
}

interface ParsedCopyInfo {
  rawText?: string
  hooks?: string[]
  sellingPoints?: string[]
  callToAction?: string
  tone?: string[]
}

interface ParsedDouyinPayload {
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
import { AppError } from '../lib/errors.js'
import { resolveDouyinSource } from './douyin-resolve.service.js'
import { extractStructuredContent } from './model-extract.service.js'

function extractHashtags(text: string): string[] {
  const matches = text.match(/#([^#\s，。！？!,]+)/g) || []
  return Array.from(new Set(matches.map((tag) => tag.slice(1).trim()).filter(Boolean)))
}

function classifyHashtags(hashtags: string[]): {
  people: string[]
  sceneAtmosphere: string[]
  sellingPoints: string[]
  tone: string[]
} {
  const tone = hashtags.filter((tag) => /治愈|搞笑|热血|高级|浪漫|可爱|国风|日常/.test(tag))
  const sceneAtmosphere = hashtags.filter((tag) => /校园|办公室|户外|海边|街头|厨房|卧室|旅行|露营|咖啡|夜景|古风|夏日|冬日/.test(tag))
  const excludedPeopleTags = hashtags.filter((tag) => /计划|创作团|成长|日常|攻略|教程|记录|合集|作品|荣耀|官方|活动|挑战|话题/.test(tag))
  const people = hashtags.filter((tag) => {
    if (sceneAtmosphere.includes(tag) || tone.includes(tag) || excludedPeopleTags.includes(tag)) {
      return false
    }

    return /老师|同学|姐姐|哥哥|宝宝|女孩|男孩|李白|韩信|貂蝉|菠萝仔|小乔|妲己|露娜|鲁班|阿离|孙尚香/.test(tag)
  })
  const sellingPoints = hashtags.filter((tag) => !people.includes(tag) && !sceneAtmosphere.includes(tag) && !tone.includes(tag))

  return {
    people,
    sceneAtmosphere,
    sellingPoints,
    tone,
  }
}

function buildFallbackPeople(author: string | undefined, peopleTags: string[]): ParsedPersonInfo[] {
  const names = [author, ...peopleTags].filter(Boolean) as string[]
  return Array.from(new Set(names)).map((name) => ({ name }))
}

function buildFallbackScenes(sceneAtmosphere: string[]): ParsedSceneInfo[] {
  if (sceneAtmosphere.length === 0) {
    return []
  }

  return [{ atmosphere: sceneAtmosphere }]
}

function buildFallbackCopy(rawText: string | undefined, sellingPoints: string[], tone: string[]): ParsedCopyInfo {
  return {
    rawText,
    hooks: rawText ? [rawText] : [],
    sellingPoints,
    tone,
  }
}

function buildFallbackPayload(source: Awaited<ReturnType<typeof resolveDouyinSource>>): ParsedDouyinPayload {
  const hashtags = extractHashtags(source.title || source.metaDescription || source.visibleText)
  const classified = classifyHashtags(hashtags)
  const rawText = source.title || source.metaDescription || source.visibleText.slice(0, 1200) || undefined
  const summary = source.isChallengePage
    ? `当前抓到的是抖音安全校验页，尚未获取真实视频正文。命中特征：${source.challengeHints.join('、') || '未识别'}。`
    : source.title
      ? '已从抖音分享页提取到基础文案与作者信息，结构化人物和场景暂按兜底结果返回。'
      : '已提取到部分分享页信息，但模型结构化抽取暂未完成。'

  const people = buildFallbackPeople(source.author, classified.people)
  const scenes = buildFallbackScenes(classified.sceneAtmosphere)
  const copy = buildFallbackCopy(rawText, classified.sellingPoints, classified.tone)

  return {
    sourceUrl: source.sourceUrl,
    platform: 'douyin',
    videoId: source.videoId,
    author: source.author,
    title: source.title,
    coverUrl: source.coverUrl,
    people,
    scenes,
    copy,
    summary,
    rawTranscript: (rawText || source.visibleText).slice(0, 1200),
    parseStatus: source.isChallengePage ? 'challenge_partial' : 'fallback_partial',
    inferredFields: {
      people: people.length > 0,
      scenes: scenes.length > 0,
      copy: Boolean(copy.rawText || copy.hooks?.length || copy.sellingPoints?.length || copy.callToAction || copy.tone?.length),
    },
  }
}

export async function parseDouyinUrl(url: string): Promise<ParsedDouyinPayload> {
  const source = await resolveDouyinSource(url)

  try {
    const extracted = await extractStructuredContent(source)
    const summary = source.isChallengePage
      ? `当前抓到的是抖音安全校验页，尚未获取真实视频正文。命中特征：${source.challengeHints.join('、') || '未识别'}。`
      : extracted.summary

    const rawTranscript = source.isChallengePage
      ? source.visibleText.slice(0, 1200)
      : extracted.rawTranscript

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
      parseStatus: source.isChallengePage ? 'challenge_partial' : 'complete',
      inferredFields: source.isChallengePage
        ? {
            people: extracted.people.length > 0,
            scenes: extracted.scenes.length > 0,
            copy: Boolean(
              extracted.copy.rawText ||
              extracted.copy.hooks?.length ||
              extracted.copy.sellingPoints?.length ||
              extracted.copy.callToAction ||
              extracted.copy.tone?.length,
            ),
          }
        : undefined,
    }
  } catch (error: unknown) {
    if (error instanceof AppError) {
      return buildFallbackPayload(source)
    }

    throw error
  }
}

import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { chmod, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { z } from 'zod'
import { downloadToFile } from '../lib/http.js'
import { env } from '../lib/env.js'
import { AppError } from '../lib/errors.js'
import { logger } from '../lib/logger.js'

const execFileAsync = promisify(execFile)
const artifactRootDir = path.resolve(process.cwd(), env.DOUYIN_ARTIFACTS_DIR)
const ARTIFACT_METADATA_FILE = 'metadata.json'
const ORIGINAL_VIDEO_FILE = 'original.mp4'
const NORMALIZED_VIDEO_FILE = 'normalized.mp4'
const AUDIO_FILE = 'audio.wav'
const FRAMES_DIR = 'frames'
const FRAME_OUTPUT_PATTERN = 'frame-%03d.jpg'
const MAX_FRAME_COUNT = 6

export interface DouyinVideoAsset {
  sourceUrl: string
  resolvedUrl: string
  videoId?: string
  coverUrl?: string
  playableVideoUrl: string
  requestHeaders?: Record<string, string>
  usedSession: boolean
  fetchStage: 'page_json' | 'browser_json' | 'browser_network'
  snippetRank: number
}

export interface DouyinArtifactSummary {
  artifactId: string
  cleanupToken: string
  hasRetainedArtifacts: boolean
  cleanupStatus: 'pending' | 'deleted'
  originalVideoBytes: number
  normalizedVideoBytes?: number
  audioBytes?: number
  frameCount: number
  videoDurationSeconds?: number
  videoWidth?: number
  videoHeight?: number
}

const persistedArtifactMetadataSchema = z.object({
  artifactId: z.string().trim().regex(/^[a-f0-9-]{8,64}$/i),
  sourceUrl: z.string().trim().url().optional(),
  resolvedUrl: z.string().trim().url().optional(),
  videoId: z.string().trim().min(1).optional(),
  coverUrl: z.string().trim().url().optional(),
  createdAt: z.string().datetime().optional(),
  cleanupStatus: z.enum(['pending', 'deleted']),
  originalVideoBytes: z.number().int().nonnegative(),
  normalizedVideoBytes: z.number().int().nonnegative().optional(),
  audioBytes: z.number().int().nonnegative().optional(),
  frameCount: z.number().int().nonnegative(),
  videoDurationSeconds: z.number().nonnegative().optional(),
  videoWidth: z.number().int().positive().optional(),
  videoHeight: z.number().int().positive().optional(),
})

interface PersistedArtifactMetadata extends z.infer<typeof persistedArtifactMetadataSchema> {}

export interface DouyinArtifactContext {
  summary: DouyinArtifactSummary
  normalizedVideoPath: string
  audioPath: string
  framePaths: string[]
}

export interface DouyinArtifactVideoInfo {
  filePath: string
  size: number
  mimeType: 'video/mp4'
}

const ffprobeVideoStreamSchema = z.object({
  index: z.number().int().nonnegative().optional(),
  codec_type: z.string().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  disposition: z.object({
    attached_pic: z.number().int().optional(),
  }).optional(),
})

const ffprobeFormatSchema = z.object({
  duration: z.string().optional(),
})

const ffprobeResultSchema = z.object({
  streams: z.array(ffprobeVideoStreamSchema).optional(),
  format: ffprobeFormatSchema.optional(),
})

type FfprobeResult = z.infer<typeof ffprobeResultSchema>

function isSafeArtifactId(value: string): boolean {
  return /^[a-f0-9-]{8,64}$/i.test(value)
}

function getArtifactDirectoryPath(artifactId: string): string {
  if (!isSafeArtifactId(artifactId)) {
    throw new AppError('无效的临时文件标识', 400)
  }

  return path.join(artifactRootDir, artifactId)
}

async function ensureArtifactRootDirectory(): Promise<void> {
  await mkdir(artifactRootDir, { recursive: true, mode: 0o700 })
  await chmod(artifactRootDir, 0o700).catch(() => undefined)
}

async function ensureArtifactDirectory(artifactId: string): Promise<string> {
  const directoryPath = getArtifactDirectoryPath(artifactId)
  await mkdir(directoryPath, { recursive: true, mode: 0o700 })
  await chmod(directoryPath, 0o700).catch(() => undefined)
  return directoryPath
}

function getMetadataPath(directoryPath: string): string {
  return path.join(directoryPath, ARTIFACT_METADATA_FILE)
}

async function writeArtifactMetadata(directoryPath: string, metadata: PersistedArtifactMetadata): Promise<void> {
  const metadataPath = getMetadataPath(directoryPath)
  await writeFile(metadataPath, JSON.stringify(metadata, null, 2), 'utf8')
  await chmod(metadataPath, 0o600).catch(() => undefined)
}

function normalizePersistedFrameCount(frameCount: number): number {
  return Math.min(frameCount, MAX_FRAME_COUNT)
}

function buildArtifactSummary(metadata: PersistedArtifactMetadata): DouyinArtifactSummary {
  return {
    artifactId: metadata.artifactId,
    cleanupToken: createCleanupToken(metadata.artifactId),
    hasRetainedArtifacts: metadata.cleanupStatus !== 'deleted',
    cleanupStatus: metadata.cleanupStatus,
    originalVideoBytes: metadata.originalVideoBytes,
    normalizedVideoBytes: metadata.normalizedVideoBytes,
    audioBytes: metadata.audioBytes,
    frameCount: normalizePersistedFrameCount(metadata.frameCount),
    videoDurationSeconds: metadata.videoDurationSeconds,
    videoWidth: metadata.videoWidth,
    videoHeight: metadata.videoHeight,
  }
}

async function readArtifactMetadata(artifactId: string): Promise<PersistedArtifactMetadata> {
  const directoryPath = getArtifactDirectoryPath(artifactId)
  const metadataPath = getMetadataPath(directoryPath)

  let content: string

  try {
    content = await readFile(metadataPath, 'utf8')
  } catch {
    throw new AppError('未找到对应的临时视频产物', 404)
  }

  let parsed: unknown

  try {
    parsed = JSON.parse(content) as unknown
  } catch {
    logger.warn({ artifactId }, 'Douyin artifact metadata JSON parse failed')
    throw new AppError('临时视频元数据已损坏', 500)
  }

  try {
    const metadata = persistedArtifactMetadataSchema.parse(parsed)

    if (metadata.artifactId !== artifactId) {
      logger.warn({ artifactId, metadataArtifactId: metadata.artifactId }, 'Douyin artifact metadata identity mismatch')
      throw new AppError('临时视频元数据已损坏', 500)
    }

    if (metadata.frameCount > MAX_FRAME_COUNT) {
      logger.warn({ artifactId, frameCount: metadata.frameCount, maxFrameCount: MAX_FRAME_COUNT }, 'Douyin artifact metadata frameCount exceeds current limit')
    }

    return metadata
  } catch (error: unknown) {
    if (error instanceof AppError) {
      throw error
    }

    if (error instanceof z.ZodError) {
      logger.warn({ artifactId, issues: error.issues }, 'Douyin artifact metadata validation failed')
      throw new AppError('临时视频元数据已损坏', 500)
    }

    throw error
  }
}

function summarizeUrlForLog(url: string): { host: string, path: string } {
  try {
    const parsed = new URL(url)
    return {
      host: parsed.hostname,
      path: parsed.pathname,
    }
  } catch {
    return {
      host: 'unknown',
      path: 'unknown',
    }
  }
}

function summarizeAssetForLog(asset: DouyinVideoAsset): Record<string, unknown> {
  return {
    resolvedHost: new URL(asset.resolvedUrl).hostname,
    resolvedPath: new URL(asset.resolvedUrl).pathname,
    playableTarget: summarizeUrlForLog(asset.playableVideoUrl),
    videoId: asset.videoId,
    usedSession: asset.usedSession,
    fetchStage: asset.fetchStage,
    snippetRank: asset.snippetRank,
  }
}

function createCleanupToken(artifactId: string): string {
  return createHmac('sha256', env.DOUYIN_ARTIFACT_TOKEN_SECRET)
    .update(artifactId)
    .digest('hex')
}

function assertValidCleanupToken(artifactId: string, token: string): void {
  const expectedToken = createCleanupToken(artifactId)
  const expectedBuffer = Buffer.from(expectedToken, 'utf8')
  const actualBuffer = Buffer.from(token, 'utf8')

  if (expectedBuffer.length !== actualBuffer.length || !timingSafeEqual(expectedBuffer, actualBuffer)) {
    throw new AppError('清理凭证无效或已过期', 403)
  }
}

async function runCommand(
  command: string,
  args: string[],
  timeoutMs: number,
  options?: { includeStderrInOutput?: boolean },
): Promise<string> {
  try {
    const { stdout, stderr } = await execFileAsync(command, args, {
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024,
    })

    if (options?.includeStderrInOutput === false) {
      return stdout.trim()
    }

    return [stdout, stderr].filter(Boolean).join('\n').trim()
  } catch (error: unknown) {
    logger.warn({
      command,
      args,
      timeoutMs,
      err: error instanceof Error
        ? {
            name: error.name,
            message: error.message,
          }
        : {
            message: 'Unknown error',
          },
    }, 'Douyin media command failed')
    const message = error instanceof Error ? error.message : 'Unknown error'
    throw new AppError(`${command} 执行失败：${message}`, 502)
  }
}

type FfprobeVideoStream = z.infer<typeof ffprobeVideoStreamSchema>

function selectPrimaryVideoStream(streams?: FfprobeVideoStream[]): FfprobeVideoStream | undefined {
  const videoStreams = streams?.filter((stream) => stream.codec_type === 'video' && stream.disposition?.attached_pic !== 1) || []

  return [...videoStreams].sort((left, right) => {
    const leftArea = (left.width || 0) * (left.height || 0)
    const rightArea = (right.width || 0) * (right.height || 0)

    if (rightArea !== leftArea) {
      return rightArea - leftArea
    }

    return (right.width || 0) - (left.width || 0)
  })[0]
}

async function probeVideo(videoPath: string): Promise<{
  durationSeconds?: number
  width?: number
  height?: number
  primaryVideoStreamIndex?: number
}> {
  const output = await runCommand(env.FFPROBE_PATH, [
    '-v', 'error',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    videoPath,
  ], env.DOUYIN_MEDIA_PROCESS_TIMEOUT_MS, {
    includeStderrInOutput: false,
  })

  let parsed: unknown

  try {
    parsed = JSON.parse(output) as unknown
  } catch {
    logger.warn({ videoPath }, 'Douyin ffprobe JSON parse failed')
    throw new AppError('视频探测结果无效', 502)
  }

  let result: FfprobeResult

  try {
    result = ffprobeResultSchema.parse(parsed)
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      logger.warn({ videoPath, issues: error.issues }, 'Douyin ffprobe output validation failed')
      throw new AppError('视频探测结果无效', 502)
    }

    throw error
  }

  const videoStream = selectPrimaryVideoStream(result.streams)
  const durationSeconds = result.format?.duration ? Number(result.format.duration) : undefined

  return {
    durationSeconds: Number.isFinite(durationSeconds) ? durationSeconds : undefined,
    width: videoStream?.width,
    height: videoStream?.height,
    primaryVideoStreamIndex: videoStream?.index,
  }
}

function buildPrimaryVideoMapArgs(primaryVideoStreamIndex?: number): string[] {
  if (typeof primaryVideoStreamIndex !== 'number') {
    return []
  }

  return ['-map', `0:${primaryVideoStreamIndex}`]
}

async function normalizeVideo(inputPath: string, outputPath: string, primaryVideoStreamIndex?: number): Promise<void> {
  await runCommand(env.FFMPEG_PATH, [
    '-y',
    '-i',
    inputPath,
    ...buildPrimaryVideoMapArgs(primaryVideoStreamIndex),
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    '-an',
    outputPath,
  ], env.DOUYIN_MEDIA_PROCESS_TIMEOUT_MS)
}

async function extractAudio(inputPath: string, outputPath: string): Promise<void> {
  await runCommand(env.FFMPEG_PATH, [
    '-y',
    '-i',
    inputPath,
    '-vn',
    '-ac',
    '1',
    '-ar',
    '16000',
    outputPath,
  ], env.DOUYIN_MEDIA_PROCESS_TIMEOUT_MS)
}

async function extractFrames(inputPath: string, framesDirectoryPath: string, primaryVideoStreamIndex?: number): Promise<string[]> {
  await mkdir(framesDirectoryPath, { recursive: true, mode: 0o700 })
  await chmod(framesDirectoryPath, 0o700).catch(() => undefined)

  await runCommand(env.FFMPEG_PATH, [
    '-y',
    '-i',
    inputPath,
    ...buildPrimaryVideoMapArgs(primaryVideoStreamIndex),
    '-vf',
    `fps=1,scale=960:-1:force_original_aspect_ratio=decrease`,
    '-frames:v',
    String(MAX_FRAME_COUNT),
    path.join(framesDirectoryPath, FRAME_OUTPUT_PATTERN),
  ], env.DOUYIN_MEDIA_PROCESS_TIMEOUT_MS)

  const fileNames = await readdir(framesDirectoryPath)
  return fileNames
    .filter((fileName) => fileName.endsWith('.jpg'))
    .sort((left, right) => left.localeCompare(right))
    .map((fileName) => path.join(framesDirectoryPath, fileName))
}

async function getFileSize(filePath: string): Promise<number | undefined> {
  try {
    const fileStat = await stat(filePath)
    return fileStat.size
  } catch {
    return undefined
  }
}

export async function getDouyinArtifactOriginalVideoInfo(artifactId: string): Promise<DouyinArtifactVideoInfo> {
  const metadata = await readArtifactMetadata(artifactId)

  if (metadata.cleanupStatus === 'deleted') {
    throw new AppError('未找到对应的临时视频产物', 404)
  }

  const filePath = path.join(getArtifactDirectoryPath(artifactId), ORIGINAL_VIDEO_FILE)

  let fileStat
  try {
    fileStat = await stat(filePath)
  } catch {
    throw new AppError('未找到对应的临时视频产物', 404)
  }

  if (!fileStat.isFile()) {
    throw new AppError('未找到对应的临时视频产物', 404)
  }

  return {
    filePath,
    size: fileStat.size,
    mimeType: 'video/mp4',
  }
}

export async function createDouyinArtifacts(asset: DouyinVideoAsset): Promise<DouyinArtifactContext> {
  await ensureArtifactRootDirectory()

  const artifactId = randomUUID()
  const artifactDirectoryPath = await ensureArtifactDirectory(artifactId)
  const originalVideoPath = path.join(artifactDirectoryPath, ORIGINAL_VIDEO_FILE)
  const normalizedVideoPath = path.join(artifactDirectoryPath, NORMALIZED_VIDEO_FILE)
  const audioPath = path.join(artifactDirectoryPath, AUDIO_FILE)
  const framesDirectoryPath = path.join(artifactDirectoryPath, FRAMES_DIR)

  logger.info(summarizeAssetForLog(asset), 'Douyin artifact creation started')

  try {
    logger.info({
      artifactId,
      downloadTarget: summarizeUrlForLog(asset.playableVideoUrl),
      maxVideoBytes: env.DOUYIN_MAX_VIDEO_BYTES,
      timeoutMs: env.DOUYIN_DOWNLOAD_TIMEOUT_MS,
    }, 'Douyin artifact download started')

    const downloadResult = await downloadToFile(
      asset.playableVideoUrl,
      {
        headers: asset.requestHeaders,
      },
      env.DOUYIN_DOWNLOAD_TIMEOUT_MS,
      originalVideoPath,
      env.DOUYIN_MAX_VIDEO_BYTES,
    )

    logger.info({
      artifactId,
      finalTarget: summarizeUrlForLog(downloadResult.finalUrl),
      bytesWritten: downloadResult.bytesWritten,
      contentType: downloadResult.contentType,
    }, 'Douyin artifact download finished')

    await chmod(originalVideoPath, 0o600).catch(() => undefined)

    logger.info({ artifactId }, 'Douyin video probe started')
    const probe = await probeVideo(originalVideoPath)
    logger.info({ artifactId, probe }, 'Douyin video probe finished')

    logger.info({ artifactId }, 'Douyin video normalization started')
    await normalizeVideo(originalVideoPath, normalizedVideoPath, probe.primaryVideoStreamIndex)
    await chmod(normalizedVideoPath, 0o600).catch(() => undefined)
    logger.info({ artifactId }, 'Douyin video normalization finished')

    logger.info({ artifactId }, 'Douyin audio extraction started')
    await extractAudio(originalVideoPath, audioPath)
    await chmod(audioPath, 0o600).catch(() => undefined)
    logger.info({ artifactId }, 'Douyin audio extraction finished')

    logger.info({ artifactId }, 'Douyin frame extraction started')
    const framePaths = await extractFrames(originalVideoPath, framesDirectoryPath, probe.primaryVideoStreamIndex)
    logger.info({ artifactId, frameCount: framePaths.length }, 'Douyin frame extraction finished')

    const normalizedVideoBytes = await getFileSize(normalizedVideoPath)
    const audioBytes = await getFileSize(audioPath)

    const metadata: PersistedArtifactMetadata = {
      artifactId,
      sourceUrl: asset.sourceUrl,
      resolvedUrl: downloadResult.finalUrl,
      videoId: asset.videoId,
      coverUrl: asset.coverUrl,
      createdAt: new Date().toISOString(),
      cleanupStatus: 'pending',
      originalVideoBytes: downloadResult.bytesWritten,
      normalizedVideoBytes,
      audioBytes,
      frameCount: framePaths.length,
      videoDurationSeconds: probe.durationSeconds,
      videoWidth: probe.width,
      videoHeight: probe.height,
    }

    await writeArtifactMetadata(artifactDirectoryPath, metadata)

    logger.info({
      artifactId,
      frameCount: metadata.frameCount,
      originalVideoBytes: metadata.originalVideoBytes,
      normalizedVideoBytes: metadata.normalizedVideoBytes,
      audioBytes: metadata.audioBytes,
      durationSeconds: metadata.videoDurationSeconds,
      width: metadata.videoWidth,
      height: metadata.videoHeight,
    }, 'Douyin artifact creation finished')

    return {
      summary: {
        artifactId,
        cleanupToken: createCleanupToken(artifactId),
        hasRetainedArtifacts: true,
        cleanupStatus: 'pending',
        originalVideoBytes: metadata.originalVideoBytes,
        normalizedVideoBytes: metadata.normalizedVideoBytes,
        audioBytes: metadata.audioBytes,
        frameCount: metadata.frameCount,
        videoDurationSeconds: metadata.videoDurationSeconds,
        videoWidth: metadata.videoWidth,
        videoHeight: metadata.videoHeight,
      },
      normalizedVideoPath,
      audioPath,
      framePaths,
    }
  } catch (error: unknown) {
    logger.warn({
      artifactId,
      playableTarget: summarizeUrlForLog(asset.playableVideoUrl),
      fetchStage: asset.fetchStage,
      snippetRank: asset.snippetRank,
      err: error instanceof Error
        ? {
            name: error.name,
            message: error.message,
          }
        : {
            message: 'Unknown error',
          },
    }, 'Douyin artifact creation failed')
    await rm(artifactDirectoryPath, { recursive: true, force: true }).catch(() => undefined)
    throw error
  }
}

export async function removeDouyinArtifactsIfExists(artifactId: string): Promise<void> {
  const artifactDirectoryPath = getArtifactDirectoryPath(artifactId)
  await rm(artifactDirectoryPath, { recursive: true, force: true })
}

async function removeArtifactPayloadIfExists(artifactId: string): Promise<void> {
  const artifactDirectoryPath = getArtifactDirectoryPath(artifactId)

  await Promise.all([
    rm(path.join(artifactDirectoryPath, ORIGINAL_VIDEO_FILE), { force: true }),
    rm(path.join(artifactDirectoryPath, NORMALIZED_VIDEO_FILE), { force: true }),
    rm(path.join(artifactDirectoryPath, AUDIO_FILE), { force: true }),
    rm(path.join(artifactDirectoryPath, FRAMES_DIR), { recursive: true, force: true }),
  ])
}

function buildDeletedArtifactMetadata(metadata: PersistedArtifactMetadata): PersistedArtifactMetadata {
  return {
    artifactId: metadata.artifactId,
    cleanupStatus: 'deleted',
    originalVideoBytes: metadata.originalVideoBytes,
    normalizedVideoBytes: metadata.normalizedVideoBytes,
    audioBytes: metadata.audioBytes,
    frameCount: metadata.frameCount,
    videoDurationSeconds: metadata.videoDurationSeconds,
    videoWidth: metadata.videoWidth,
    videoHeight: metadata.videoHeight,
  }
}

export async function cleanupDouyinArtifacts(artifactId: string, token: string): Promise<DouyinArtifactSummary> {
  assertValidCleanupToken(artifactId, token)

  const metadata = await readArtifactMetadata(artifactId)

  if (metadata.cleanupStatus === 'deleted') {
    return buildArtifactSummary(metadata)
  }

  await removeArtifactPayloadIfExists(artifactId)

  const nextMetadata = buildDeletedArtifactMetadata(metadata)

  await writeArtifactMetadata(getArtifactDirectoryPath(artifactId), nextMetadata)

  return buildArtifactSummary(nextMetadata)
}

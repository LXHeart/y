import type { Request, Response, NextFunction } from 'express'
import { parseDouyinRequest } from '../schemas/douyin.js'
import { parseDouyinUrl } from '../services/douyin-parse.service.js'

export async function parseDouyinHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { url } = parseDouyinRequest.parse(req.body)
    const data = await parseDouyinUrl(url)

    res.json({
      success: true,
      data,
    })
  } catch (error: unknown) {
    next(error)
  }
}

import { parseDouyinRequest } from '../schemas/douyin.js';
import { parseDouyinUrl } from '../services/douyin-parse.service.js';
export async function parseDouyinHandler(req, res, next) {
    try {
        const { url } = parseDouyinRequest.parse(req.body);
        const data = await parseDouyinUrl(url);
        res.json({
            success: true,
            data,
        });
    }
    catch (error) {
        next(error);
    }
}
//# sourceMappingURL=douyin.controller.js.map
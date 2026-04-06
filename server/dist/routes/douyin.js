import { Router } from 'express';
import { parseDouyinHandler } from '../controllers/douyin.controller.js';
const router = Router();
router.post('/parse', parseDouyinHandler);
export default router;
//# sourceMappingURL=douyin.js.map
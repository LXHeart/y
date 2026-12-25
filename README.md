# y

一个在本地运行、单人使用的短视频营销创作工具。

粘贴抖音分享链接，它会解析并下载这条参考视频；再结合你写的创作需求，交给大模型通过多轮对话产出视频剧本和 Seedance 视频提示词。

> **项目状态**：这是第一版原型（2026 年 3–4 月开发），已停止迭代，仓库仅作归档。后续版本见 [y-1](https://github.com/LXHeart/y-1)。

## 功能

- **抖音链接解析**：粘贴抖音 App 里复制的整段分享文本或链接，解析出标题、作者、视频 ID、文案和口播文本，并尝试识别人物与场景。拿不到完整内容时会标记为“部分解析”，靠推测得出的字段会带上“推测”标签。
- **参考视频拆解**：下载参考视频后，用 ffmpeg 提取音频并抽帧，连同视频时长、分辨率一起交给模型分析。
- **扫码登录**：设计上可在页面里用抖音网页版扫码登录，登录态只保存在后端，用来提高拿到真实正文的概率。当前代码下这个流程走不通，见[已知限制](#已知限制)。
- **AI 剧本与提示词**：内置 Creative Director（创意总监工作方法）和 Seedance 2.0（视频提示词）两套提示词。以解析结果和创作需求（品牌、风格、核心信息、目标人群）为起点，可附参考图片，通过多轮对话生成并修改剧本，最后产出 Seedance 提示词。
- **自定义模型接口**：模型接口的地址、API Key 和模型名在设置页填写，配置只保存在浏览器本地。

## 页面

| 路径 | 说明 |
| --- | --- |
| `/` | 首页，三步流程：抖音解析 → 剧本 → 提示词 |
| `/script` | 剧本页，跳过抖音解析，直接从创作需求开始 |
| `/settings` | 设置页，配置模型接口 |

## 技术栈

- 前端：Vue 3 + TypeScript + Vite + vue-router，没有使用 UI 框架
- 后端：Express 5 + TypeScript，Playwright（Chromium）抓取抖音页面，zod 做参数校验，pino 记日志
- 媒体处理：ffmpeg / ffprobe

## 本地运行

需要 Node.js、ffmpeg 和 ffprobe（例如 `brew install ffmpeg`），以及一个 OpenAI 兼容的模型接口。

```bash
npm install
npx playwright install chromium

cp .env.server.example .env        # 必填 MODEL_API_KEY
cp .env.local.example .env.local   # 设置 DOUYIN_PARSE_TARGET=http://localhost:3000

npm run dev
```

打开 http://localhost:5173，先到 `/settings` 填好模型接口，再回首页使用。

`npm run dev` 会同时启动前端（5173 端口）和后端（3000 端口），前端的开发服务器把 `/api/douyin/*` 请求转发给后端。

模型接口有两处配置，各管一件事：

- **后端**（`.env` 里的 `MODEL_API_KEY`、`MODEL_BASE_URL`、`MODEL_NAME`）：用于解析时的视频分析，模型需要支持图片和音频输入。`MODEL_API_KEY` 为必填。
- **前端**（`/settings` 页面）：用于剧本对话和 Seedance 提示词生成，附参考图片时模型需要支持图片输入。

### 生产模式

```bash
NODE_ENV=production npm run build
NODE_ENV=production npm start
```

Express 会在 `PORT`（默认 3000）端口同时提供接口和 `dist/` 里的前端页面。

注意：生产模式下 `/api-proxy` 没有实现（直接返回 501），AI 对话不可用。要在生产环境使用，需要自己加一层反向代理，或在后端补上对应实现。

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/douyin/extract-video` | 下载抖音视频，返回视频信息 |
| POST | `/api/douyin/parse` | 解析链接，返回结构化结果 |
| GET | `/api/douyin/proxy/:token` | 视频流代理，供页面预览 |
| GET | `/api/douyin/session` | 查询登录会话状态 |
| POST | `/api/douyin/session/start` | 发起扫码登录 |
| POST | `/api/douyin/session/poll` | 轮询登录结果 |
| POST | `/api/douyin/session/logout` | 退出登录 |
| GET | `/api/douyin/artifacts/:artifactId/video` | 读取已下载的视频 |
| POST | `/api/douyin/artifacts/:artifactId/cleanup` | 清理该视频的本地文件 |
| GET | `/health` | 健康检查 |

解析结果里的 `parseStatus` 有三种取值：

- `complete`：解析相对完整
- `challenge_partial`：抖音返回了验证页，只拿到部分信息
- `fallback_partial`：走了兜底解析，基础信息可用但结构化不完整

字段定义见 `src/types/douyin.ts`。

## 已知限制

- **扫码登录目前走不通**：前端用 GET 请求 `/api/douyin/session/poll`，后端只注册了 POST，轮询会失败。修好之前只能匿名解析，或通过 `.env` 的 `DOUYIN_COOKIE` 提供登录态。
- 抖音的验证页会导致拿不到真实正文，即使有登录态也可能命中。
- Cookie 和登录态会过期，过期后退回到部分解析或匿名抓取。
- 部分解析时，人物、场景、文案卖点等字段可能只是推测。
- 这是本地单用户工具，没有账户体系，接口也没有鉴权，不要直接暴露到公网。
- 解析时下载的视频、音频和抽帧保存在 `server/.data/`，会占用磁盘，可通过 cleanup 接口或手动删除来清理。
- 项目没有配置测试。

## 许可证

[MIT](LICENSE)

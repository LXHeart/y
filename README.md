# y
营销

## 开发

### 前端

```bash
npm run dev:client
```

### 后端

1. 复制 `.env.server.example` 为 `.env`
2. 填入 `MODEL_API_KEY`
3. 如需提高真实正文命中率，可额外配置：
   - `DOUYIN_SESSION_MODE=cookie_preferred`
   - `DOUYIN_COOKIE=...`
4. 启动：

```bash
npm run dev:server
```

### 联合开发

前端会通过 `DOUYIN_PARSE_TARGET` 代理到后端根地址（例如 `http://localhost:3000`）：

```bash
npm run dev
```

## 生产

```bash
npm run build
npm start
```

生产模式下 Express 会同时提供：
- `/api/douyin/parse`
- `dist/` 静态前端资源

## 抖音解析能力与限制

### 当前稳定可用

当前版本已经打通以下链路：
- 前端页面提交抖音链接
- 后端解析短链 / 分享页
- 返回结构化 JSON 给前端展示
- 在结果不完整时显示“部分解析成功”提示
- 在被标记为推测的区块上显示“推测”标签

当前较稳定的标识字段包括：
- `sourceUrl`
- `videoId`（部分链接可提取）
- `author`
- `title`
- `parseStatus`

以下内容字段可能可用，但在 partial 场景下可能来自验证页文本、兜底结果或推测：
- `summary`
- `rawTranscript`
- `inferredFields`

### parseStatus 说明

- `complete`：解析相对完整
- `challenge_partial`：抖音返回验证页，只拿到部分信息；如果已配置 cookie，表示服务端已尝试登录态抓取但仍未拿到真实正文
- `fallback_partial`：走了兜底解析，基础信息可用但结构化不完整

### inferredFields 说明

`inferredFields` 用于标记哪些区块来自推测结果，前端会只在对应区块显示“推测”标签：
- `people`
- `scenes`
- `copy`

当前字段定义以 `src/types/douyin.ts` 为准。

### 当前最可靠的数据

在命中抖音验证页时，最可靠的是：
- 标题
- 作者
- 分享页原始文案片段
- 视频 ID（如果能提取到）

### 当前不稳定的数据

在 `challenge_partial` 场景下，以下字段可能波动或仅为推测：
- 人物识别
- 场景识别
- 文案卖点 / 语气
- 更细的人设与镜头语言

### 扫码登录会话（推荐）

当前版本支持在前端发起抖音网页扫码登录，但登录态只保存在后端：
- `GET /api/douyin/session`
- `POST /api/douyin/session/start`
- `GET /api/douyin/session/poll`
- `POST /api/douyin/session/logout`

注意：当前 v1 面向本地单用户工具场景，尚未引入账户体系；如果要部署给多人共用，必须先给这些接口补上鉴权和会话隔离。

推荐配置：
- `DOUYIN_STORAGE_STATE_PATH=server/.data/douyin-storage-state.json`
- `DOUYIN_LOGIN_URL=https://www.douyin.com/`
- `DOUYIN_LOGIN_TIMEOUT_MS=180000`
- `DOUYIN_DOWNLOAD_TIMEOUT_MS=90000`（真实视频 CDN 下载较慢时建议放宽）
- `DOUYIN_MEDIA_PROCESS_TIMEOUT_MS=30000`（ffmpeg/ffprobe 处理超时）

说明：
- 前端只展示二维码和状态，不保存 Douyin cookie 或 storageState
- 登录成功后，后端会把 Playwright `storageState` 持久化到本地私有文件
- 解析 `POST /api/douyin/parse` 时会优先复用该登录态
- 若解析中仍命中挑战页，会将当前登录态标记为失效并清理本地 storageState 文件，随后需要重新扫码登录
- `server/.data/` 属于敏感本地数据，不能提交到仓库

### Cookie 登录态抓取（兼容兜底）

如果你暂时不走扫码登录，也可以继续在后端 `.env` 中配置：
- `DOUYIN_SESSION_MODE=cookie_preferred`
- `DOUYIN_COOKIE=...`

说明：
- cookie 只放服务端，前端和请求体都不传
- `cookie_preferred` 会在扫码登录态失效或缺失时，继续尝试 cookie 登录态，再回落匿名链路
- `cookie_required` 会要求必须配置有效 cookie，否则后端直接报错
- cookie 属于敏感凭据，不能提交到仓库

### 已知限制

- 同一条抖音短链在不同时间可能返回不同内容
- 抖音验证页会导致无法稳定获取真实视频正文，即使启用登录态抓取也可能继续命中验证
- Douyin cookie 可能过期，过期后结果会回退到 partial 或匿名抓取效果
- 当前 fallback 规则更偏“辅助创作”，不适合当作高精度事实抽取器
- 还不能保证所有 Douyin 链接都完整解析

### 推荐使用方式

当前版本最适合做：
- 抖音内容预拆解
- 快速提取标题、作者、初步人物线索
- 作为后续“剧本整理”和“提示词生成”的输入

不建议把当前版本当作：
- 100% 稳定的视频内容抓取器
- 100% 准确的人物 / 场景识别器

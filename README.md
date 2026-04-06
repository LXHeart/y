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
3. 启动：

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
- `challenge_partial`：抖音返回验证页，只拿到部分信息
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

### 已知限制

- 同一条抖音短链在不同时间可能返回不同内容
- 抖音验证页会导致无法稳定获取真实视频正文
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

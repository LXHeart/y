# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev      # start dev server (http://localhost:5173)
npm run build    # type-check + production build (dist/)
npm run preview  # serve production build locally
```

No test runner is configured.

## Architecture

Vue 3 + TypeScript + Vite single-page app. No UI framework — all styling is custom CSS with a dark glassmorphism theme defined in `src/style.css`.

### Data flow

1. `useApiConfig` (`src/composables/useApiConfig.ts`) — reads/writes `ApiConfig` (`baseUrl`, `apiKey`, `model`) to `localStorage`. Singleton-style: one shared `ref` per app session.
2. `useGenerate` (`src/composables/useGenerate.ts`) — takes `ApiConfig` + `GenerateOptions` (description, duration, ratio, scene, images), builds a multimodal OpenAI-compatible request with a hardcoded system prompt, and streams the response via `ReadableStream`.
3. `App.vue` wires the composables to four components: `ApiConfig`, `ImageUpload`, `PromptInput`, `ResultPanel`.

### Dev proxy

`vite.config.ts` contains a custom `dynamicProxyPlugin` (Node `http`/`https` middleware). All fetch calls in `useGenerate` go to `/api-proxy/v1/chat/completions` and include an `X-Target-URL` header set to `config.baseUrl`. The plugin reads that header at request time and forwards the request to the correct upstream — this allows the user to change the API base URL in the UI without restarting the dev server.

**This proxy only runs in dev (`vite`).** For production builds (`dist/`), you need a real reverse proxy (nginx, etc.) or deploy the app behind one.

### Image handling

Images are converted to base64 data URLs in `ImageUpload.vue` and stored in the `images` array as `ImageItem` objects. They are sent as `image_url` content parts in the user message.

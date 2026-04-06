import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import type { Plugin } from 'vite'
import https from 'https'
import http from 'http'
import { URL } from 'url'

function proxyRequest(req: http.IncomingMessage, res: http.ServerResponse, targetUrl: URL): void {
  const isHttps = targetUrl.protocol === 'https:'
  const transport = isHttps ? https : http

  const proxyReq = transport.request(
    {
      hostname: targetUrl.hostname,
      port: targetUrl.port || (isHttps ? 443 : 80),
      path: targetUrl.pathname + targetUrl.search,
      method: req.method,
      headers: {
        ...req.headers,
        host: targetUrl.host,
        'accept-encoding': 'identity',
      },
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode ?? 200, proxyRes.headers)
      proxyRes.pipe(res)
    }
  )

  proxyReq.on('error', (err) => {
    res.writeHead(502)
    res.end(`Proxy error: ${err.message}`)
  })

  req.pipe(proxyReq)
}

function dynamicProxyPlugin(douyinParseTarget: string): Plugin {
  return {
    name: 'dynamic-proxy',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.startsWith('/api-proxy')) {
          const targetBase = req.headers['x-target-url'] as string
          if (!targetBase) {
            res.writeHead(400)
            res.end('Missing X-Target-URL header')
            return
          }

          const targetUrl = new URL(req.url.replace('/api-proxy', '') || '/', targetBase)
          proxyRequest(req, res, targetUrl)
          return
        }

        if (req.url === '/api/douyin/parse') {
          if (!douyinParseTarget) {
            res.writeHead(503)
            res.end('Missing DOUYIN_PARSE_TARGET environment variable')
            return
          }

          const targetUrl = new URL('/api/douyin/parse', douyinParseTarget)
          proxyRequest(req, res, targetUrl)
          return
        }

        next()
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [vue(), dynamicProxyPlugin(env.DOUYIN_PARSE_TARGET || '')],
  }
})

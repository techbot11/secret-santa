import { defineConfig, type Plugin, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { siteUrlFromEnv } from './src/lib/seo'

// Canonical origin for index.html (%VITE_SITE_URL%), the client and the prerender step.
process.env.VITE_SITE_URL = siteUrlFromEnv(process.env)

/**
 * Local development: serve /api/* from the same handler the Netlify Function uses,
 * inside the Vite process, so `pnpm dev` is the whole app (SPA + API + embedded Postgres).
 */
function devApi(): Plugin {
  return {
    name: 'secret-santa-dev-api',
    apply: 'serve',
    configureServer(server: ViteDevServer) {
      process.env.APP_ENV ??= 'development'
      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) => {
        if (!req.url?.startsWith('/api/')) return next()
        try {
          const mod = await server.ssrLoadModule('/server/app.ts')
          const chunks: Buffer[] = []
          for await (const chunk of req) chunks.push(chunk as Buffer)
          const headers = new Headers()
          for (const [key, value] of Object.entries(req.headers)) {
            if (Array.isArray(value)) value.forEach((v) => headers.append(key, v))
            else if (typeof value === 'string') headers.set(key, value)
          }
          const method = req.method ?? 'GET'
          const request = new Request(`http://${req.headers.host}${req.url}`, {
            method,
            headers,
            body: method === 'GET' || method === 'HEAD' ? undefined : Buffer.concat(chunks),
          })
          const response: Response = await mod.handle(request)
          res.statusCode = response.status
          response.headers.forEach((value, key) => {
            if (key !== 'set-cookie') res.setHeader(key, value)
          })
          const cookies = response.headers.getSetCookie()
          if (cookies.length) res.setHeader('set-cookie', cookies)
          res.end(Buffer.from(await response.arrayBuffer()))
        } catch (err) {
          if (err instanceof Error) server.ssrFixStacktrace(err)
          next(err)
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), devApi()],
  ssr: { external: ['@electric-sql/pglite', 'postgres'] },
})

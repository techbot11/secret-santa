import { getSessionUser, type User } from './auth'
import { Status, type Ctx, type Route } from './context'
import { getDb, isUniqueViolation } from './db'
import { HttpError, json } from './http'
import { accountRoutes } from './routes/account'
import { eventRoutes } from './routes/events'
import { santaRoutes } from './routes/santa'

const routes: Route[] = [...accountRoutes, ...eventRoutes, ...santaRoutes]

function match(pattern: string[], path: string[]): Record<string, string> | null {
  if (pattern.length !== path.length) return null
  const params: Record<string, string> = {}
  for (let i = 0; i < pattern.length; i++) {
    if (pattern[i].startsWith(':')) {
      try {
        params[pattern[i].slice(1)] = decodeURIComponent(path[i])
      } catch {
        return null
      }
    } else if (pattern[i] !== path[i]) return null
  }
  return params
}

/** Rejects cross-site state-changing requests (defence in depth on top of SameSite cookies). */
function assertSameOrigin(req: Request, url: URL): void {
  if (req.headers.get('sec-fetch-site') === 'cross-site') throw new HttpError(403, 'Cross-site request blocked.')
  const origin = req.headers.get('origin')
  if (!origin) return
  let host = ''
  try {
    host = new URL(origin).host
  } catch {
    /* treated as mismatch */
  }
  if (host !== url.host) throw new HttpError(403, 'Cross-site request blocked.')
}

/** Web-standard request handler shared by the Netlify Function and the Vite dev server. */
export async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const method = req.method.toUpperCase()
  const cookies: string[] = []
  const respond = (data: unknown, status: number) => {
    const res = json(data, status)
    for (const c of cookies) res.headers.append('set-cookie', c)
    return res
  }

  try {
    if (method !== 'GET' && method !== 'HEAD') assertSameOrigin(req, url)

    const segments = url.pathname.split('/').filter(Boolean)
    let found: { route: Route; params: Record<string, string> } | null = null
    let wrongMethod = false
    for (const r of routes) {
      const params = match(r.segments, segments)
      if (!params) continue
      if (r.method !== method) {
        wrongMethod = true
        continue
      }
      found = { route: r, params }
      break
    }
    if (!found) throw new HttpError(wrongMethod ? 405 : 404, wrongMethod ? 'Method not allowed' : 'Not found')

    const db = await getDb()
    let userPromise: Promise<User | null> | undefined
    const ctx: Ctx = {
      req,
      url,
      params: found.params,
      db,
      cookies,
      async body<T>() {
        if (!(req.headers.get('content-type') ?? '').includes('application/json')) throw new HttpError(415, 'Expected a JSON body.')
        try {
          return (await req.json()) as T
        } catch {
          throw new HttpError(400, 'Invalid JSON body.')
        }
      },
      user: () => (userPromise ??= getSessionUser(db, req)),
      async requireUser() {
        const user = await ctx.user()
        if (!user) throw new HttpError(401, 'Please sign in to continue.', { code: 'UNAUTHENTICATED' })
        return user
      },
      setUser(user) {
        userPromise = Promise.resolve(user)
      },
    }

    const result = await found.route.handler(ctx)
    return result instanceof Status ? respond(result.data, result.status) : respond(result ?? { ok: true }, 200)
  } catch (err) {
    if (err instanceof HttpError) return respond({ error: err.message, ...err.extra }, err.status)
    if (isUniqueViolation(err)) return respond({ error: 'That already exists.' }, 409)
    // Never log request bodies or assignment data.
    console.error(`[api] ${method} ${url.pathname} failed:`, err instanceof Error ? err.message : 'unknown error')
    return respond({ error: 'Something went wrong on our side. Please try again.' }, 500)
  }
}

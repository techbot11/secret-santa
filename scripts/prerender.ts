// Post-build step (run with Node's built-in TypeScript support): puts the signed-out landing page
// and its structured data into dist/index.html, and writes robots.txt and sitemap.xml. Fails the
// build if the output is missing anything search engines rely on.
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { createServer } from 'vite'

const root = resolve(import.meta.dirname, '..')
const dist = resolve(root, 'dist')

const vite = await createServer({
  root,
  configFile: false,
  plugins: [react()],
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
})

try {
  const { render, FAQ } = await vite.ssrLoadModule('/src/prerender.tsx')
  const seo = await vite.ssrLoadModule('/src/lib/seo.ts')
  const siteUrl: string = seo.siteUrlFromEnv(process.env)

  const indexPath = resolve(dist, 'index.html')
  const template = readFileSync(indexPath, 'utf8')
  if (!template.includes('<div id="root"></div>')) throw new Error('dist/index.html has no empty #root to fill')

  // Every non-public address (invites, events, unknown) gets the empty shell via the netlify.toml
  // fallback, so no page flashes the homepage before the app loads.
  writeFileSync(resolve(dist, 'app.html'), seo.appShellHtml(template))

  const homeMarkup: string = render('/')
  const createMarkup: string = render('/new')
  const home = seo.renderPageHtml(template, { siteUrl, path: '/', markup: homeMarkup, jsonLd: seo.buildJsonLd(siteUrl, FAQ) })
  const create = seo.renderPageHtml(template, { siteUrl, path: '/new', markup: createMarkup, jsonLd: null })
  writeFileSync(indexPath, home)
  writeFileSync(resolve(dist, 'new.html'), create)

  const today = new Date().toISOString().slice(0, 10)
  writeFileSync(resolve(dist, 'robots.txt'), seo.buildRobots(siteUrl))
  writeFileSync(resolve(dist, 'sitemap.xml'), seo.buildSitemap(siteUrl, seo.PUBLIC_PATHS, today))

  const problems = [
    !homeMarkup.includes('Make Christmas a little more magical') && 'landing heading missing from index.html',
    !createMarkup.includes('Create your Secret Santa</h1>') && 'create form heading missing from new.html',
    !home.includes('application/ld+json') && 'structured data missing from index.html',
    !home.includes(`<link rel="canonical" href="${siteUrl}/"`) && `index.html canonical does not use ${siteUrl}`,
    !create.includes(`<link rel="canonical" href="${siteUrl}/new"`) && 'new.html canonical is not /new',
    createMarkup.includes('Make Christmas a little more magical') && 'new.html contains the landing page',
    [home, create].some((h) => h.includes('%VITE_')) && 'unreplaced %VITE_ placeholder',
  ].filter(Boolean)
  if (problems.length) throw new Error(problems.join('; '))
  console.log(`prerender: index.html, new.html, app.html, robots.txt and sitemap.xml written for ${siteUrl}`)
} catch (err) {
  console.error(`prerender failed: ${(err as Error).message}`)
  process.exitCode = 1
} finally {
  await vite.close()
}

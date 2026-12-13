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
  let html = readFileSync(indexPath, 'utf8')
  const markup: string = render()
  const jsonLd = JSON.stringify(seo.buildJsonLd(siteUrl, FAQ)).replace(/</g, '\\u003c')

  if (!html.includes('<div id="root"></div>')) throw new Error('dist/index.html has no empty #root to fill')
  html = html.replace('<div id="root"></div>', `<div id="root">${markup}</div>`)
  html = html.replace('</head>', `  <script type="application/ld+json">${jsonLd}</script>\n  </head>`)
  writeFileSync(indexPath, html)

  const today = new Date().toISOString().slice(0, 10)
  writeFileSync(resolve(dist, 'robots.txt'), seo.buildRobots(siteUrl))
  writeFileSync(resolve(dist, 'sitemap.xml'), seo.buildSitemap(siteUrl, seo.PUBLIC_PATHS, today))

  const problems = [
    !markup.includes('Make Christmas a little more magical') && 'landing heading missing from prerendered HTML',
    !html.includes('application/ld+json') && 'structured data missing',
    html.includes('%VITE_') && 'unreplaced %VITE_ placeholder in index.html',
    !html.includes(`<link rel="canonical" href="${siteUrl}/"`) && `canonical link does not use ${siteUrl}`,
  ].filter(Boolean)
  if (problems.length) throw new Error(problems.join('; '))
  console.log(`prerender: landing page, JSON-LD, robots.txt and sitemap.xml written for ${siteUrl}`)
} catch (err) {
  console.error(`prerender failed: ${(err as Error).message}`)
  process.exitCode = 1
} finally {
  await vite.close()
}

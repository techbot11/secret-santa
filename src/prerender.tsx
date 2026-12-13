// Build-time only: renders the public pages, signed out, to HTML so crawlers and link previews see
// real content. Loaded by scripts/prerender.ts through Vite's SSR loader.
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { App } from './App'
import { ToastProvider } from './components/ui'
import { AuthProvider } from './lib/auth'
import { FAQ } from './pages/Landing'

export { FAQ }

export function render(path: string): string {
  return renderToString(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </AuthProvider>
    </MemoryRouter>,
  )
}

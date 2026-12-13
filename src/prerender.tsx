// Build-time only: renders the signed-out landing page to HTML so crawlers and link previews
// see real content. Loaded by scripts/prerender.ts through Vite's SSR loader.
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { ToastProvider } from './components/ui'
import { AuthProvider } from './lib/auth'
import { FAQ, Landing } from './pages/Landing'

export { FAQ }

export function render(): string {
  return renderToString(
    <MemoryRouter initialEntries={['/']}>
      <AuthProvider>
        <ToastProvider>
          <Landing />
        </ToastProvider>
      </AuthProvider>
    </MemoryRouter>,
  )
}

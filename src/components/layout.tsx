import type { ReactNode } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router'
import { useAuth } from '../lib/auth'
import { Wordmark } from './festive'
import { Avatar, ButtonLink, PageLoader } from './ui'

export function SiteHeader() {
  const { me } = useAuth()
  const user = me?.user
  const nav = ({ isActive }: { isActive: boolean }) =>
    `whitespace-nowrap rounded-full px-2.5 py-2 text-[15px] font-medium transition-colors ${isActive ? 'text-pine-800' : 'text-sage hover:text-ink'}`
  return (
    <header className="mx-auto flex h-[72px] max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
      <Link to={user ? '/events' : '/'} className="rounded-lg" aria-label="Secret Santa home">
        <Wordmark />
      </Link>
      <nav className="flex items-center gap-1">
        {user ? (
          <>
            <NavLink to="/events" end className={nav}>
              Your events
            </NavLink>
            <Link to="/me" className="ml-1 rounded-full" aria-label="Profile and settings">
              <Avatar name={user.name} size={36} />
            </Link>
          </>
        ) : (
          me && (
            <NavLink to="/signin" className={nav}>
              Sign in
            </NavLink>
          )
        )}
      </nav>
    </header>
  )
}

export function AppPage({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <main className={`mx-auto px-5 pb-24 pt-4 sm:px-8 ${wide ? 'max-w-3xl' : 'max-w-xl'}`}>{children}</main>
    </div>
  )
}

export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="-ml-1 inline-flex items-center gap-1.5 rounded-full px-1 py-1 text-[15px] font-medium text-sage hover:text-ink">
      <svg viewBox="0 0 16 16" className="size-4" fill="none" aria-hidden="true">
        <path d="M10 3.5 5.5 8l4.5 4.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {children}
    </Link>
  )
}

/** Routes that need a session. Sends people to sign in and back again afterwards. */
export function RequireAuth() {
  const { me, loading } = useAuth()
  const location = useLocation()
  if (loading || !me)
    return (
      <AppPage>
        <PageLoader />
      </AppPage>
    )
  if (!me.user) return <Navigate to={`/signin?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  return <Outlet />
}

export function NotFound() {
  return (
    <AppPage>
      <div className="py-20 text-center">
        <h1 className="text-4xl text-pine-800">This page wandered off</h1>
        <p className="mx-auto mt-3 max-w-sm text-sage">The link may be mistyped or out of date. If someone sent you an invitation, ask them to share it again.</p>
        <div className="mt-8 flex justify-center gap-3">
          <ButtonLink to="/">Go home</ButtonLink>
        </div>
      </div>
    </AppPage>
  )
}

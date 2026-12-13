import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { AppPage } from '../components/layout'
import { Button, ButtonLink, CopyButton, Field, Input, LinkBox, Notice, PageLoader, Section, useToast } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'

const safeNext = (n: string | null) => (n && n.startsWith('/') && !n.startsWith('//') ? n : '/events')

export function SignIn() {
  const { me } = useAuth()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const [email, setEmail] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState<{ emailEnabled: boolean; devLink?: string } | null>(null)
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setSending(true)
    try {
      setSent(await api<{ emailEnabled: boolean; devLink?: string }>('/auth/request-link', { body: { email, next } }))
    } catch (err) {
      setError(err instanceof ApiError ? (err.fields.email ?? err.message) : 'Something went wrong.')
    } finally {
      setSending(false)
    }
  }

  if (me?.user) {
    return (
      <AppPage>
        <div className="py-12">
          <h1 className="text-[2.25rem] text-pine-800">You’re signed in</h1>
          <p className="mt-2 text-sage">Signed in as {me.user.email}.</p>
          <ButtonLink to={next} className="mt-8">
            Continue
          </ButtonLink>
        </div>
      </AppPage>
    )
  }

  return (
    <AppPage>
      <div className="py-8 sm:py-12">
        {sent ? (
          <div className="space-y-5">
            <h1 className="text-[2.25rem] text-pine-800">{sent.emailEnabled ? 'Check your email' : 'Use your personal link'}</h1>
            {sent.emailEnabled ? (
              <p className="text-[17px] text-sage">
                If there’s an account for <strong className="font-semibold text-ink">{email}</strong>, a sign-in link is on its way. It works once and expires in 30 minutes.
              </p>
            ) : (
              <p className="text-[17px] text-sage">
                Email isn’t switched on for this site yet, so we can’t send you a link. Open the personal link you saved when you joined or created your event.
              </p>
            )}
            {sent.devLink && (
              <Notice tone="warning" title="Development mode" action={<a className="font-semibold text-pine-700 underline underline-offset-4" href={sent.devLink}>Open sign-in link</a>}>
                Emails aren’t sent locally. Use this link instead.
              </Notice>
            )}
            <Button variant="quiet" onClick={() => setSent(null)}>
              Use a different email
            </Button>
          </div>
        ) : (
          <>
            <h1 className="text-[2.25rem] text-pine-800">Sign in</h1>
            <p className="mt-2 text-[17px] text-sage">We’ll email you a link. No password needed.</p>
            <form onSubmit={submit} className="mt-8 space-y-5" noValidate>
              <Field label="Email" htmlFor="email" error={error}>
                <Input id="email" type="email" autoComplete="email" inputMode="email" required value={email} invalid={Boolean(error)} onChange={(e) => setEmail(e.target.value)} />
              </Field>
              <Button type="submit" loading={sending} className="w-full">
                Email me a sign-in link
              </Button>
            </form>
            <p className="mt-10 border-t border-frost pt-6 text-[15px] text-sage">
              Invited to an exchange? You don’t need to sign in first — just open your invitation link. Or{' '}
              <Link to="/new" className="font-semibold text-pine-700 underline underline-offset-4">
                create your own
              </Link>
              .
            </p>
          </>
        )}
      </div>
    </AppPage>
  )
}

export function Verify() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { refresh } = useAuth()
  const [error, setError] = useState('')
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    const token = params.get('token')
    // Remove the token from the address bar and history straight away.
    window.history.replaceState(null, '', '/auth/verify')
    if (!token) {
      setError('This sign-in link is incomplete. Request a new one below.')
      return
    }
    api('/auth/verify', { body: { token } })
      .then(async () => {
        await refresh()
        navigate(safeNext(params.get('next')), { replace: true })
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Something went wrong.'))
  }, [params, navigate, refresh])

  return (
    <AppPage>
      {error ? (
        <div className="py-12">
          <h1 className="text-[2.25rem] text-pine-800">That link didn’t work</h1>
          <p className="mt-2 text-[17px] text-sage">{error}</p>
          <ButtonLink to="/signin" className="mt-8">
            Get a new sign-in link
          </ButtonLink>
        </div>
      ) : (
        <PageLoader label="Signing you in" />
      )}
    </AppPage>
  )
}

export function Profile() {
  const { me, refresh, signOut } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const user = me!.user!
  const [name, setName] = useState(user.name)
  const [nameError, setNameError] = useState('')
  const [saving, setSaving] = useState(false)
  const [link, setLink] = useState<string | null>(null)
  const [linkLoading, setLinkLoading] = useState(false)

  async function saveName(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setNameError('')
    try {
      await api('/me', { method: 'PATCH', body: { name } })
      await refresh()
      toast('Name saved')
    } catch (err) {
      setNameError(err instanceof ApiError ? (err.fields.name ?? err.message) : 'Something went wrong.')
    } finally {
      setSaving(false)
    }
  }

  async function newLink() {
    setLinkLoading(true)
    try {
      const res = await api<{ personalLink: string }>('/me/personal-link', { body: {} })
      setLink(res.personalLink)
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Something went wrong.')
    } finally {
      setLinkLoading(false)
    }
  }

  return (
    <AppPage>
      <h1 className="pt-4 text-[2.25rem] text-pine-800">Profile and settings</h1>
      <div className="mt-8 space-y-10">
        <Section title="Your name" description="Used when you create events. Each event keeps the name you joined with.">
          <form onSubmit={saveName} className="flex flex-col gap-3 sm:flex-row sm:items-start" noValidate>
            <div className="flex-1">
              <label htmlFor="profile-name" className="sr-only">
                Your name
              </label>
              <Input id="profile-name" value={name} invalid={Boolean(nameError)} onChange={(e) => setName(e.target.value)} />
              {nameError && <p className="mt-1.5 text-sm text-holly">{nameError}</p>}
            </div>
            <Button type="submit" variant="secondary" loading={saving} disabled={name.trim() === user.name}>
              Save
            </Button>
          </form>
        </Section>

        <Section title="Email">
          <p className="text-[17px] font-medium">{user.email}</p>
          <p className="mt-1 text-[15px] text-sage">
            {user.verified ? 'Confirmed by signing in from your inbox.' : 'Not confirmed yet. Signing in with an emailed link confirms it.'}
          </p>
        </Section>

        <Section title="Your personal link" description="Opens your events on any device without a password. Getting a new link turns off the old one.">
          {link ? (
            <div className="space-y-3">
              <LinkBox url={link} />
              <div className="flex flex-wrap items-center gap-3">
                <CopyButton text={link} />
                <span className="text-sm text-sage">Keep it private — anyone with it can open your events.</span>
              </div>
            </div>
          ) : (
            <Button variant="secondary" loading={linkLoading} onClick={newLink}>
              Get a new personal link
            </Button>
          )}
        </Section>

        <Section title="Sign out" description="You can sign back in any time with an emailed link or your personal link.">
          <Button
            variant="secondary"
            onClick={async () => {
              navigate('/', { replace: true })
              await signOut()
            }}
          >
            Sign out
          </Button>
        </Section>
      </div>
    </AppPage>
  )
}

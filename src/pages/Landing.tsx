import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { GiftTag, Snowfall, Wordmark } from '../components/festive'
import { SiteHeader } from '../components/layout'
import { Button, ButtonLink, buttonClass, Input } from '../components/ui'
import { useAuth } from '../lib/auth'

const STEPS = [
  { title: 'Create your event', body: 'Pick the exchange date, set a budget and add any house rules.' },
  { title: 'Share the link', body: 'Send the invitation on WhatsApp. Friends join with just a name and email.' },
  { title: 'Draw names', body: 'When everyone’s in, start the draw. Couples can be kept apart.' },
  { title: 'Open your gift', body: 'Everyone privately unwraps who they’re buying for, along with that person’s wishlist.' },
]

const FEATURES: { title: string; body: string; icon: ReactNode }[] = [
  {
    title: 'Wishlists with links',
    body: 'Gift ideas, shop links, sizes and favourite colours — plus the things you’d rather not get.',
    icon: <path d="M5 8h14v11a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8Zm-1-3h16v3H4V5Zm8 0v15M12 5c-1-2-4-2.5-4.5-1S10 5 12 5Zm0 0c1-2 4-2.5 4.5-1S14 5 12 5Z" />,
  },
  {
    title: 'Keep couples apart',
    body: 'Add exclusions so partners or housemates never draw each other.',
    icon: <path d="M8.5 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3 19c.5-3 2.7-5 5.5-5s5 2 5.5 5m-2-4.6c.9-.3 1.6-.4 2.5-.4 2.8 0 5 2 5.5 5M12 3v18" />,
  },
  {
    title: 'Made for WhatsApp',
    body: 'Invitations open beautifully on any phone. There’s no app to install.',
    icon: <path d="M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm3 15h2" />,
  },
  {
    title: 'No passwords',
    body: 'Join with your name and email. Your personal link gets you back in on any device.',
    icon: <path d="M14.5 9.5a4 4 0 1 1-1.2-2.8M14.5 9.5H21m-3 0v3m-3-3v2M7 19h10M5 15h14" />,
  },
  {
    title: 'Gentle reminders',
    body: 'An email a week before and the day before the exchange, so nobody turns up empty-handed.',
    icon: <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Zm4 4a2 2 0 0 0 4 0" />,
  },
  {
    title: 'A countdown for everyone',
    body: 'The days until gift day, on every participant’s page.',
    icon: <path d="M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm0-12v4l2.5 2.5M9 2h6" />,
  },
]

export const FAQ = [
  {
    q: 'Is it free?',
    a: 'Yes. Create as many exchanges as you like for friends, family or the office.',
  },
  {
    q: 'Does everyone need an account?',
    a: 'There are no passwords. People join with a name and email, and we give each person a private link that gets them back in on any device.',
  },
  {
    q: 'Can the organizer see who got whom?',
    a: 'No. The organizer sees who has joined and how many people have opened their gift. Each match is encrypted and only the person giving the gift can see it.',
  },
  {
    q: 'Someone is late. Can they still join?',
    a: 'Until names are drawn, the organizer can move the joining deadline. Once the draw is done, the group is locked so nobody is left out of the matching.',
  },
  {
    q: 'What if we need to draw again?',
    a: 'Before the exchange date, the organizer can redo the draw by typing the event name to confirm. Everyone gets a new match and an email letting them know.',
  },
  {
    q: 'What if our rules make a draw impossible?',
    a: 'We check before anything is saved. If the exclusions leave no fair way to match everyone, we explain which ones to relax instead of drawing anyway.',
  },
]

export function Landing() {
  const { me } = useAuth()
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [codeError, setCodeError] = useState('')

  function openInvitation(e: FormEvent) {
    e.preventDefault()
    const value = code.trim()
    const fromLink = value.match(/join\/([A-Za-z0-9]+)/)
    const c = fromLink ? fromLink[1] : value
    if (!/^[A-Za-z0-9]{4,40}$/.test(c)) {
      setCodeError('Paste the invitation link you were sent, or the code at the end of it.')
      return
    }
    navigate(`/join/${c}`)
  }

  return (
    <div className="min-h-dvh overflow-x-clip">
      <SiteHeader />
      <main>
        <section className="relative">
          <Snowfall height={640} />
          <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-5 pb-20 pt-8 sm:px-8 lg:grid-cols-[1.15fr_1fr] lg:gap-10 lg:pb-32 lg:pt-16">
            <div>
              <h1 className="max-w-[12ch] text-[clamp(2.75rem,8vw,5rem)] leading-[1.02] text-pine-800">Make Christmas a little more magical.</h1>
              <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-sage sm:text-xl">
                Bring your favorite people together, draw your Secret Santa, create wishlists, and make gift-giving unforgettable.
              </p>
              <div className="mt-9 flex flex-col gap-3 sm:flex-row">
                <ButtonLink to="/new" size="lg">
                  Create your Secret Santa
                </ButtonLink>
                {me?.user ? (
                  <ButtonLink to="/events" variant="secondary" size="lg">
                    Go to your events
                  </ButtonLink>
                ) : (
                  <a href="#join" className={buttonClass('secondary', 'lg')}>
                    Join an event
                  </a>
                )}
              </div>
              <p className="mt-5 text-[15px] text-sage">Free, private, and no passwords to remember.</p>
            </div>
            <div className="relative mx-auto w-full max-w-[26rem] pr-6 pt-6 lg:max-w-[30rem] lg:pt-0">
              <GiftTag to="Someone you love" sway />
            </div>
          </div>
        </section>

        <section className="border-t border-frost bg-card/60">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-24">
            <h2 className="max-w-xl text-[clamp(1.9rem,4vw,2.6rem)] text-pine-800">From invitation to unwrapping in four steps</h2>
            <ol className="relative mt-12 grid gap-10 md:grid-cols-4 md:gap-8">
              <div aria-hidden="true" className="absolute left-[19px] top-2 h-[calc(100%-2rem)] border-l-2 border-dashed border-gilt/50 md:left-6 md:right-6 md:top-[19px] md:h-0 md:border-l-0 md:border-t-2" />
              {STEPS.map((s, i) => (
                <li key={s.title} className="relative flex gap-5 md:block">
                  <span className="relative z-10 flex size-10 shrink-0 items-center justify-center rounded-full border-2 border-gilt bg-paper font-display text-lg text-pine-800">
                    {i + 1}
                  </span>
                  <div className="md:mt-6">
                    <h3 className="text-xl text-pine-800">{s.title}</h3>
                    <p className="mt-2 text-[15px] leading-relaxed text-sage">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="bg-pine-800 text-card">
          <div className="mx-auto grid max-w-6xl gap-12 px-5 py-20 sm:px-8 lg:grid-cols-[1fr_1.3fr] lg:py-24">
            <div>
              <h2 className="text-[clamp(1.9rem,4vw,2.6rem)] text-card">The pairs stay secret. Even from the organizer.</h2>
              <p className="mt-5 max-w-md text-lg leading-relaxed text-pine-100/80">
                A Secret Santa only works if nobody can peek. So we built it so nobody can — including us.
              </p>
            </div>
            <dl className="grid gap-8 sm:grid-cols-3 lg:pt-2">
              {[
                ['Drawn on the server', 'The draw never happens in anyone’s browser, and every rule is checked before it’s saved.'],
                ['Sealed when stored', 'Each match is encrypted. Only the person giving the gift can open theirs.'],
                ['Nothing to peek at', 'Organizers see who joined and who opened their gift — never who got whom.'],
              ].map(([t, b]) => (
                <div key={t} className="border-t border-pine-100/20 pt-5">
                  <dt className="font-display text-xl text-gilt-100">{t}</dt>
                  <dd className="mt-2 text-[15px] leading-relaxed text-pine-100/75">{b}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-24">
          <h2 className="max-w-xl text-[clamp(1.9rem,4vw,2.6rem)] text-pine-800">Everything a gift exchange needs, nothing it doesn’t</h2>
          <ul className="mt-12 grid gap-x-12 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <li key={f.title} className="flex gap-4">
                <svg viewBox="0 0 24 24" className="mt-0.5 size-6 shrink-0 text-gilt-600" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {f.icon}
                </svg>
                <div>
                  <h3 className="font-sans text-[17px] font-semibold tracking-normal text-ink">{f.title}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-sage">{f.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section id="join" className="scroll-mt-6 border-y border-frost bg-gilt-100/50">
          <div className="mx-auto grid max-w-6xl items-center gap-8 px-5 py-16 sm:px-8 lg:grid-cols-2">
            <div>
              <h2 className="text-[clamp(1.75rem,3.5vw,2.25rem)] text-pine-800">Got an invitation?</h2>
              <p className="mt-3 max-w-md text-[17px] text-sage">Open the link your organizer sent you, or paste it here.</p>
            </div>
            <form onSubmit={openInvitation} className="flex flex-col gap-3 sm:flex-row sm:items-start" noValidate>
              <div className="flex-1">
                <label htmlFor="invite-code" className="sr-only">
                  Invitation link or code
                </label>
                <Input
                  id="invite-code"
                  placeholder="Paste your invitation link"
                  value={code}
                  invalid={Boolean(codeError)}
                  onChange={(e) => {
                    setCode(e.target.value)
                    setCodeError('')
                  }}
                />
                {codeError && (
                  <p id="invite-code-error" className="mt-1.5 text-sm text-holly" role="alert">
                    {codeError}
                  </p>
                )}
              </div>
              <Button type="submit">Open invitation</Button>
            </form>
          </div>
        </section>

        <section className="mx-auto max-w-3xl px-5 py-20 sm:px-8 lg:py-24">
          <h2 className="text-[clamp(1.9rem,4vw,2.6rem)] text-pine-800">Questions</h2>
          <div className="mt-8 divide-y divide-frost border-y border-frost">
            {FAQ.map((f) => (
              <details key={f.q} className="group py-5">
                <summary className="flex items-center justify-between gap-6 text-[17px] font-semibold text-ink">
                  {f.q}
                  <svg viewBox="0 0 16 16" className="size-4 shrink-0 text-sage transition-transform group-open:rotate-45" fill="none" aria-hidden="true">
                    <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                </summary>
                <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-sage">{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-frost">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div>
            <Wordmark />
            <p className="mt-3 text-sm text-sage">For friends, families and the people you’d buy a gift for anyway.</p>
          </div>
          <nav className="flex gap-6 text-[15px] font-medium text-sage">
            <Link to="/new" className="hover:text-ink">
              Create an event
            </Link>
            <Link to={me?.user ? '/events' : '/signin'} className="hover:text-ink">
              {me?.user ? 'Your events' : 'Sign in'}
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}

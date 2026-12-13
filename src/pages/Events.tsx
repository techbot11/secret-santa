import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { GiftBox } from '../components/festive'
import { AppPage, BackLink } from '../components/layout'
import {
  Avatar,
  Button,
  ButtonLink,
  CopyButton,
  Countdown,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  LinkBox,
  Notice,
  PageLoader,
  Section,
  ShareActions,
  Textarea,
  useToast,
} from '../components/ui'
import { api, ApiError, formatBudget, formatDate, inviteUrl, relativeDay, useApi, type EventDetail, type Me } from '../lib/api'
import { useAuth } from '../lib/auth'

export function MyEvents() {
  const { data, error, loading, reload } = useApi<Me>('/me')
  const events = data?.events ?? []
  return (
    <AppPage>
      <div className="flex items-end justify-between gap-4 pt-4">
        <h1 className="text-[2.25rem] text-pine-800">Your events</h1>
        {events.length > 0 && (
          <ButtonLink to="/new" size="sm">
            New event
          </ButtonLink>
        )}
      </div>
      <div className="mt-8">
        {loading && !data ? (
          <PageLoader />
        ) : error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : events.length === 0 ? (
          <EmptyState
            title="No exchanges yet"
            body="Create one for your family or friends, or open an invitation link someone sent you."
            action={<ButtonLink to="/new">Create your Secret Santa</ButtonLink>}
          />
        ) : (
          <ul className="divide-y divide-frost border-y border-frost">
            {events.map((e) => (
              <li key={e.id}>
                <Link to={`/e/${e.id}`} className="group flex items-center justify-between gap-4 py-5">
                  <div className="min-w-0">
                    <p className="line-clamp-2 font-display text-xl text-pine-800 group-hover:text-pine-600">{e.name}</p>
                    <p className="mt-1 text-[15px] text-sage">
                      {formatDate(e.exchangeDate, { weekday: true })}, {relativeDay(e.exchangeDate)}
                    </p>
                    <p className="mt-1 text-sm text-sage">
                      {e.participantCount} {e.participantCount === 1 ? 'person' : 'people'}
                      {e.isOrganizer ? ', organized by you' : ''}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-3 py-1 text-[13px] font-semibold ${e.status === 'drawn' ? 'bg-gilt-100 text-gilt-600' : 'bg-pine-50 text-pine-700'}`}
                  >
                    {e.status === 'drawn' ? 'Names drawn' : 'Open to join'}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </AppPage>
  )
}

function PersonalLinkNotice({ link, onDismiss }: { link: string; onDismiss: () => void }) {
  return (
    <Notice
      tone="warning"
      title="Save your personal link"
      action={
        <div className="space-y-3">
          <LinkBox url={link} />
          <div className="flex flex-wrap gap-2">
            <CopyButton text={link} size="sm" />
            <Button size="sm" variant="ghost" onClick={onDismiss}>
              I’ve saved it
            </Button>
          </div>
        </div>
      }
    >
      It gets you back to this event on any device, no password needed. Keep it private — anyone with it can open your Secret Santa.
    </Notice>
  )
}

function NextStep({ detail, onDrawn }: { detail: EventDetail; onDrawn: () => void }) {
  const { event, role, participants, draw, myAssignment } = detail
  const toast = useToast()
  const emailOn = Boolean(useAuth().me?.emailEnabled)
  const [confirming, setConfirming] = useState(false)
  const [drawing, setDrawing] = useState(false)
  const [drawError, setDrawError] = useState('')
  const url = inviteUrl(event.inviteCode!)
  const message = `You’re invited to “${event.name}”, a Secret Santa gift exchange! Join here:`

  async function startDraw() {
    setDrawing(true)
    setDrawError('')
    try {
      await api(`/events/${event.id}/draw`, { body: {} })
      setConfirming(false)
      toast('Names drawn. Everyone can open their gift now.')
      onDrawn()
    } catch (err) {
      setConfirming(false)
      setDrawError(err instanceof ApiError ? err.message : 'Something went wrong.')
    } finally {
      setDrawing(false)
    }
  }

  if (event.status === 'open') {
    if (role.isOrganizer) {
      const enough = participants.length >= 3
      return (
        <div className="space-y-6">
          <div>
            <h2 className="text-[1.5rem] text-pine-800">Invite your people</h2>
            <p className="mt-1 text-[15px] text-sage">
              {event.joinOpen ? `Anyone with this link can join until ${formatDate(event.joinDeadline)}.` : 'The joining deadline has passed. Edit the event to reopen it.'}
            </p>
            <div className="mt-4">
              <ShareActions url={url} message={message} />
            </div>
          </div>
          <div className="rounded-3xl bg-pine-800 p-6 text-card">
            <h2 className="text-[1.5rem] text-card">Ready to draw names?</h2>
            <p className="mt-1.5 text-[15px] text-pine-100/80">
              {enough
                ? `${participants.length} people are in. Once you draw, the group is locked${emailOn ? ' and everyone is emailed' : ''}.`
                : `You need at least 3 people to draw names. ${participants.length === 1 ? '1 person has' : `${participants.length} people have`} joined so far.`}
            </p>
            <Button
              className={`mt-5 ${enough ? '!bg-card !text-pine-800 hover:!bg-gilt-100' : '!bg-card/15 !text-card/70 !opacity-100 ring-1 ring-inset ring-card/25'}`}
              onClick={() => setConfirming(true)}
              disabled={!enough}
            >
              Draw names
            </Button>
            {drawError && (
              <div className="mt-4 rounded-2xl bg-card/95 px-4 py-3 text-[15px] text-holly-600" role="alert">
                {drawError}{' '}
                <Link to={`/e/${event.id}/participants`} className="font-semibold underline underline-offset-4">
                  Review exclusions
                </Link>
              </div>
            )}
          </div>
          <Dialog open={confirming} onClose={() => setConfirming(false)} title="Draw names now?">
            <p className="text-[15px] leading-relaxed text-sage">
              Everyone gets one person to buy for. Nobody else can join after this, and you won’t see who got whom — each person only sees their own match.
            </p>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="ghost" onClick={() => setConfirming(false)}>
                Not yet
              </Button>
              <Button onClick={startDraw} loading={drawing}>
                Draw names
              </Button>
            </div>
          </Dialog>
        </div>
      )
    }
    return (
      <div className="space-y-5">
        <div className="rounded-3xl border border-frost bg-card p-6">
          <h2 className="text-[1.5rem] text-pine-800">Waiting for the draw</h2>
          <p className="mt-1.5 text-[15px] text-sage">
            {event.organizerName} will draw names once everyone has joined. We’ll email you the moment your Secret Santa is ready. Meanwhile, give your Santa some ideas.
          </p>
          <ButtonLink to={`/e/${event.id}/wishlist`} className="mt-5">
            Add to your wishlist
          </ButtonLink>
        </div>
        {event.joinOpen && (
          <details className="group">
            <summary className="text-[15px] font-semibold text-pine-700 underline-offset-4 hover:underline">Invite someone else</summary>
            <div className="mt-4">
              <ShareActions url={url} message={message} />
            </div>
          </details>
        )}
      </div>
    )
  }

  // Drawn
  if (role.isParticipant && myAssignment && !myAssignment.opened) {
    return (
      <Link to={`/e/${event.id}/reveal`} className="group flex items-center gap-5 rounded-3xl bg-pine-800 p-6 text-card">
        <div className="w-24 shrink-0 rounded-2xl bg-card px-2.5 pb-2 pt-4 transition-transform group-hover:-rotate-3">
          <GiftBox state="closed" />
        </div>
        <div>
          <h2 className="text-[1.5rem] text-card">Your Secret Santa is ready</h2>
          <p className="mt-1 text-[15px] text-pine-100/80">Find a private spot, then open your gift.</p>
          <span className="mt-3 inline-flex rounded-full bg-card px-4 py-2 text-sm font-semibold text-pine-800">Open your gift</span>
        </div>
      </Link>
    )
  }
  if (role.isParticipant) {
    return (
      <div className="rounded-3xl border border-frost bg-card p-6">
        <h2 className="text-[1.5rem] text-pine-800">You know who you’re gifting</h2>
        <p className="mt-1.5 text-[15px] text-sage">Their wishlist updates as they add ideas, so check back before you shop.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <ButtonLink to={`/e/${event.id}/recipient`}>See their wishlist</ButtonLink>
          <ButtonLink to={`/e/${event.id}/wishlist`} variant="secondary">
            Edit your wishlist
          </ButtonLink>
        </div>
      </div>
    )
  }
  return (
    <div className="rounded-3xl border border-frost bg-card p-6">
      <h2 className="text-[1.5rem] text-pine-800">Names are drawn</h2>
      <p className="mt-1.5 text-[15px] text-sage">
        {draw.opened ?? 0} of {draw.total} have opened their gift. The matches are private, so only each giver can see who they got.
      </p>
    </div>
  )
}

function Announcements({ detail, onChange }: { detail: EventDetail; onChange: () => void }) {
  const { event, role, announcements } = detail
  const [body, setBody] = useState('')
  const [posting, setPosting] = useState(false)
  const [error, setError] = useState('')
  const toast = useToast()
  if (!role.isOrganizer && announcements.length === 0) return null

  async function post(e: FormEvent) {
    e.preventDefault()
    setPosting(true)
    setError('')
    try {
      await api(`/events/${event.id}/announcements`, { body: { body } })
      setBody('')
      toast('Announcement posted')
      onChange()
    } catch (err) {
      setError(err instanceof ApiError ? (err.fields.body ?? err.message) : 'Something went wrong.')
    } finally {
      setPosting(false)
    }
  }

  return (
    <Section title="Announcements">
      {announcements.length > 0 ? (
        <ul className="space-y-4">
          {announcements.map((a) => (
            <li key={a.id} className="border-l-2 border-gilt pl-4">
              <p className="whitespace-pre-line text-[15px] leading-relaxed">{a.body}</p>
              <div className="mt-1 flex items-center gap-3 text-[13px] text-sage">
                <span>
                  {new Date(a.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, from {event.organizerName}
                </span>
                {role.isOrganizer && (
                  <button
                    className="font-medium text-holly hover:underline"
                    onClick={async () => {
                      await api(`/events/${event.id}/announcements/${a.id}`, { method: 'DELETE' })
                      onChange()
                    }}
                  >
                    Delete
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[15px] text-sage">Share updates with everyone, like a change of venue or a dress code.</p>
      )}
      {role.isOrganizer && (
        <form onSubmit={post} className="mt-5 space-y-3" noValidate>
          <label htmlFor="announcement" className="sr-only">
            New announcement
          </label>
          <Textarea id="announcement" rows={2} placeholder="Write an update for everyone…" value={body} invalid={Boolean(error)} onChange={(e) => setBody(e.target.value)} />
          {error && <p className="text-sm text-holly">{error}</p>}
          <Button type="submit" variant="secondary" size="sm" loading={posting} disabled={!body.trim()}>
            Post announcement
          </Button>
        </form>
      )}
    </Section>
  )
}

export function Dashboard() {
  const { id } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { me, refresh } = useAuth()
  const emailOn = Boolean(me?.emailEnabled)
  const toast = useToast()
  const { data, error, loading, reload } = useApi<EventDetail>(`/events/${id}`)
  const state = (location.state ?? {}) as { created?: boolean; joined?: boolean; personalLink?: string }
  const [redrawOpen, setRedrawOpen] = useState(false)
  const [confirmName, setConfirmName] = useState('')
  const [redrawing, setRedrawing] = useState(false)
  const [redrawError, setRedrawError] = useState('')
  const [leaveOpen, setLeaveOpen] = useState(false)

  if (loading && !data)
    return (
      <AppPage>
        <PageLoader />
      </AppPage>
    )
  if (error || !data)
    return (
      <AppPage>
        <ErrorState error={error ?? new Error('Not found')} onRetry={reload} />
      </AppPage>
    )

  const { event, role, participants } = data
  const dismissLink = () => navigate(location.pathname, { replace: true, state: {} })

  async function redraw() {
    setRedrawing(true)
    setRedrawError('')
    try {
      await api(`/events/${event.id}/redraw`, { body: { confirmName } })
      setRedrawOpen(false)
      setConfirmName('')
      toast(emailOn ? 'Names redrawn. Everyone has been emailed.' : 'Names redrawn. Everyone has a new match.')
      void reload()
    } catch (err) {
      setRedrawError(err instanceof ApiError ? err.message : 'Something went wrong.')
    } finally {
      setRedrawing(false)
    }
  }

  async function leave() {
    await api(`/events/${event.id}/leave`, { body: {} })
    await refresh()
    setLeaveOpen(false)
    if (role.isOrganizer) {
      toast('You’re no longer taking part')
      void reload()
    } else {
      navigate('/events', { replace: true })
      toast(`You left ${event.name}`)
    }
  }

  const details: [string, string][] = [
    ['Gift exchange', formatDate(event.exchangeDate, { weekday: true, year: true })],
    ['Budget', formatBudget(event)],
    ...(event.status === 'open' ? ([['Joining closes', formatDate(event.joinDeadline, { weekday: true })]] as [string, string][]) : []),
    ...(event.location ? ([['Where', event.location]] as [string, string][]) : []),
    ['Organizer', event.organizerName],
  ]

  return (
    <AppPage>
      <BackLink to="/events">Your events</BackLink>

      {state.personalLink && (
        <div className="mt-4">
          <PersonalLinkNotice link={state.personalLink} onDismiss={dismissLink} />
        </div>
      )}
      {!state.personalLink && (state.created || state.joined) && (
        <div className="mt-4">
          <Notice tone="success" title={state.created ? 'Your event is ready' : 'You’re in!'}>
            {state.created ? 'Share the invitation link below to get people joining.' : 'Add a few ideas to your wishlist while you wait for the draw.'}
          </Notice>
        </div>
      )}

      <header className="mt-6">
        <h1 className="text-[2.4rem] leading-[1.08] text-pine-800">{event.name}</h1>
        {event.welcomeMessage && <p className="mt-4 border-l-2 border-gilt pl-4 text-[17px] italic leading-relaxed text-ink/80">{event.welcomeMessage}</p>}
        <p className="mt-3 whitespace-pre-line text-[17px] leading-relaxed text-sage">{event.description}</p>
      </header>

      <div className="mt-8">
        <NextStep detail={data} onDrawn={reload} />
      </div>

      <div className="mt-10 space-y-10">
        <Section title="Until the exchange">
          <Countdown date={event.exchangeDate} />
        </Section>

        <Section title="Details">
          <dl className="divide-y divide-frost border-y border-frost">
            {details.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-6 py-3.5 text-[15px]">
                <dt className="shrink-0 text-sage">{k}</dt>
                <dd className="text-right font-medium">{v}</dd>
              </div>
            ))}
          </dl>
          {event.rules && (
            <div className="mt-5">
              <h3 className="text-lg text-pine-800">House rules</h3>
              <p className="mt-1.5 whitespace-pre-line text-[15px] leading-relaxed text-sage">{event.rules}</p>
            </div>
          )}
        </Section>

        <Announcements detail={data} onChange={reload} />

        <Section
          title="Who’s taking part"
          description={participants.length === 1 ? '1 person so far' : `${participants.length} people`}
          action={
            role.isOrganizer ? (
              <ButtonLink to={`/e/${event.id}/participants`} variant="secondary" size="sm">
                Manage
              </ButtonLink>
            ) : undefined
          }
        >
          {participants.length === 0 ? (
            <p className="text-[15px] text-sage">Nobody has joined yet. Share the invitation link to get started.</p>
          ) : (
            <ul className="divide-y divide-frost">
              {participants.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-3">
                  <Avatar name={p.name} src={p.avatar} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                      {p.name}
                      {p.isMe && <span className="font-normal text-sage"> (you)</span>}
                    </p>
                    {p.email && <p className="truncate text-sm text-sage">{p.email}</p>}
                  </div>
                  {p.hasWishlist && <span className="shrink-0 text-[13px] font-medium text-pine-600">Wishlist ready</span>}
                </li>
              ))}
            </ul>
          )}
        </Section>

        {(role.isOrganizer || (role.isParticipant && event.status === 'open')) && (
          <Section title={role.isOrganizer ? 'Organizer tools' : 'Your participation'}>
            <div className="flex flex-wrap gap-2">
              {role.isParticipant && (
                <ButtonLink to={`/e/${event.id}/wishlist`} variant="secondary" size="sm">
                  Your wishlist
                </ButtonLink>
              )}
              {role.isOrganizer && (
                <ButtonLink to={`/e/${event.id}/edit`} variant="secondary" size="sm">
                  Edit event
                </ButtonLink>
              )}
              {role.isOrganizer && (
                <ButtonLink to={`/e/${event.id}/participants`} variant="secondary" size="sm">
                  People and exclusions
                </ButtonLink>
              )}
              {role.isOrganizer && event.status === 'drawn' && !event.exchangePassed && (
                <Button variant="ghost" size="sm" className="!text-holly hover:!bg-holly-50" onClick={() => setRedrawOpen(true)}>
                  Redo the draw
                </Button>
              )}
              {role.isParticipant && event.status === 'open' && (
                <Button variant="ghost" size="sm" className="!text-holly hover:!bg-holly-50" onClick={() => setLeaveOpen(true)}>
                  {role.isOrganizer ? 'Stop taking part' : 'Leave event'}
                </Button>
              )}
            </div>
          </Section>
        )}
      </div>

      <Dialog
        open={redrawOpen}
        onClose={() => {
          setRedrawOpen(false)
          setRedrawError('')
        }}
        title="Redo the draw?"
      >
        <p className="text-[15px] leading-relaxed text-sage">
          Everyone gets a new person to buy for, and the current matches are gone for good.
          {emailOn ? ` All ${participants.length} participants will be emailed.` : ' Let everyone know to open their gift again.'} Only do this if something went wrong.
        </p>
        <label htmlFor="confirm-name" className="mt-5 block text-[15px] font-medium">
          Type <span className="font-semibold">{event.name}</span> to confirm
        </label>
        <Input id="confirm-name" className="mt-1.5" value={confirmName} onChange={(e) => setConfirmName(e.target.value)} autoComplete="off" />
        {redrawError && <p className="mt-2 text-sm text-holly">{redrawError}</p>}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={() => setRedrawOpen(false)}>
            Keep current draw
          </Button>
          <Button variant="danger" loading={redrawing} disabled={confirmName.trim().toLowerCase() !== event.name.trim().toLowerCase()} onClick={redraw}>
            Redo the draw
          </Button>
        </div>
      </Dialog>

      <Dialog open={leaveOpen} onClose={() => setLeaveOpen(false)} title={role.isOrganizer ? 'Stop taking part?' : 'Leave this event?'}>
        <p className="text-[15px] leading-relaxed text-sage">
          {role.isOrganizer
            ? 'You’ll stay the organizer, but you won’t give or receive a gift and your wishlist will be deleted. You can rejoin with the invitation link before names are drawn.'
            : `You’ll be removed from ${event.name} and your wishlist will be deleted. You can rejoin with the invitation link before names are drawn.`}
        </p>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={() => setLeaveOpen(false)}>
            Stay
          </Button>
          <Button variant="danger" onClick={leave}>
            Leave event
          </Button>
        </div>
      </Dialog>
    </AppPage>
  )
}

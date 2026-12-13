import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { GiftTag } from '../components/festive'
import { AppPage } from '../components/layout'
import { Avatar, Button, ButtonLink, Field, Input, Notice, PageLoader } from '../components/ui'
import { api, ApiError, formatBudget, formatDate, relativeDay, useApi, type InvitePreview } from '../lib/api'
import { useAuth } from '../lib/auth'

/** Square-crops and downsizes a photo to a small JPEG data URL before upload. */
async function resizeImage(file: File, size = 256): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const side = Math.min(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', 0.85)
}

export function Join() {
  const { code } = useParams()
  const navigate = useNavigate()
  const { me, refresh } = useAuth()
  const { data, error, loading } = useApi<InvitePreview>(`/invite/${code}`)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [avatar, setAvatar] = useState<string | null>(null)
  const [photoError, setPhotoError] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<{ message: string; devLink?: string } | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const prefilled = useRef(false)

  useEffect(() => {
    if (!prefilled.current && me?.user) {
      prefilled.current = true
      setName((n) => n || me.user!.name)
    }
  }, [me])

  if (loading || !me)
    return (
      <AppPage>
        <PageLoader label="Opening your invitation" />
      </AppPage>
    )

  if (error || !data)
    return (
      <AppPage>
        <div className="py-16">
          <h1 className="text-[2.25rem] text-pine-800">This invitation isn’t working</h1>
          <p className="mt-3 text-[17px] text-sage">
            {error?.status === 404 ? 'Check you copied the whole link, or ask your organizer to send it again.' : error?.message ?? 'We couldn’t open this invitation.'}
          </p>
          <ButtonLink to="/" variant="secondary" className="mt-8">
            Go to the home page
          </ButtonLink>
        </div>
      </AppPage>
    )

  const { event, viewer, participantCount } = data
  const signedIn = Boolean(me.user)

  async function onPhoto(file: File | undefined) {
    setPhotoError('')
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setPhotoError('Choose an image file.')
      return
    }
    try {
      setAvatar(await resizeImage(file))
    } catch {
      setPhotoError('We couldn’t read that image. Try a different photo.')
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setErrors({})
    setFormError(null)
    setSubmitting(true)
    try {
      const res = await api<{ eventId: string; personalLink?: string }>(`/invite/${code}/join`, {
        body: { name, email: signedIn ? undefined : email, avatar },
      })
      await refresh()
      navigate(`/e/${res.eventId}`, { state: { joined: true, personalLink: res.personalLink } })
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'ALREADY_JOINED') return navigate(`/e/${event.id}`)
        setErrors(err.fields)
        if (!Object.keys(err.fields).length) setFormError({ message: err.message, devLink: err.data?.devLink })
      } else setFormError({ message: 'Something went wrong.' })
    } finally {
      setSubmitting(false)
    }
  }

  const details: [string, string][] = [
    ['Gift exchange', `${formatDate(event.exchangeDate, { weekday: true })}, ${relativeDay(event.exchangeDate)}`],
    ['Budget', formatBudget(event)],
    ...(event.joinOpen ? ([['Join by', formatDate(event.joinDeadline, { weekday: true })]] as [string, string][]) : []),
    ...(event.location ? ([['Where', event.location]] as [string, string][]) : []),
    ['Joined so far', participantCount === 1 ? '1 person' : `${participantCount} people`],
  ]

  return (
    <AppPage>
      <div className="mx-auto max-w-[22rem] pr-5 pt-2">
        <GiftTag to={viewer.isParticipant ? viewer.name ?? 'You' : 'You'} from={event.organizerName} />
      </div>

      <div className="mt-8">
        <p className="text-[15px] text-sage">{event.organizerName} invited you to a Secret Santa</p>
        <h1 className="mt-1 text-[2.4rem] text-pine-800">{event.name}</h1>
        {event.welcomeMessage && <p className="mt-4 border-l-2 border-gilt pl-4 text-[17px] italic leading-relaxed text-ink/80">{event.welcomeMessage}</p>}
        <p className="mt-4 whitespace-pre-line text-[17px] leading-relaxed text-sage">{event.description}</p>
      </div>

      <dl className="mt-8 divide-y divide-frost border-y border-frost">
        {details.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-6 py-3.5 text-[15px]">
            <dt className="shrink-0 text-sage">{k}</dt>
            <dd className="text-right font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      {event.rules && (
        <div className="mt-6">
          <h2 className="text-lg text-pine-800">House rules</h2>
          <p className="mt-1.5 whitespace-pre-line text-[15px] leading-relaxed text-sage">{event.rules}</p>
        </div>
      )}

      <div className="mt-10">
        {viewer.isParticipant ? (
          <Notice tone="success" title="You’re already in" action={<ButtonLink to={`/e/${event.id}`}>Go to the event</ButtonLink>}>
            You joined this exchange as {viewer.name}.
          </Notice>
        ) : !event.joinOpen ? (
          <Notice
            tone="warning"
            title="Joining has closed"
            action={viewer.isOrganizer ? <ButtonLink to={`/e/${event.id}`}>Open your event</ButtonLink> : undefined}
          >
            {event.status === 'drawn'
              ? 'Names have already been drawn for this exchange, so it’s closed to new people.'
              : `The joining deadline was ${formatDate(event.joinDeadline)}. Ask ${event.organizerName} if they can move it.`}
          </Notice>
        ) : (
          <form onSubmit={submit} className="space-y-5" noValidate>
            <h2 className="text-[1.6rem] text-pine-800">Join the exchange</h2>
            {signedIn && <p className="-mt-2 text-[15px] text-sage">Joining as {me.user!.email}.</p>}
            <Field label="Your name" htmlFor="name" error={errors.name} hint="How you’ll appear to the group.">
              <Input id="name" autoComplete="name" value={name} invalid={Boolean(errors.name)} maxLength={60} onChange={(e) => setName(e.target.value)} />
            </Field>
            {!signedIn && (
              <Field label="Email" htmlFor="email" error={errors.email} hint="We’ll let you know when names are drawn. Only the organizer can see it.">
                <Input id="email" type="email" inputMode="email" autoComplete="email" value={email} invalid={Boolean(errors.email)} onChange={(e) => setEmail(e.target.value)} />
              </Field>
            )}
            <div className="space-y-1.5">
              <span className="flex items-baseline justify-between text-[15px] font-medium">
                Photo <span className="text-[13px] font-normal text-sage">Optional</span>
              </span>
              <div className="flex items-center gap-4">
                <Avatar name={name || '?'} src={avatar} size={56} />
                <input ref={fileRef} id="photo" type="file" accept="image/*" className="sr-only" onChange={(e) => onPhoto(e.target.files?.[0])} />
                <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
                  {avatar ? 'Change photo' : 'Add a photo'}
                </Button>
                {avatar && (
                  <Button variant="quiet" onClick={() => setAvatar(null)}>
                    Remove
                  </Button>
                )}
              </div>
              {(photoError || errors.avatar) && <p className="text-sm text-holly">{photoError || errors.avatar}</p>}
            </div>
            {formError && (
              <Notice
                tone="error"
                action={formError.devLink && <a className="font-semibold underline underline-offset-4" href={formError.devLink}>Open sign-in link (development)</a>}
              >
                {formError.message}
              </Notice>
            )}
            <Button type="submit" size="lg" loading={submitting} className="w-full">
              Join {event.name}
            </Button>
          </form>
        )}
      </div>
    </AppPage>
  )
}

import { useEffect, useState, type FormEvent } from 'react'
import { useParams } from 'react-router'
import { GiftBox, GiftTag, Sparkles } from '../components/festive'
import { AppPage, BackLink } from '../components/layout'
import { Avatar, Button, ButtonLink, Countdown, EmptyState, ErrorState, Field, Input, Notice, PageLoader, Section, Textarea, useToast } from '../components/ui'
import {
  api,
  ApiError,
  firstName,
  formatBudget,
  formatDate,
  possessive,
  useApi,
  type Assignment,
  type WishlistData,
  type WishlistItem,
  type WishlistProfile,
} from '../lib/api'

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function AssignmentError({ error, eventId }: { error: ApiError; eventId: string }) {
  if (error.status === 409 || error.status === 403) {
    return (
      <div className="py-16 text-center">
        <h1 className="text-[2rem] text-pine-800">{error.status === 409 ? 'Names haven’t been drawn yet' : 'No gift to open here'}</h1>
        <p className="mx-auto mt-3 max-w-sm text-sage">
          {error.status === 409 ? 'We’ll email you as soon as your Secret Santa is ready.' : 'You’re organizing this exchange without taking part, so there’s no match for you.'}
        </p>
        <ButtonLink to={`/e/${eventId}`} variant="secondary" className="mt-8">
          Back to the event
        </ButtonLink>
      </div>
    )
  }
  return <ErrorState error={error} />
}

export function Reveal() {
  const { id } = useParams()
  const { data, error, loading } = useApi<Assignment>(`/events/${id}/my-assignment`)
  const [stage, setStage] = useState<'closed' | 'opening' | 'open'>('closed')
  const [justOpened, setJustOpened] = useState(false)

  useEffect(() => {
    if (data?.openedAt) setStage('open')
  }, [data])

  if (loading && !data)
    return (
      <AppPage>
        <PageLoader />
      </AppPage>
    )
  if (error || !data)
    return (
      <AppPage>
        <AssignmentError error={error ?? new ApiError(0, 'Something went wrong.')} eventId={id!} />
      </AppPage>
    )

  function open() {
    setStage('opening')
    setJustOpened(true)
    void api(`/events/${id}/my-assignment/opened`, { body: {} }).catch(() => {})
    window.setTimeout(() => setStage('open'), prefersReducedMotion() ? 0 : 1250)
  }

  const r = data.recipient
  const first = firstName(r.name)

  if (stage !== 'open') {
    return (
      <AppPage>
        <BackLink to={`/e/${id}`}>{data.event.name}</BackLink>
        <div className="flex min-h-[70dvh] flex-col items-center justify-center py-10 text-center">
          <h1 className="text-[2.25rem] text-pine-800">Your Secret Santa is ready</h1>
          <p className="mt-3 max-w-sm text-[17px] text-sage">Inside is the name of the person you’re buying for. Make sure nobody’s looking over your shoulder.</p>
          <div className="relative mt-10 w-[min(68vw,260px)]">
            <GiftBox state={stage} />
          </div>
          <Button size="lg" className="mt-10" onClick={open} disabled={stage === 'opening'}>
            {stage === 'opening' ? 'Opening…' : 'Open your gift'}
          </Button>
        </div>
      </AppPage>
    )
  }

  return (
    <AppPage>
      <BackLink to={`/e/${id}`}>{data.event.name}</BackLink>
      <div className="relative mx-auto mt-8 max-w-[24rem] pr-5">
        {justOpened && <Sparkles />}
        <div className={justOpened ? 'animate-rise' : ''}>
          <GiftTag to={r.name} from="You, secretly" />
        </div>
      </div>

      <div className="animate-fade-up mt-10 text-center" style={{ animationDelay: justOpened ? '0.5s' : '0s' }}>
        <Avatar name={r.name} src={r.avatar} size={72} className="mx-auto" />
        <h1 className="mt-4 text-[2.25rem] text-pine-800">You’re {possessive(first)} Secret Santa</h1>
        <p className="mx-auto mt-2 max-w-sm text-[15px] text-sage">Keep it secret. Only you can see this — not {first}, not even the organizer.</p>
      </div>

      <div className="animate-fade-up mt-10 space-y-8" style={{ animationDelay: justOpened ? '0.75s' : '0s' }}>
        <dl className="divide-y divide-frost border-y border-frost">
          <div className="flex justify-between gap-6 py-3.5 text-[15px]">
            <dt className="shrink-0 text-sage">Budget</dt>
            <dd className="font-medium">{formatBudget(data.event)}</dd>
          </div>
          <div className="flex justify-between gap-6 py-3.5 text-[15px]">
            <dt className="shrink-0 text-sage">Gift exchange</dt>
            <dd className="text-right font-medium">{formatDate(data.event.exchangeDate, { weekday: true })}</dd>
          </div>
        </dl>
        <div className="flex justify-center">
          <Countdown date={data.event.exchangeDate} />
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
          <ButtonLink to={`/e/${id}/recipient`} size="lg">
            See {possessive(first)} wishlist
          </ButtonLink>
          <Button variant="quiet" onClick={() => setStage('closed')}>
            Unwrap it again
          </Button>
        </div>
      </div>
    </AppPage>
  )
}

function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

export function Recipient() {
  const { id } = useParams()
  const { data, error, loading } = useApi<Assignment>(`/events/${id}/my-assignment`)
  if (loading && !data)
    return (
      <AppPage>
        <PageLoader />
      </AppPage>
    )
  if (error || !data)
    return (
      <AppPage>
        <AssignmentError error={error ?? new ApiError(0, 'Something went wrong.')} eventId={id!} />
      </AppPage>
    )

  const r = data.recipient
  const first = firstName(r.name)
  const w = data.wishlist
  const about: [string, string | null][] = [
    ['Interests and hobbies', w.interests],
    ['Favourite colours', w.colors],
    ['Sizes', w.sizes],
    ['Notes', w.notes],
  ]
  const hasAbout = about.some(([, v]) => v) || Boolean(w.dislikes)
  const empty = !hasAbout && data.items.length === 0

  return (
    <AppPage>
      <BackLink to={`/e/${id}`}>{data.event.name}</BackLink>
      <header className="mt-6 flex items-center gap-4">
        <Avatar name={r.name} src={r.avatar} size={64} />
        <div>
          <h1 className="text-[2.1rem] leading-tight text-pine-800">{possessive(r.name)} wishlist</h1>
          <p className="mt-1 text-[15px] text-sage">Just for you. {first} doesn’t know you’re their Santa.</p>
        </div>
      </header>

      <dl className="mt-8 divide-y divide-frost border-y border-frost">
        <div className="flex justify-between gap-6 py-3.5 text-[15px]">
          <dt className="shrink-0 text-sage">Budget</dt>
          <dd className="font-medium">{formatBudget(data.event)}</dd>
        </div>
        <div className="flex justify-between gap-6 py-3.5 text-[15px]">
          <dt className="shrink-0 text-sage">Gift exchange</dt>
          <dd className="text-right font-medium">{formatDate(data.event.exchangeDate, { weekday: true })}</dd>
        </div>
      </dl>

      <div className="mt-10 space-y-10">
        {empty ? (
          <EmptyState
            title="Nothing on the list yet"
            body={`${first} hasn’t added any ideas. Check back closer to the exchange — their list updates here automatically.`}
          />
        ) : (
          <>
            {data.items.length > 0 && (
              <Section title="Gift ideas">
                <ul className="divide-y divide-frost border-y border-frost">
                  {data.items.map((item) => (
                    <li key={item.id} className="py-4">
                      <div className="flex items-baseline justify-between gap-4">
                        <p className="font-semibold">{item.title}</p>
                        {item.price && <p className="shrink-0 text-[15px] text-sage">{item.price}</p>}
                      </div>
                      {item.description && <p className="mt-1 whitespace-pre-line text-[15px] text-sage">{item.description}</p>}
                      {item.url && (
                        <a href={item.url} target="_blank" rel="noopener noreferrer nofollow" className="mt-2 inline-flex items-center gap-1.5 text-[15px] font-semibold text-pine-700 underline underline-offset-4">
                          View on {hostname(item.url)}
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </Section>
            )}
            {hasAbout && (
              <Section title={`About ${first}`}>
                <dl className="space-y-5">
                  {about
                    .filter(([, v]) => v)
                    .map(([k, v]) => (
                      <div key={k}>
                        <dt className="text-sm font-medium text-sage">{k}</dt>
                        <dd className="mt-0.5 whitespace-pre-line text-[16px]">{v}</dd>
                      </div>
                    ))}
                  {w.dislikes && (
                    <div className="rounded-2xl bg-holly-50 px-4 py-3">
                      <dt className="text-sm font-semibold text-holly-600">Please avoid</dt>
                      <dd className="mt-0.5 whitespace-pre-line text-[16px] text-ink">{w.dislikes}</dd>
                    </div>
                  )}
                </dl>
              </Section>
            )}
          </>
        )}
      </div>
    </AppPage>
  )
}

const normalizeUrl = (v: string) => {
  const t = v.trim()
  if (!t) return ''
  return /^https?:\/\//i.test(t) ? t : `https://${t}`
}

function ItemForm({
  initial,
  onSave,
  onCancel,
  submitLabel,
}: {
  initial?: WishlistItem
  onSave: (item: { title: string; url: string; description: string; price: string }) => Promise<void>
  onCancel?: () => void
  submitLabel: string
}) {
  const [title, setTitle] = useState(initial?.title ?? '')
  const [url, setUrl] = useState(initial?.url ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [price, setPrice] = useState(initial?.price ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const prefix = initial ? `item-${initial.id}` : 'new-item'

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setErrors({})
    try {
      await onSave({ title, url: normalizeUrl(url), description, price })
      if (!initial) {
        setTitle('')
        setUrl('')
        setDescription('')
        setPrice('')
      }
    } catch (err) {
      setErrors(err instanceof ApiError ? (Object.keys(err.fields).length ? err.fields : { title: err.message }) : { title: 'Something went wrong.' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Gift idea" htmlFor={`${prefix}-title`} error={errors.title}>
        <Input id={`${prefix}-title`} value={title} maxLength={120} placeholder="Cosy wool socks" invalid={Boolean(errors.title)} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="Link" htmlFor={`${prefix}-url`} optional error={errors.url}>
        <Input id={`${prefix}-url`} value={url} inputMode="url" placeholder="amazon.in/…" invalid={Boolean(errors.url)} onChange={(e) => setUrl(e.target.value)} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
        <Field label="Details" htmlFor={`${prefix}-description`} optional error={errors.description}>
          <Input id={`${prefix}-description`} value={description} maxLength={500} placeholder="Size M, any dark colour" onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label="Price" htmlFor={`${prefix}-price`} optional error={errors.price}>
          <Input id={`${prefix}-price`} value={price} maxLength={40} placeholder="₹800" onChange={(e) => setPrice(e.target.value)} />
        </Field>
      </div>
      <div className="flex gap-2">
        <Button type="submit" variant={initial ? 'primary' : 'secondary'} loading={saving} disabled={!title.trim()}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  )
}

function AboutForm({ eventId, initial, onSaved }: { eventId: string; initial: WishlistProfile; onSaved: () => void }) {
  const toast = useToast()
  const [values, setValues] = useState({
    interests: initial.interests ?? '',
    colors: initial.colors ?? '',
    sizes: initial.sizes ?? '',
    dislikes: initial.dislikes ?? '',
    notes: initial.notes ?? '',
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const field = (k: keyof typeof values) => ({
    id: k,
    value: values[k],
    invalid: Boolean(errors[k]),
    onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [k]: e.target.value })),
  })

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setErrors({})
    try {
      await api(`/events/${eventId}/wishlist`, { method: 'PUT', body: values })
      toast('Wishlist details saved')
      onSaved()
    } catch (err) {
      setErrors(err instanceof ApiError ? err.fields : {})
      toast(err instanceof ApiError ? err.message : 'Something went wrong.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <Field label="Interests and hobbies" htmlFor="interests" error={errors.interests}>
        <Textarea {...field('interests')} rows={2} maxLength={500} placeholder="Baking, crime novels, board games" />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Favourite colours" htmlFor="colors" error={errors.colors}>
          <Input {...field('colors')} maxLength={200} placeholder="Forest green, mustard" />
        </Field>
        <Field label="Sizes" htmlFor="sizes" error={errors.sizes}>
          <Input {...field('sizes')} maxLength={200} placeholder="T-shirt M, shoe UK 8" />
        </Field>
      </div>
      <Field label="Please avoid" htmlFor="dislikes" error={errors.dislikes} hint="Allergies, things you already have, or anything you’d rather not get.">
        <Textarea {...field('dislikes')} rows={2} maxLength={500} placeholder="Scented candles, anything with nuts" />
      </Field>
      <Field label="Anything else" htmlFor="notes" error={errors.notes}>
        <Textarea {...field('notes')} rows={2} maxLength={1000} placeholder="I’d love something handmade!" />
      </Field>
      <Button type="submit" variant="secondary" loading={saving}>
        Save details
      </Button>
    </form>
  )
}

export function Wishlist() {
  const { id } = useParams()
  const toast = useToast()
  const { data, error, loading, reload } = useApi<WishlistData>(`/events/${id}/wishlist`)
  const [editing, setEditing] = useState<string | null>(null)

  if (loading && !data)
    return (
      <AppPage>
        <PageLoader />
      </AppPage>
    )
  if (error || !data)
    return (
      <AppPage>
        {error?.status === 403 ? (
          <div className="py-16 text-center">
            <h1 className="text-[2rem] text-pine-800">No wishlist for organizers</h1>
            <p className="mx-auto mt-3 max-w-sm text-sage">You’re organizing this exchange without taking part, so you don’t need a wishlist.</p>
            <ButtonLink to={`/e/${id}`} variant="secondary" className="mt-8">
              Back to the event
            </ButtonLink>
          </div>
        ) : (
          <ErrorState error={error ?? new Error('Not found')} onRetry={reload} />
        )}
      </AppPage>
    )

  async function addItem(item: { title: string; url: string; description: string; price: string }) {
    await api(`/events/${id}/wishlist/items`, { body: item })
    toast('Added to your wishlist')
    await reload()
  }

  async function updateItem(itemId: string, item: { title: string; url: string; description: string; price: string }) {
    await api(`/events/${id}/wishlist/items/${itemId}`, { method: 'PATCH', body: item })
    setEditing(null)
    toast('Gift idea updated')
    await reload()
  }

  async function deleteItem(itemId: string) {
    try {
      await api(`/events/${id}/wishlist/items/${itemId}`, { method: 'DELETE' })
      toast('Gift idea removed')
      await reload()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Something went wrong.')
    }
  }

  return (
    <AppPage>
      <BackLink to={`/e/${id}`}>Back to the event</BackLink>
      <h1 className="mt-3 text-[2.25rem] text-pine-800">Your wishlist</h1>
      <p className="mt-2 text-[17px] text-sage">Your Secret Santa sees this once names are drawn. Nobody else can.</p>

      <div className="mt-8 space-y-10">
        <Section title="Gift ideas" description="A few specific ideas make shopping easy. Links are optional.">
          {data.items.length > 0 ? (
            <ul className="mb-6 divide-y divide-frost border-y border-frost">
              {data.items.map((item) => (
                <li key={item.id} className="py-4">
                  {editing === item.id ? (
                    <ItemForm initial={item} submitLabel="Save" onSave={(v) => updateItem(item.id, v)} onCancel={() => setEditing(null)} />
                  ) : (
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="font-semibold">
                          {item.title}
                          {item.price && <span className="font-normal text-sage">, {item.price}</span>}
                        </p>
                        {item.description && <p className="mt-0.5 text-[15px] text-sage">{item.description}</p>}
                        {item.url && (
                          <a href={item.url} target="_blank" rel="noopener noreferrer nofollow" className="mt-1 block truncate text-sm font-medium text-pine-700 underline underline-offset-4">
                            {hostname(item.url)}
                          </a>
                        )}
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <Button variant="ghost" size="sm" onClick={() => setEditing(item.id)} aria-label={`Edit ${item.title}`}>
                          Edit
                        </Button>
                        <Button variant="ghost" size="sm" className="!text-holly hover:!bg-holly-50" onClick={() => deleteItem(item.id)} aria-label={`Remove ${item.title}`}>
                          Remove
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <div className="mb-6">
              <Notice tone="info">Your list is empty. Add your first idea below.</Notice>
            </div>
          )}
          <div className="rounded-3xl border border-frost bg-card p-5">
            <h3 className="mb-4 text-lg text-pine-800">Add a gift idea</h3>
            <ItemForm submitLabel="Add to wishlist" onSave={addItem} />
          </div>
        </Section>

        <Section title="About you" description="Helps your Santa when nothing on the list feels right.">
          <AboutForm eventId={id!} initial={data.wishlist} onSaved={reload} />
        </Section>
      </div>
    </AppPage>
  )
}

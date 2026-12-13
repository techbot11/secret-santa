import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router'
import { AppPage, BackLink } from '../components/layout'
import { Button, Checkbox, ErrorState, Field, Input, Notice, PageLoader, Select, Textarea } from '../components/ui'
import { api, ApiError, isoDateFromNow, useApi, type EventDetail } from '../lib/api'
import { useAuth } from '../lib/auth'

const CURRENCIES = [
  ['INR', '₹ INR'],
  ['USD', '$ USD'],
  ['EUR', '€ EUR'],
  ['GBP', '£ GBP'],
  ['CAD', '$ CAD'],
  ['AUD', '$ AUD'],
  ['SGD', '$ SGD'],
  ['AED', 'AED'],
] as const

interface FormState {
  name: string
  description: string
  organizerName: string
  exchangeDate: string
  joinDeadline: string
  currency: string
  budget: string
  useRange: boolean
  budgetMin: string
  budgetMax: string
  location: string
  rules: string
  welcomeMessage: string
  takingPart: boolean
  email: string
}

function guessCurrency(): string {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''
  const lang = navigator.language ?? ''
  if (tz === 'Asia/Kolkata' || tz === 'Asia/Calcutta' || lang.endsWith('-IN')) return 'INR'
  if (lang === 'en-GB' || tz === 'Europe/London') return 'GBP'
  if (tz.startsWith('Europe/')) return 'EUR'
  if (tz.startsWith('Australia/')) return 'AUD'
  if (tz === 'Asia/Singapore') return 'SGD'
  if (tz === 'Asia/Dubai') return 'AED'
  if (tz.startsWith('America/Toronto') || tz.startsWith('America/Vancouver')) return 'CAD'
  if (tz.startsWith('America/')) return 'USD'
  return 'INR'
}

function defaultDates(): { exchangeDate: string; joinDeadline: string } {
  const now = new Date()
  const christmasEve = new Date(now.getFullYear(), 11, 24)
  const daysToEve = Math.round((christmasEve.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000)
  const exchangeIn = daysToEve >= 5 ? daysToEve : 21
  return { exchangeDate: isoDateFromNow(exchangeIn), joinDeadline: isoDateFromNow(Math.max(1, exchangeIn - 5)) }
}

function toBody(f: FormState) {
  const num = (v: string) => (v.trim() === '' ? null : Number(v))
  return {
    name: f.name,
    description: f.description,
    organizerName: f.organizerName,
    exchangeDate: f.exchangeDate,
    joinDeadline: f.joinDeadline,
    currency: f.currency,
    budget: f.budget.trim() === '' ? undefined : Number(f.budget),
    budgetMin: f.useRange ? num(f.budgetMin) : null,
    budgetMax: f.useRange ? num(f.budgetMax) : null,
    location: f.location,
    rules: f.rules,
    welcomeMessage: f.welcomeMessage,
  }
}

function Fieldset({ legend, description, children }: { legend: string; description?: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-5 border-t border-frost pt-7">
      <div>
        <legend className="font-display text-[1.375rem] text-pine-800">{legend}</legend>
        {description && <p className="mt-1 text-[15px] text-sage">{description}</p>}
      </div>
      {children}
    </fieldset>
  )
}

function EventFields({
  form,
  set,
  errors,
  mode,
  locked,
  signedIn,
}: {
  form: FormState
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void
  errors: Record<string, string>
  mode: 'create' | 'edit'
  locked: boolean
  signedIn: boolean
}) {
  const today = isoDateFromNow(0)
  const text = (key: keyof FormState) => ({
    id: key,
    name: key,
    value: form[key] as string,
    invalid: Boolean(errors[key]),
    onChange: (e: { target: { value: string } }) => set(key, e.target.value as never),
  })
  return (
    <>
      <Fieldset legend="The basics">
        <Field label="Event name" htmlFor="name" error={errors.name} hint={locked ? 'Locked after the draw.' : undefined}>
          <Input {...text('name')} placeholder="The Sharma family Christmas" maxLength={80} disabled={locked} />
        </Field>
        <Field label="Description" htmlFor="description" error={errors.description} hint="A line or two about the exchange.">
          <Textarea {...text('description')} placeholder="Our yearly gift swap after Christmas Eve dinner." maxLength={600} rows={3} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Gift exchange date" htmlFor="exchangeDate" error={errors.exchangeDate}>
            <Input {...text('exchangeDate')} type="date" min={today} />
          </Field>
          <Field label="Joining closes" htmlFor="joinDeadline" error={errors.joinDeadline} hint={locked ? 'Locked after the draw.' : 'Last day people can join.'}>
            <Input {...text('joinDeadline')} type="date" min={today} max={form.exchangeDate || undefined} disabled={locked} />
          </Field>
        </div>
      </Fieldset>

      <Fieldset legend="Budget" description="Roughly how much each person should spend.">
        <div className="grid grid-cols-[8.5rem_1fr] gap-3">
          <Field label="Currency" htmlFor="currency">
            <Select id="currency" value={form.currency} onChange={(e) => set('currency', e.target.value)} disabled={locked}>
              {CURRENCIES.map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Gift budget" htmlFor="budget" error={errors.budget}>
            <Input {...text('budget')} type="number" inputMode="numeric" min={1} step={1} placeholder="1000" disabled={locked} />
          </Field>
        </div>
        <Checkbox id="useRange" label="Set a price range too" checked={form.useRange} onChange={(e) => set('useRange', e.target.checked)} disabled={locked} />
        {form.useRange && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Minimum" htmlFor="budgetMin" error={errors.budgetMin}>
              <Input {...text('budgetMin')} type="number" inputMode="numeric" min={1} disabled={locked} />
            </Field>
            <Field label="Maximum" htmlFor="budgetMax" error={errors.budgetMax}>
              <Input {...text('budgetMax')} type="number" inputMode="numeric" min={1} disabled={locked} />
            </Field>
          </div>
        )}
      </Fieldset>

      <details className="group border-t border-frost pt-7" open={Boolean(form.location || form.rules || form.welcomeMessage) || undefined}>
        <summary className="flex items-center justify-between font-display text-[1.375rem] text-pine-800">
          Extra details
          <span className="font-sans text-sm font-medium text-sage group-open:hidden">Location, rules, welcome note</span>
        </summary>
        <div className="mt-5 space-y-5">
          <Field label="Location" htmlFor="location" optional error={errors.location}>
            <Input {...text('location')} placeholder="Grandma’s house, Pune" maxLength={200} />
          </Field>
          <Field label="House rules" htmlFor="rules" optional error={errors.rules}>
            <Textarea {...text('rules')} placeholder="Handmade gifts welcome. Wrap it so we can't guess!" maxLength={1000} rows={3} />
          </Field>
          <Field label="Welcome message" htmlFor="welcomeMessage" optional error={errors.welcomeMessage} hint="Shown at the top of the invitation.">
            <Textarea {...text('welcomeMessage')} placeholder="Can’t wait to see what everyone picks this year!" maxLength={500} rows={2} />
          </Field>
        </div>
      </details>

      {mode === 'create' && (
        <Fieldset legend="About you">
          <Field label="Your name" htmlFor="organizerName" error={errors.organizerName} hint="Shown to everyone you invite.">
            <Input {...text('organizerName')} autoComplete="name" maxLength={60} />
          </Field>
          {!signedIn && (
            <Field label="Your email" htmlFor="email" error={errors.email} hint="For your sign-in link and updates. Never shown to others.">
              <Input {...text('email')} type="email" autoComplete="email" inputMode="email" />
            </Field>
          )}
          <Checkbox
            id="takingPart"
            label="I’m taking part in the exchange"
            description="Untick if you’re only organizing and won’t give or receive a gift."
            checked={form.takingPart}
            onChange={(e) => set('takingPart', e.target.checked)}
          />
        </Fieldset>
      )}
    </>
  )
}

function useFormState(initial: FormState) {
  const [form, setForm] = useState(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    setErrors((e) => (e[key] ? { ...e, [key]: '' } : e))
  }
  return { form, setForm, errors, setErrors, set }
}

function focusFirstError(errors: Record<string, string>) {
  const first = Object.keys(errors).find((k) => errors[k])
  if (first) requestAnimationFrame(() => document.getElementById(first)?.focus())
}

export function CreateEvent() {
  const { me, refresh } = useAuth()
  const navigate = useNavigate()
  const signedIn = Boolean(me?.user)
  const { form, set, errors, setErrors, setForm } = useFormState({
    name: '',
    description: '',
    organizerName: me?.user?.name ?? '',
    ...defaultDates(),
    currency: guessCurrency(),
    budget: '',
    useRange: false,
    budgetMin: '',
    budgetMax: '',
    location: '',
    rules: '',
    welcomeMessage: '',
    takingPart: true,
    email: '',
  })
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<{ message: string; devLink?: string } | null>(null)
  const prefilled = useRef(false)

  useEffect(() => {
    if (!prefilled.current && me?.user) {
      prefilled.current = true
      setForm((f) => (f.organizerName ? f : { ...f, organizerName: me.user!.name }))
    }
  }, [me, setForm])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setFormError(null)
    setSubmitting(true)
    try {
      const res = await api<{ event: { id: string }; personalLink?: string }>('/events', {
        body: {
          ...toBody(form),
          takingPart: form.takingPart,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          email: signedIn ? undefined : form.email,
        },
      })
      await refresh()
      navigate(`/e/${res.event.id}`, { state: { created: true, personalLink: res.personalLink } })
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields)
        focusFirstError(err.fields)
        if (!Object.keys(err.fields).length || err.code === 'EMAIL_EXISTS') setFormError({ message: err.message, devLink: err.data?.devLink })
      } else setFormError({ message: 'Something went wrong.' })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AppPage>
      <div className="pt-4">
        <h1 className="text-[2.25rem] text-pine-800">Create your Secret Santa</h1>
        <p className="mt-2 text-[17px] text-sage">It takes about a minute. You can change the details until names are drawn.</p>
      </div>
      <form onSubmit={submit} className="mt-8 space-y-8" noValidate>
        <EventFields form={form} set={set} errors={errors} mode="create" locked={false} signedIn={signedIn} />
        {formError && (
          <Notice
            tone="error"
            action={formError.devLink && <a className="font-semibold underline underline-offset-4" href={formError.devLink}>Open sign-in link (development)</a>}
          >
            {formError.message}
          </Notice>
        )}
        <div className="border-t border-frost pt-7">
          <Button type="submit" size="lg" loading={submitting} className="w-full sm:w-auto">
            Create event
          </Button>
        </div>
      </form>
    </AppPage>
  )
}

export function EditEvent() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data, error, loading, reload } = useApi<EventDetail>(`/events/${id}`)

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
  if (!data.role.isOrganizer)
    return (
      <AppPage>
        <ErrorState error={new ApiError(403, 'Only the organizer can edit this event.')} />
      </AppPage>
    )
  return <EditForm detail={data} onDone={() => navigate(`/e/${id}`)} />
}

function EditForm({ detail, onDone }: { detail: EventDetail; onDone: () => void }) {
  const e = detail.event
  const locked = e.status === 'drawn'
  const { form, set, errors, setErrors } = useFormState({
    name: e.name,
    description: e.description,
    organizerName: e.organizerName,
    exchangeDate: e.exchangeDate,
    joinDeadline: e.joinDeadline,
    currency: e.currency,
    budget: String(e.budget),
    useRange: Boolean(e.budgetMin || e.budgetMax),
    budgetMin: e.budgetMin ? String(e.budgetMin) : '',
    budgetMax: e.budgetMax ? String(e.budgetMax) : '',
    location: e.location ?? '',
    rules: e.rules ?? '',
    welcomeMessage: e.welcomeMessage ?? '',
    takingPart: true,
    email: '',
  })
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  async function submit(ev: FormEvent) {
    ev.preventDefault()
    setSaving(true)
    setFormError('')
    const body: Record<string, unknown> = toBody(form)
    if (locked) for (const k of ['name', 'organizerName', 'joinDeadline', 'currency', 'budget', 'budgetMin', 'budgetMax']) delete body[k]
    try {
      await api(`/events/${e.id}`, { method: 'PATCH', body })
      onDone()
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields)
        focusFirstError(err.fields)
        if (!Object.keys(err.fields).length) setFormError(err.message)
      } else setFormError('Something went wrong.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <AppPage>
      <BackLink to={`/e/${e.id}`}>{e.name}</BackLink>
      <h1 className="mt-3 text-[2.25rem] text-pine-800">Edit event</h1>
      {locked && (
        <div className="mt-5">
          <Notice tone="info">Names have been drawn, so the name, budget and joining deadline are locked. You can still update the date, description and extra details.</Notice>
        </div>
      )}
      <form onSubmit={submit} className="mt-8 space-y-8" noValidate>
        <EventFields form={form} set={set} errors={errors} mode="edit" locked={locked} signedIn />
        {formError && <Notice tone="error">{formError}</Notice>}
        <div className="flex gap-3 border-t border-frost pt-7">
          <Button type="submit" size="lg" loading={saving}>
            Save changes
          </Button>
          <Button variant="ghost" size="lg" onClick={onDone}>
            Cancel
          </Button>
        </div>
      </form>
    </AppPage>
  )
}

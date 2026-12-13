import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { Link, type LinkProps } from 'react-router'
import { parseLocalDate, type ApiError } from '../lib/api'

/* ---------------------------------------------------------------- buttons */

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'quiet'
type Size = 'sm' | 'md' | 'lg'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-pine-700 text-card hover:bg-pine-800 active:bg-pine-900 shadow-[inset_0_-2px_0_rgb(0_0_0/0.18)]',
  secondary: 'bg-card text-pine-700 ring-1 ring-inset ring-pine-700/20 hover:bg-pine-50 hover:ring-pine-700/30',
  ghost: 'text-pine-700 hover:bg-pine-50',
  danger: 'bg-holly text-card hover:bg-holly-600',
  quiet: 'text-sage hover:text-ink underline-offset-4 hover:underline',
}
const SIZES: Record<Size, string> = {
  sm: 'h-9 px-4 text-sm',
  md: 'h-12 px-6 text-[15px]',
  lg: 'h-14 px-8 text-base',
}

export function buttonClass(variant: Variant = 'primary', size: Size = 'md', extra = ''): string {
  const pad = variant === 'quiet' ? 'px-1 h-auto' : SIZES[size]
  return `inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold tracking-[0.005em] transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50 ${VARIANTS[variant]} ${pad} ${extra}`
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className = '',
  children,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean }) {
  return (
    <button type={type} className={buttonClass(variant, size, className)} disabled={rest.disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading && <Spinner className="size-4" />}
      {children}
    </button>
  )
}

export function ButtonLink({
  variant = 'primary',
  size = 'md',
  className = '',
  ...props
}: LinkProps & { variant?: Variant; size?: Size }) {
  return <Link className={buttonClass(variant, size, className)} {...props} />
}

export function Spinner({ className = 'size-5' }: { className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

/* ------------------------------------------------------------------ forms */

const control =
  'block w-full rounded-xl border border-frost bg-card px-4 text-[16px] text-ink placeholder:text-sage/60 transition-colors focus:border-pine-600 focus:outline-none focus:ring-4 focus:ring-pine-600/10 aria-[invalid=true]:border-holly aria-[invalid=true]:focus:ring-holly/10 disabled:cursor-not-allowed disabled:border-dashed disabled:bg-paper disabled:text-sage'

export function Field({
  label,
  htmlFor,
  hint,
  error,
  optional,
  children,
}: {
  label: string
  htmlFor: string
  hint?: ReactNode
  error?: string
  optional?: boolean
  children: ReactNode
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="flex items-baseline justify-between gap-3 text-[15px] font-medium text-ink">
        {label}
        {optional && <span className="text-[13px] font-normal text-sage">Optional</span>}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} className="text-sm text-holly" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={`${htmlFor}-hint`} className="text-sm text-sage">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

export function Input({ invalid, className = '', ...props }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return (
    <input
      aria-invalid={invalid || undefined}
      aria-describedby={props.id ? (invalid ? `${props.id}-error` : `${props.id}-hint`) : undefined}
      className={`${control} h-12 ${className}`}
      {...props}
    />
  )
}

export function Textarea({ invalid, className = '', ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return (
    <textarea
      aria-invalid={invalid || undefined}
      aria-describedby={props.id ? (invalid ? `${props.id}-error` : `${props.id}-hint`) : undefined}
      className={`${control} min-h-24 py-3 leading-relaxed ${className}`}
      {...props}
    />
  )
}

export function Select({ invalid, className = '', children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <div className="relative">
      <select aria-invalid={invalid || undefined} className={`${control} h-12 appearance-none pr-10 ${className}`} {...props}>
        {children}
      </select>
      <svg className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-sage" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  )
}

export function Checkbox({ label, description, id, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; description?: string; id: string }) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-3">
      <input id={id} type="checkbox" className="mt-1 size-5 shrink-0 rounded-md border-frost accent-pine-700" {...props} />
      <span>
        <span className="block text-[15px] font-medium">{label}</span>
        {description && <span className="block text-sm text-sage">{description}</span>}
      </span>
    </label>
  )
}

/* -------------------------------------------------------------- feedback */

const TONES = {
  info: 'bg-pine-50 text-pine-800 border-pine-100',
  success: 'bg-pine-50 text-pine-800 border-pine-100',
  warning: 'bg-gilt-100 text-[#5b4718] border-[#eadbb4]',
  error: 'bg-holly-50 text-holly-600 border-[#f2cfcb]',
}

export function Notice({
  tone = 'info',
  title,
  children,
  action,
}: {
  tone?: keyof typeof TONES
  title?: string
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className={`rounded-2xl border px-4 py-3.5 text-[15px] ${TONES[tone]}`} role={tone === 'error' ? 'alert' : 'status'}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? 'mt-0.5' : ''}>{children}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

export function PageLoader({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-sage" role="status">
      <Spinner className="size-6 text-pine-600" />
      <span className="text-sm">{label}…</span>
    </div>
  )
}

export function ErrorState({ error, onRetry }: { error: ApiError | Error; onRetry?: () => void }) {
  return (
    <div className="py-16 text-center">
      <h2 className="text-2xl text-pine-800">
        {'status' in error && error.status === 404
          ? 'We couldn’t find that'
          : 'status' in error && error.status === 403
            ? 'This page isn’t for you'
            : 'Something went wrong'}
      </h2>
      <p className="mx-auto mt-2 max-w-sm text-sage">{error.message}</p>
      <div className="mt-6 flex justify-center gap-3">
        {onRetry && (
          <Button variant="secondary" onClick={onRetry}>
            Try again
          </Button>
        )}
        <ButtonLink to="/events" variant="ghost">
          Go to your events
        </ButtonLink>
      </div>
    </div>
  )
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="rounded-3xl border border-dashed border-frost px-6 py-12 text-center">
      <h3 className="text-xl text-pine-800">{title}</h3>
      {body && <p className="mx-auto mt-2 max-w-sm text-[15px] text-sage">{body}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  )
}

/* ---------------------------------------------------------------- avatar */

const AVATAR_TONES = [
  'bg-pine-100 text-pine-800',
  'bg-gilt-100 text-gilt-600',
  'bg-holly-50 text-holly-600',
  'bg-[#e9eef4] text-[#2d4a66]',
]

export function Avatar({ name, src, size = 40, className = '' }: { name: string; src?: string | null; size?: number; className?: string }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')
  const tone = AVATAR_TONES[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_TONES.length]
  const style = { width: size, height: size, fontSize: Math.max(12, size * 0.38) }
  if (src) return <img src={src} alt="" style={style} className={`shrink-0 rounded-full object-cover ring-2 ring-card ${className}`} />
  return (
    <span aria-hidden="true" style={style} className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ring-2 ring-card ${tone} ${className}`}>
      {initials || '?'}
    </span>
  )
}

/* ----------------------------------------------------------------- toasts */

const ToastContext = createContext<(message: string) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const show = useCallback((m: string) => {
    setMessage(m)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMessage(null), 2600)
  }, [])
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
        {message && (
          <div className="animate-fade-up rounded-full bg-pine-900 px-5 py-3 text-sm font-medium text-card shadow-lg shadow-pine-900/20">{message}</div>
        )}
      </div>
    </ToastContext.Provider>
  )
}

export const useToast = () => useContext(ToastContext)

/* ---------------------------------------------------------------- sharing */

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  }
}

export function CopyButton({ text, label = 'Copy link', copied = 'Link copied', variant = 'secondary', size = 'md' }: { text: string; label?: string; copied?: string; variant?: Variant; size?: Size }) {
  const toast = useToast()
  return (
    <Button
      variant={variant}
      size={size}
      onClick={async () => toast((await copyText(text)) ? copied : 'Couldn’t copy. Select the link and copy it manually.')}
    >
      <svg viewBox="0 0 20 20" className="size-4" fill="none" aria-hidden="true">
        <rect x="7" y="7" width="10" height="10" rx="2.5" stroke="currentColor" strokeWidth="1.6" />
        <path d="M13 4.5V4a1.5 1.5 0 0 0-1.5-1.5h-7A1.5 1.5 0 0 0 3 4v7a1.5 1.5 0 0 0 1.5 1.5H5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      {label}
    </Button>
  )
}

export function LinkBox({ url }: { url: string }) {
  return (
    <input
      readOnly
      value={url}
      aria-label="Link"
      onFocus={(e) => e.currentTarget.select()}
      className="block h-12 w-full truncate rounded-xl border border-frost bg-paper px-4 font-medium text-pine-800 focus:outline-none focus:ring-4 focus:ring-pine-600/10"
    />
  )
}

export function ShareActions({ url, message }: { url: string; message: string }) {
  const [canShare, setCanShare] = useState(false)
  useEffect(() => {
    setCanShare(typeof navigator.share === 'function')
  }, [])
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`${message} ${url}`)}`
  return (
    <div className="space-y-3">
      <LinkBox url={url} />
      <div className="flex flex-wrap gap-2 [&>*]:flex-1 sm:[&>*]:flex-none">
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={buttonClass('primary', 'md', 'basis-full sm:basis-auto bg-[#1f7a4d] hover:bg-[#186640]')}>
          <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden="true">
            <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" />
          </svg>
          Share on WhatsApp
        </a>
        <CopyButton text={url} />
        {canShare && (
          <Button variant="ghost" onClick={() => navigator.share({ title: 'Secret Santa', text: message, url }).catch(() => {})}>
            More options
          </Button>
        )}
      </div>
    </div>
  )
}

/* -------------------------------------------------------------- countdown */

export function Countdown({ date, className = '' }: { date: string; className?: string }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(t)
  }, [])
  const target = parseLocalDate(date).getTime()
  const diff = target - now
  if (diff <= 0) {
    const isToday = diff > -86_400_000
    return <p className={`font-display text-2xl text-pine-800 ${className}`}>{isToday ? 'It’s gift day.' : 'The exchange has happened.'}</p>
  }
  const days = Math.floor(diff / 86_400_000)
  const hours = Math.floor((diff % 86_400_000) / 3_600_000)
  const minutes = Math.floor((diff % 3_600_000) / 60_000)
  const units: [number, string][] = [
    [days, days === 1 ? 'day' : 'days'],
    [hours, hours === 1 ? 'hour' : 'hours'],
    [minutes, minutes === 1 ? 'minute' : 'minutes'],
  ]
  return (
    <div className={`flex items-end gap-5 ${className}`} role="timer" aria-label={`${days} days, ${hours} hours and ${minutes} minutes to go`}>
      {units.map(([n, label]) => (
        <div key={label}>
          <div className="text-[2.25rem] font-semibold leading-none tracking-tight tabular-nums text-pine-800">{n}</div>
          <div className="mt-1 text-[13px] text-sage">{label}</div>
        </div>
      ))}
    </div>
  )
}

/* ----------------------------------------------------------------- dialog */

export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[min(92vw,440px)] rounded-3xl bg-card p-0 text-ink shadow-2xl shadow-pine-900/20"
    >
      <div className="p-6">
        <h2 className="text-2xl text-pine-800">{title}</h2>
        <div className="mt-3">{children}</div>
      </div>
    </dialog>
  )
}

/* --------------------------------------------------------------- sections */

export function Section({ title, description, action, children, id }: { title: string; description?: string; action?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="border-t border-frost pt-7">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-[1.375rem] text-pine-800">{title}</h2>
          {description && <p className="mt-1 text-[15px] text-sage">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

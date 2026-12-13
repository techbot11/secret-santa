import { z } from 'zod'
import { HttpError, UUID_RE } from './http'

/** Parses input or throws a 400 with the first message and a per-field map for forms. */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data)
  if (!result.success) {
    const fields: Record<string, string> = {}
    for (const issue of result.error.issues) {
      const key = issue.path.length ? String(issue.path[0]) : '_'
      if (!fields[key]) fields[key] = issue.message
    }
    throw new HttpError(400, result.error.issues[0]?.message ?? 'Please check the form and try again.', { fields })
  }
  return result.data
}

const requiredText = (label: string, max: number) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must be ${max} characters or fewer`)

const optionalText = (label: string, max: number) =>
  z
    .string({ error: `${label} must be text` })
    .trim()
    .max(max, `${label} must be ${max} characters or fewer`)
    .nullish()
    .transform((v) => (v ? v : null))

const isoDate = (label: string) =>
  z
    .string({ error: `${label} is required` })
    .regex(/^\d{4}-\d{2}-\d{2}$/, `${label} must be a valid date`)
    .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), `${label} must be a valid date`)

const amount = (label: string) =>
  z
    .number({ error: (issue) => (issue.input === undefined || issue.input === null ? `${label} is required` : `${label} must be a number`) })
    .int(`${label} must be a whole number`)
    .min(1, `${label} must be at least 1`)
    .max(10_000_000, `${label} is too large`)

const optionalAmount = (label: string) =>
  amount(label)
    .nullish()
    .transform((v) => v ?? null)

const uuid = (label: string) => z.string({ error: `${label} is required` }).regex(UUID_RE, `${label} is invalid`)

export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'SGD', 'AED'] as const

export const emailSchema = z
  .string({ error: 'Email is required' })
  .trim()
  .toLowerCase()
  .max(254, 'Email is too long')
  .pipe(z.email('Enter a valid email address'))

const eventShape = {
  name: requiredText('Event name', 80),
  description: requiredText('Description', 600),
  organizerName: requiredText('Organizer name', 60),
  exchangeDate: isoDate('Gift exchange date'),
  joinDeadline: isoDate('Joining deadline'),
  currency: z.enum(CURRENCIES, { error: 'Choose a currency' }),
  budget: amount('Gift budget'),
  budgetMin: optionalAmount('Minimum budget'),
  budgetMax: optionalAmount('Maximum budget'),
  location: optionalText('Location', 200),
  rules: optionalText('Rules', 1000),
  welcomeMessage: optionalText('Welcome message', 500),
}

export const createEventSchema = z.object({
  ...eventShape,
  currency: eventShape.currency.default('INR'),
  timezone: z.string().max(64).optional(),
  takingPart: z.boolean().optional().default(true),
  email: emailSchema.optional(),
})

export const updateEventSchema = z.object(eventShape).partial()

export function checkEventRules(
  v: { exchangeDate: string; joinDeadline: string; budgetMin: number | null; budgetMax: number | null },
  today: string,
  opts: { checkPast: boolean },
): void {
  const fields: Record<string, string> = {}
  if (v.joinDeadline > v.exchangeDate) fields.joinDeadline = 'The joining deadline must be on or before the gift exchange date'
  if (opts.checkPast && v.exchangeDate < today) fields.exchangeDate = 'The gift exchange date can’t be in the past'
  if (opts.checkPast && v.joinDeadline < today && !fields.joinDeadline) fields.joinDeadline = 'The joining deadline can’t be in the past'
  if (v.budgetMin != null && v.budgetMax != null && v.budgetMin > v.budgetMax) {
    fields.budgetMin = 'The minimum budget can’t be more than the maximum'
  }
  const messages = Object.values(fields)
  if (messages.length) throw new HttpError(400, messages[0], { fields })
}

export const avatarSchema = z
  .string()
  .max(300_000, 'That picture is too large. Try a smaller one.')
  .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, 'Profile pictures must be JPEG, PNG or WebP images')

export const joinSchema = z.object({
  name: requiredText('Your name', 60),
  email: emailSchema.optional(),
  avatar: avatarSchema.nullish().transform((v) => v ?? null),
})

export const wishlistSchema = z.object({
  interests: optionalText('Interests and hobbies', 500),
  colors: optionalText('Favourite colours', 200),
  sizes: optionalText('Sizes', 200),
  dislikes: optionalText('Things to avoid', 500),
  notes: optionalText('Notes', 1000),
})

export function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

const httpUrl = z
  .string({ error: 'Link must be text' })
  .trim()
  .max(2000, 'Link is too long')
  .nullish()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || isHttpUrl(v), 'Links must start with http:// or https://')

export const itemSchema = z.object({
  title: requiredText('Gift idea', 120),
  url: httpUrl,
  description: optionalText('Description', 500),
  price: optionalText('Price', 40),
})
export const itemPatchSchema = itemSchema.partial()

export const exclusionSchema = z.object({
  giverId: uuid('Participant'),
  recipientId: uuid('Participant'),
  mutual: z.boolean().optional().default(true),
})

export const announcementSchema = z.object({ body: requiredText('Announcement', 1000) })
export const nameSchema = z.object({ name: requiredText('Name', 60) })
export const redrawSchema = z.object({ confirmName: z.string({ error: 'Type the event name to confirm' }) })

import { useMemo, useState, type FormEvent } from 'react'
import { useParams } from 'react-router'
import { AppPage, BackLink } from '../components/layout'
import { Avatar, Button, Checkbox, Dialog, ErrorState, Field, Notice, PageLoader, Section, Select, ShareActions, useToast } from '../components/ui'
import { api, ApiError, inviteUrl, useApi, type EventDetail, type Participant } from '../lib/api'

export function Participants() {
  const { id } = useParams()
  const { data, error, loading, reload } = useApi<EventDetail>(`/events/${id}`)
  const toast = useToast()
  const [removing, setRemoving] = useState<Participant | null>(null)
  const [removeBusy, setRemoveBusy] = useState(false)
  const [giver, setGiver] = useState('')
  const [excluded, setExcluded] = useState('')
  const [mutual, setMutual] = useState(true)
  const [adding, setAdding] = useState(false)
  const [ruleError, setRuleError] = useState('')

  const rules = useMemo(() => {
    if (!data?.exclusions) return []
    const seen = new Set<string>()
    const out: { id: string; a: string; b: string; mutual: boolean }[] = []
    for (const x of data.exclusions) {
      if (seen.has(x.id)) continue
      const reverse = data.exclusions.find((y) => y.giverId === x.excludedId && y.excludedId === x.giverId)
      seen.add(x.id)
      if (reverse) seen.add(reverse.id)
      out.push({ id: x.id, a: x.giverId, b: x.excludedId, mutual: Boolean(reverse) })
    }
    return out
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
        <ErrorState error={error ?? new Error('Not found')} onRetry={reload} />
      </AppPage>
    )
  if (!data.role.isOrganizer)
    return (
      <AppPage>
        <ErrorState error={new ApiError(403, 'Only the organizer can manage people for this event.')} />
      </AppPage>
    )

  const { event, participants } = data
  const open = event.status === 'open'
  const nameOf = (pid: string) => participants.find((p) => p.id === pid)?.name ?? 'Someone'

  async function remove() {
    if (!removing) return
    setRemoveBusy(true)
    try {
      await api(`/events/${event.id}/participants/${removing.id}`, { method: 'DELETE' })
      toast(`${removing.name} was removed`)
      setRemoving(null)
      void reload()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Something went wrong.')
    } finally {
      setRemoveBusy(false)
    }
  }

  async function addRule(e: FormEvent) {
    e.preventDefault()
    setRuleError('')
    if (!giver || !excluded) return setRuleError('Choose two people.')
    if (giver === excluded) return setRuleError('Choose two different people.')
    setAdding(true)
    try {
      await api(`/events/${event.id}/exclusions`, { body: { giverId: giver, recipientId: excluded, mutual } })
      setGiver('')
      setExcluded('')
      toast('Rule added')
      void reload()
    } catch (err) {
      setRuleError(err instanceof ApiError ? err.message : 'Something went wrong.')
    } finally {
      setAdding(false)
    }
  }

  async function removeRule(ruleId: string) {
    try {
      await api(`/events/${event.id}/exclusions/${ruleId}`, { method: 'DELETE' })
      void reload()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Something went wrong.')
    }
  }

  return (
    <AppPage>
      <BackLink to={`/e/${event.id}`}>{event.name}</BackLink>
      <h1 className="mt-3 text-[2.25rem] text-pine-800">People and exclusions</h1>
      {!open && (
        <div className="mt-5">
          <Notice tone="info">Names have been drawn, so the group and its rules are locked.</Notice>
        </div>
      )}

      <div className="mt-8 space-y-10">
        <Section
          title="Participants"
          description={`${participants.length} ${participants.length === 1 ? 'person' : 'people'}.${open ? ' Remove anyone who joined by mistake — they can rejoin with the link before the draw.' : ''}`}
        >
          <ul className="divide-y divide-frost border-y border-frost">
            {participants.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-3">
                <Avatar name={p.name} src={p.avatar} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {p.name}
                    {p.isMe && <span className="font-normal text-sage"> (you)</span>}
                  </p>
                  <p className="truncate text-sm text-sage">{p.email}</p>
                </div>
                {open && (
                  <Button variant="ghost" size="sm" className="!text-holly hover:!bg-holly-50" onClick={() => setRemoving(p)} aria-label={`Remove ${p.name}`}>
                    Remove
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {open && event.joinOpen && (
            <details className="mt-5">
              <summary className="text-[15px] font-semibold text-pine-700 underline-offset-4 hover:underline">Invite more people</summary>
              <div className="mt-4">
                <ShareActions url={inviteUrl(event.inviteCode!)} message={`You’re invited to “${event.name}”, a Secret Santa gift exchange! Join here:`} />
              </div>
            </details>
          )}
        </Section>

        <Section title="Exclusions" description="Stop certain people drawing each other — partners, housemates, or whoever had each other last year.">
          {rules.length > 0 ? (
            <ul className="mb-6 divide-y divide-frost border-y border-frost">
              {rules.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-3 text-[15px]">
                  <span>
                    {r.mutual ? (
                      <>
                        <strong className="font-semibold">{nameOf(r.a)}</strong> and <strong className="font-semibold">{nameOf(r.b)}</strong> won’t draw each other
                      </>
                    ) : (
                      <>
                        <strong className="font-semibold">{nameOf(r.a)}</strong> won’t draw <strong className="font-semibold">{nameOf(r.b)}</strong>
                      </>
                    )}
                  </span>
                  {open && (
                    <Button variant="ghost" size="sm" onClick={() => removeRule(r.id)}>
                      Remove
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-6 text-[15px] text-sage">No exclusions. Anyone can draw anyone except themselves.</p>
          )}

          {open && participants.length >= 2 && (
            <form onSubmit={addRule} className="space-y-4 rounded-3xl border border-frost bg-card p-5" noValidate>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="This person" htmlFor="giver">
                  <Select id="giver" value={giver} onChange={(e) => setGiver(e.target.value)}>
                    <option value="">Choose…</option>
                    {participants.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Shouldn’t draw" htmlFor="excluded">
                  <Select id="excluded" value={excluded} onChange={(e) => setExcluded(e.target.value)}>
                    <option value="">Choose…</option>
                    {participants
                      .filter((p) => p.id !== giver)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </Select>
                </Field>
              </div>
              <Checkbox id="mutual" label="Both ways" description="Recommended for couples: neither draws the other." checked={mutual} onChange={(e) => setMutual(e.target.checked)} />
              {ruleError && <p className="text-sm text-holly">{ruleError}</p>}
              <Button type="submit" variant="secondary" loading={adding}>
                Add exclusion
              </Button>
            </form>
          )}
        </Section>
      </div>

      <Dialog open={Boolean(removing)} onClose={() => setRemoving(null)} title={`Remove ${removing?.name ?? ''}?`}>
        <p className="text-[15px] leading-relaxed text-sage">They’ll be taken out of the exchange and their wishlist deleted. They can rejoin with the invitation link before names are drawn.</p>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={() => setRemoving(null)}>
            Cancel
          </Button>
          <Button variant="danger" loading={removeBusy} onClick={remove}>
            Remove
          </Button>
        </div>
      </Dialog>
    </AppPage>
  )
}

import { PencilSimpleIcon, PlusIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { useApp } from '../app/ctx'
import { cleanName, dayOf, daysText, eventError, eventsOf, isOn, putEvent, sameEvent, type LeadEvent } from '../core/events'
import { LinkStore } from '../core/link'
import { Button, Field, Notice, Panel, PanelBody } from '../ui/kit'
import { ScriptSteps } from './Messages'

const message = (e: unknown) => (e instanceof Error ? e.message : 'Could not save the event. Try again.')

/** Name and days of one event. `now` is set when leads are about to be scanned there, so it cannot have ended. */
function EventForm({ initial, now, lockName, submit, onSave, children }: {
  initial: LeadEvent; now?: boolean; lockName?: boolean; submit: string; onSave: (e: LeadEvent) => Promise<void>; children?: React.ReactNode
}) {
  const [e, setE] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<LeadEvent>) => { setError(''); setE({ ...e, ...patch }) }
  async function save() {
    const no = eventError(e, now ? dayOf() : '')
    if (no) return setError(no)
    setBusy(true)
    try { await onSave({ ...e, name: cleanName(e.name) }) } catch (x) { setError(message(x)) } finally { setBusy(false) }
  }
  return (
    <form className="grid gap-5" noValidate onSubmit={(x) => { x.preventDefault(); void save() }}>
      <Field label="Event name" placeholder="GITEX 2026, Dubai" autoComplete="off" maxLength={80} value={e.name} disabled={lockName} onChange={(x) => set({ name: x.target.value })}
        hint={lockName ? 'Leads are saved under this name, so it cannot change.' : 'Add the city, so local phone numbers are read correctly.'} />
      <div className="grid grid-cols-1 gap-5 min-[380px]:grid-cols-2">
        {/* Moving the first day past the last one moves the last one too. */}
        <Field label="First day" type="date" value={e.start} onChange={(x) => set({ start: x.target.value, end: e.end < x.target.value ? x.target.value : e.end })} />
        <Field label="Last day" type="date" min={e.start} value={e.end} onChange={(x) => set({ end: x.target.value })} />
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex flex-wrap gap-3"><Button type="submit" busy={busy}>{submit}</Button>{children}</div>
    </form>
  )
}

/** Asked when the app opens and no event is running. Also opened from Scan to change the event. */
export function EventAsk() {
  const { profile, event, asking, pickEvent, saveEvents, setTab, stopAsking } = useApp()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const today = dayOf()
  // Running and coming events first, then the ones that ended last.
  const known = [...profile.events].sort((a, b) => Number(b.end >= today) - Number(a.end >= today) || (a.end >= today ? a.start.localeCompare(b.start) : b.end.localeCompare(a.end))).slice(0, 3)

  async function use(e: LeadEvent) {
    setError(''); setBusy(e.name)
    try {
      if (e.end < today) await saveEvents((all) => putEvent(all, { ...e, end: today }))
      pickEvent(e.name)
    } catch (x) { setError(message(x)) } finally { setBusy('') }
  }

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="font-display text-3xl font-extrabold tracking-[-0.02em]">Which event are you at?</h1>
      <p className="mb-7 mt-1 text-ink-2">Leads are saved under it, and your follow-ups mention it.</p>
      {!!known.length && (
        <section className="mb-8" aria-label="Your events">
          <ul className="divide-y divide-line border-y border-line">
            {known.map((e) => {
              const ended = e.end < today
              const current = event?.name === e.name
              return (
                <li key={e.name} className="flex items-center gap-3 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold wrap-anywhere">{e.name}</span>
                    <span className="block text-sm text-ink-2">{ended ? 'Ended, ' : ''}{daysText(e)}</span>
                  </span>
                  {current ? <span className="px-3 text-sm font-bold text-ink-2">In use</span>
                    : <Button variant="ghost" busy={busy === e.name} disabled={!!busy} aria-label={`${ended ? 'Extend to today' : 'Use'}: ${e.name}`} onClick={() => void use(e)}>{ended ? 'Extend to today' : 'Use'}</Button>}
                </li>
              )
            })}
          </ul>
          {error && <div className="mt-3"><Notice tone="error">{error}</Notice></div>}
        </section>
      )}
      {!!known.length && <h2 className="mb-4 font-display text-lg font-extrabold">New event</h2>}
      <EventForm now submit="Start scanning" initial={{ name: known.length ? '' : profile.event, start: today, end: today }}
        onSave={async (e) => { await saveEvents((all) => putEvent(all, e)); pickEvent(e.name) }}>
        {asking === 'change'
          ? <><Button type="button" variant="quiet" onClick={stopAsking}>Cancel</Button>{event && <Button type="button" variant="quiet" onClick={() => pickEvent('')}>Scan without an event</Button>}</>
          : <Button type="button" variant="quiet" onClick={() => { pickEvent(''); setTab('leads'); scrollTo(0, 0) }}>Skip, just looking</Button>}
      </EventForm>
    </div>
  )
}

/** All events, in Settings. Saved straight away, unlike the rest of Settings. */
export function EventList() {
  const { profile, leads, saveEvents, store } = useApp()
  const [editing, setEditing] = useState<string | null>(null) // an event's name, or '' for a new one
  const [error, setError] = useState('')
  const today = dayOf()
  const count = (name: string) => leads.filter((l) => eventsOf(l.event).some((n) => sameEvent(n, name))).length
  const remove = async (name: string) => {
    setError('')
    try { await saveEvents((all) => all.filter((x) => !sameEvent(x.name, name))); setEditing(null) } catch (x) { setError(message(x)) }
  }
  return (
    <div className="grid gap-4">
      <Panel>
      {profile.events.length ? (
        <ul className="divide-y divide-line">
          {[...profile.events].sort((a, b) => b.start.localeCompare(a.start)).map((e) => {
            const n = count(e.name)
            return (
              <li key={e.name} className="px-4 py-3 sm:px-5">
                {editing === e.name ? (
                  <div className="py-2">
                    <EventForm initial={e} lockName={n > 0} submit="Save event" onSave={async (x) => { await saveEvents((all) => putEvent(all, x, e.name)); setEditing(null) }}>
                      <Button type="button" variant="quiet" onClick={() => setEditing(null)}>Cancel</Button>
                      {!n && <Button type="button" variant="danger" onClick={() => void remove(e.name)}>Remove</Button>}
                    </EventForm>
                  </div>
                ) : (
                  <div className="flex items-center gap-3">
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold wrap-anywhere">{e.name}</span>
                      <span className="block text-sm text-ink-2">{daysText(e)}{isOn(e, today) ? ', on now' : ''}</span>
                    </span>
                    <span className="tabular shrink-0 text-sm text-ink-2">{n} {n === 1 ? 'lead' : 'leads'}</span>
                    <Button variant="quiet" className="px-3" aria-label={`Edit ${e.name}`} icon={<PencilSimpleIcon size={20} />} onClick={() => { setError(''); setEditing(e.name) }} />
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      ) : editing === null && <p className="p-4 text-left text-ink-2 sm:p-5">No events yet. Add one and new scans are saved under it while it runs.</p>}
      {editing === '' && <PanelBody>
        <EventForm submit="Add event" initial={{ name: '', start: today, end: today }} onSave={async (e) => { await saveEvents((all) => putEvent(all, e)); setEditing(null) }}>
            <Button type="button" variant="quiet" onClick={() => setEditing(null)}>Cancel</Button>
          </EventForm>
      </PanelBody>}
      </Panel>
      {error && <Notice tone="error">{error}</Notice>}
      {editing !== '' && <div><Button variant="ghost" icon={<PlusIcon size={18} />} onClick={() => { setError(''); setEditing('') }}>Add event</Button></div>}
      {store.url && <p className="text-left text-sm text-ink-3">Each event gets its own tab in your sheet once it has a lead. Those tabs update by themselves, so change leads here or in the main tab.</p>}
      {store instanceof LinkStore && !store.eventTabs && <ScriptSteps old why="Your sheet’s script is from before event tabs. Leads are still saved with their event. To get the tabs, update it once, on a computer:" />}
    </div>
  )
}

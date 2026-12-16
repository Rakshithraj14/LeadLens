import { z } from 'zod'

/** Where leads are met. Days are local dates as YYYY-MM-DD, so they compare as text. The name is also how a lead refers to its event. */
export const LeadEvent = z.object({ name: z.string().min(1), start: z.string(), end: z.string() })
export type LeadEvent = z.infer<typeof LeadEvent>

/** What this device chose, and on which day. An empty name means "no event today". */
export interface Pick { name: string; day: string }

export const dayOf = (ms = Date.now()) => new Date(ms).toLocaleDateString('sv-SE')
export const sameEvent = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
export const isOn = (e: LeadEvent, today: string) => e.start <= today && today <= e.end

/** The event new scans belong to: the one chosen here, for that day or while it runs, otherwise the one running today. */
export function currentEvent(events: LeadEvent[], today: string, pick: Pick | null): LeadEvent | undefined {
  if (pick?.day === today && !pick.name) return undefined
  const chosen = pick?.name ? events.find((e) => sameEvent(e.name, pick.name)) : undefined
  if (chosen && (pick!.day === today || isOn(chosen, today))) return chosen
  return events.filter((e) => isOn(e, today)).at(-1)
}
/** Ask which event it is, unless one is known or the user skipped it today. */
export const shouldAsk = (events: LeadEvent[], today: string, pick: Pick | null) =>
  !currentEvent(events, today, pick) && !(pick?.day === today && !pick.name)

/** A semicolon separates the events on a lead, so a name cannot have one. */
export const cleanName = (s: string) => s.replace(/;/g, ',').replace(/\s+/g, ' ').trim().slice(0, 80)

export function eventError(e: LeadEvent, earliestEnd = ''): string {
  if (!cleanName(e.name)) return 'Enter the event name.'
  if (!e.start || !e.end) return 'Choose the first and last day.'
  if (e.end < e.start) return 'The last day is before the first day.'
  return e.end < earliestEnd ? 'The last day has already passed.' : ''
}

/** Add an event, or give the one with this name its new days. `was` is its old name when it is being renamed. */
export function putEvent(events: LeadEvent[], e: LeadEvent, was = e.name): LeadEvent[] {
  const next = { ...e, name: cleanName(e.name) }
  return [...events.filter((x) => !sameEvent(x.name, was) && !sameEvent(x.name, next.name)), next]
}

const fmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
export const daysText = (e: LeadEvent) => {
  const [a, b] = [new Date(e.start + 'T12:00'), new Date(e.end + 'T12:00')]
  return Number.isNaN(+a) || Number.isNaN(+b) || b < a ? '' : fmt.formatRange(a, b)
}

/* ---------------------------------------------------------------- the events on a lead: "GITEX 2026; Web Summit 2026", oldest first */

export const eventsOf = (s: string) => s.split(';').map((x) => x.trim()).filter(Boolean)
export const lastEvent = (s: string) => eventsOf(s).at(-1) ?? ''
export const addEvents = (old: string, more: string) =>
  [...eventsOf(old), ...eventsOf(more).filter((n) => !eventsOf(old).some((o) => sameEvent(o, n)))].join('; ')

/* ---------------------------------------------------------------- an event's own tab in the sheet */

const OWN_TABS = ['leads', 'settings', 'leadlens', 'leadlens settings']
export function tabTitle(name: string) {
  const t = name.replace(/[[\]*?:/\\]/g, ' ').replace(/\s+/g, ' ').replace(/^[' ]+|[' ]+$/g, '') || 'Event'
  return OWN_TABS.includes(t.toLowerCase()) ? `${t} event` : t
}

const letter = (n: number): string => (n > 25 ? letter(Math.floor(n / 26) - 1) : '') + String.fromCharCode(65 + (n % 26))

/**
 * Shows the header and every lead of one event, and follows the Leads tab by itself.
 * Semicolons separate arguments in every sheet language. Keep in step with views_ in connector.gs.
 */
export function viewFormula(name: string, header: string[]) {
  const c = letter(header.indexOf('Event'))
  return `=FILTER(Leads!A:${letter(header.length - 1)};ISNUMBER(FIND("; ${name.replace(/"/g, '""')};";"; "&Leads!${c}:${c}&";"))+(ROW(Leads!A:A)=1))`
}

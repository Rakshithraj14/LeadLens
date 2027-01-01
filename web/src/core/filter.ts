import { dayOf, eventsOf, sameEvent } from './events'
import type { Lead } from './lead'
import { mailTo } from './mail'

/** What the Leads page is narrowed to. An empty value means "any". Days are local, as YYYY-MM-DD. */
export interface Filters {
  date: '' | 'today' | 'week' | 'month' | 'range'
  from: string
  to: string
  event: string // NO_EVENT: leads without one
  contact: '' | 'todo' | 'done' | 'nomail'
  name: string
  company: string
  email: string
  job: string
  place: string
  by: string
}
export const NO_EVENT = ' ' // an event name is never only a space
export const NO_FILTERS: Filters = { date: '', from: '', to: '', event: '', contact: '', name: '', company: '', email: '', job: '', place: '', by: '' }

export const DATES = { today: 'Today', week: 'Last 7 days', month: 'Last 30 days', range: 'Choose days' }
export const CONTACTS = { todo: 'Not contacted', done: 'Contacted', nomail: 'No email address' }
const BACK = { today: 0, week: 6, month: 29 }

/** First and last day to show, '' when open. Days picked the wrong way round are swapped. */
export function daysOf(f: Filters, now: number): [string, string] {
  if (!f.date) return ['', '']
  if (f.date === 'range') return f.from && f.to && f.to < f.from ? [f.to, f.from] : [f.from, f.to]
  const d = new Date(now)
  d.setDate(d.getDate() - BACK[f.date])
  return [dayOf(+d), '']
}

const has = (text: string, typed: string) => {
  const t = text.toLowerCase()
  return typed.toLowerCase().split(/\s+/).every((w) => t.includes(w))
}

export function matches(l: Lead, f: Filters, now: number): boolean {
  const [from, to] = daysOf(f, now)
  const day = dayOf(l.createdAt)
  const contacted = !!(l.emailed || l.messaged)
  return (!from || day >= from) && (!to || day <= to)
    && (!f.event || (f.event === NO_EVENT ? !l.event : eventsOf(l.event).some((e) => sameEvent(e, f.event))))
    && (!f.contact || (f.contact === 'nomail' ? !mailTo(l.email) : contacted === (f.contact === 'done')))
    && has(l.name, f.name) && has(l.company, f.company) && has(l.email, f.email) && has(l.job_title, f.job) && has(l.city_country, f.place)
    && (!f.by || l.by === f.by)
}

const fmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const show = (day: string) => fmt.format(new Date(day + 'T12:00'))

/** Each filter in use: how to say it, and what removes it. */
export function inUse(f: Filters, now: number): { key: string; text: string; off: Partial<Filters> }[] {
  const [from, to] = daysOf(f, now)
  const date = f.date !== 'range' ? f.date && DATES[f.date]
    : from && to ? (from === to ? show(from) : `${show(from)} to ${show(to)}`) : from ? `From ${show(from)}` : to ? `Until ${show(to)}` : ''
  const typed = (key: 'name' | 'company' | 'email' | 'job' | 'place', label: string) => ({ key, text: f[key].trim() && `${label}: ${f[key].trim()}`, off: { [key]: '' } })
  return [
    { key: 'date', text: date, off: { date: '', from: '', to: '' } as Partial<Filters> },
    { key: 'event', text: f.event === NO_EVENT ? 'No event' : f.event, off: { event: '' } },
    { key: 'contact', text: f.contact && CONTACTS[f.contact], off: { contact: '' } as Partial<Filters> },
    typed('name', 'Name'), typed('company', 'Company'), typed('email', 'Email'), typed('job', 'Job title'), typed('place', 'Place'),
    { key: 'by', text: f.by && `Scanned by ${f.by}`, off: { by: '' } },
  ].filter((x) => x.text)
}

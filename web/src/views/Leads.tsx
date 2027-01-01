import { CameraIcon, CheckIcon, EnvelopeSimpleIcon, FunnelSimpleIcon, MagnifyingGlassIcon, SortDescendingIcon, XIcon } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { useApp } from '../app/ctx'
import { eventsOf } from '../core/events'
import { CONTACTS, DATES, NO_EVENT, NO_FILTERS, inUse, matches, type Filters } from '../core/filter'
import type { Lead, Temp } from '../core/lead'
import { fillMail, gmailLink, mailTo, pickMail } from '../core/mail'
import { fmtDate } from '../core/store'
import { Button, Field, FitRing, Notice, TEMP_VAR, ago } from '../ui/kit'

const FILTERS: (Temp | 'All')[] = ['All', 'Hot', 'Warm', 'Cold', 'Unscored', 'Needs review']
type Sort = 'fit' | 'new'

function useNow(ms = 60_000) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t) }, [ms])
  return now
}

const haystack = (l: Lead) => [l.name, l.company, l.job_title, l.email, l.city_country, l.industry, l.event, l.notes].join(' ').toLowerCase()

export function LeadsView() {
  const { leads: all, loading, setOpen, setTab, open, profile, me, saveLead } = useApp()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Temp | 'All'>('All')
  const [f, setF] = useState(NO_FILTERS)
  const [filtering, setFiltering] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  const [sort, setSort] = useState<Sort>('fit')
  const dq = useDeferredValue(q)
  const now = useNow()
  const df = useDeferredValue(f)
  const used = inUse(f, now)
  const leads = useMemo(() => all.filter((l) => matches(l, df, now)), [all, df, now])
  const narrowed = !!used.length || !!q.trim() || filter !== 'All'
  const clear = () => { setF(NO_FILTERS); setQ(''); setFilter('All') }

  const counts = useMemo(() => {
    const c: Record<string, number> = { All: leads.length }
    for (const l of leads) c[l.temp] = (c[l.temp] ?? 0) + 1
    return c
  }, [leads])

  const shown = useMemo(() => {
    const words = dq.toLowerCase().split(/\s+/).filter(Boolean)
    return leads
      .filter((l) => filter === 'All' || l.temp === filter)
      .filter((l) => words.every((w) => haystack(l).includes(w)))
      .sort((a, b) => (sort === 'fit' ? b.fit - a.fit || b.createdAt - a.createdAt : b.createdAt - a.createdAt))
  }, [leads, filter, dq, sort])

  // Gmail opens with the lead's message filled in, and the lead is marked as emailed, as it is from the lead itself.
  const [mailed, setMailed] = useState<{ id: string; who: string; before: string; auto: boolean; error?: string } | null>(null)
  async function handOver(l: Lead) {
    const m = { id: l.id, who: l.name || l.company || l.email, before: l.emailed, auto: !!l.auto_mail }
    setMailed(m)
    try { await saveLead({ ...l, emailed: fmtDate(Date.now()) }) }
    catch (e) { setMailed({ ...m, error: e instanceof Error ? e.message : 'Try again.' }) }
  }
  async function notSent() {
    const l = mailed && all.find((x) => x.id === mailed.id)
    if (!mailed || !l) return setMailed(null)
    try { await saveLead({ ...l, emailed: mailed.before }); setMailed(null) }
    catch (e) { setMailed({ ...mailed, error: e instanceof Error ? e.message : 'Try again.' }) }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-5 flex items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-[-0.02em]">Leads</h1>
          <p className="text-ink-2" role="status">{narrowed ? `Showing ${shown.length} of ${all.length}.` : counts.Hot ? `${counts.Hot} hot ${counts.Hot === 1 ? 'lead' : 'leads'} to follow up first.` : `${leads.length} saved.`}</p>
        </div>
        <button onClick={() => setSort(sort === 'fit' ? 'new' : 'fit')} className="-mr-3 flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-ink-2 hover:bg-sunken hover:text-ink">
          <SortDescendingIcon size={18} /> {sort === 'fit' ? 'Best fit first' : 'Newest first'}
        </button>
      </div>
      <div className="flex gap-2">
        <label className="relative block min-w-0 flex-1">
          <span className="sr-only">Search leads</span>
          <MagnifyingGlassIcon size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-3" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search leads"
            className="w-full rounded-xl border border-line bg-surface py-3 pl-12 pr-4 outline-none focus:border-accent" />
        </label>
        <button ref={toggle} aria-expanded={filtering} aria-controls="lead-filters" onClick={() => setFiltering(!filtering)}
          className={`flex min-h-12 shrink-0 items-center gap-2 rounded-xl border px-4 font-bold transition ${filtering || used.length ? 'border-accent text-ink' : 'border-line text-ink-2 hover:text-ink'} ${filtering ? 'bg-sunken' : 'bg-surface'}`}>
          <FunnelSimpleIcon size={20} /> Filters
          {!!used.length && <span className="tabular grid size-6 place-items-center rounded-full bg-accent text-sm text-accent-ink"><span className="sr-only">in use: </span>{used.length}</span>}
        </button>
      </div>
      {filtering && (
        <FilterPanel f={f} set={(x) => setF({ ...f, ...x })} leads={all} count={shown.length}
          done={() => { setFiltering(false); toggle.current?.focus() }} />
      )}
      {!!used.length && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {used.map((x) => (
            <button key={x.key} onClick={() => setF({ ...f, ...x.off })} aria-label={`Remove filter ${x.text}`}
              className="flex min-h-11 max-w-full items-center gap-2 rounded-xl bg-sunken px-3 text-sm font-bold hover:text-accent">
              <span className="truncate">{x.text}</span> <XIcon size={14} weight="bold" className="shrink-0" />
            </button>
          ))}
          <button onClick={() => setF(NO_FILTERS)} className="min-h-11 px-2 text-sm font-bold text-ink-2 underline underline-offset-4 hover:text-ink">Clear filters</button>
        </div>
      )}
      <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1" role="radiogroup" aria-label="Filter by temperature">
        {FILTERS.filter((f) => f === 'All' || f === filter || counts[f]).map((f) => (
          <button key={f} role="radio" aria-checked={filter === f} onClick={() => setFilter(f)}
            className={`flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-bold transition ${filter === f ? 'border-accent bg-accent text-accent-ink' : 'border-line text-ink-2 hover:text-ink'}`}>
            {f !== 'All' && filter !== f && <span className="size-2 rounded-full" style={{ background: TEMP_VAR[f] }} />}
            {f} <span className="tabular opacity-75">{counts[f] ?? 0}</span>
          </button>
        ))}
      </div>

      {loading && !all.length ? (
        <ul className="mt-5 grid gap-2" aria-label="Loading leads">
          {[0, 1, 2, 3].map((i) => <li key={i} className="h-20 animate-pulse rounded-2xl bg-sunken" />)}
        </ul>
      ) : !all.length ? (
        <div className="mt-10 rounded-3xl border border-dashed border-line p-10 text-center">
          <p className="font-display text-2xl font-extrabold">No leads yet</p>
          <p className="mx-auto mt-2 max-w-[40ch] text-ink-2">Scan the first business card you collect. It will appear here with its score.</p>
          <Button className="mt-6" icon={<CameraIcon size={20} weight="fill" />} onClick={() => setTab('scan')}>Scan a card</Button>
        </div>
      ) : !shown.length ? (
        <div className="mt-10 text-center">
          <p className="text-ink-2">No leads match this search and these filters.</p>
          <Button variant="ghost" className="mt-4" onClick={clear}>Show all leads</Button>
        </div>
      ) : (
        <ul className="mt-5 grid grid-cols-1 gap-2">
          {shown.map((l) => (
            <li key={l.id} className="relative">
              {open === l.id ? <div className="h-[84px] rounded-2xl bg-sunken" /> : (
                <motion.button layoutId={'lead-' + l.id} data-lead={l.id} onClick={() => setOpen(l.id)}
                  className="flex w-full items-center gap-3 rounded-2xl bg-surface p-3 pr-16 sm:gap-4 sm:pr-18 text-left transition-colors hover:bg-sunken">
                  <FitRing fit={l.fit} temp={l.temp} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{l.name || l.company || 'Unread photo'}</span>
                    <span className="block truncate text-sm text-ink-2">
                      {/* A phone has room for the company or a long job title, not both. */}
                      <span className="sm:hidden">{(l.name && l.company) || l.job_title || l.why}</span>
                      <span className="max-sm:hidden">{[l.job_title, l.company].filter(Boolean).join(' at ')}</span>
                    </span>
                    <span className="hidden truncate text-sm text-ink-3 sm:block">{l.why}</span>
                  </span>
                  <span className="shrink-0 text-right text-sm">
                    <span className="block font-bold" style={{ color: TEMP_VAR[l.temp] }}>{l.temp}</span>
                    {l.emailed || l.messaged
                      ? <span className="flex items-center justify-end gap-1 text-ink-3"><CheckIcon size={14} weight="bold" /> Contacted</span>
                      : <span className="block text-ink-3 max-sm:hidden">{ago(l.createdAt, now)}</span>}
                  </span>
                </motion.button>
              )}
              {open !== l.id && mailTo(l.email) && (
                <a href={gmailLink(l.email, fillMail(profile.mail[pickMail(l)], l, profile, me))} target="_blank" rel="noreferrer" onClick={() => void handOver(l)}
                  aria-label={`Email ${l.name || l.company || l.email} in Gmail`} title="Email in Gmail"
                  className="absolute right-3 top-1/2 grid size-12 -translate-y-1/2 place-items-center rounded-xl text-ink-2 transition hover:bg-raised hover:text-accent active:scale-95">
                  <EnvelopeSimpleIcon size={24} />
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
      {mailed && (
        <div className="sticky bottom-24 z-20 mt-6 rounded-2xl bg-surface p-3 shadow-xl shadow-black/25 md:bottom-6">
          <Notice tone={mailed.error ? 'error' : 'ok'} action={
            <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:gap-4">
              {!mailed.error && <button className="min-h-11 font-bold underline underline-offset-4 sm:min-h-0" onClick={() => void notSent()}>I did not send it</button>}
              <button className="min-h-11 font-bold underline underline-offset-4 sm:min-h-0" onClick={() => setMailed(null)}>Close</button>
            </span>}>
            <span className="block text-left">{mailed.error ? `The contact date was not saved. ${mailed.error}`
              : `Press Send in Gmail. ${mailed.who} is marked as emailed${mailed.auto ? ', so the automatic email will not go' : ''}.`}</span>
          </Notice>
        </div>
      )}
    </div>
  )
}

const uniq = (xs: string[]) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b))

function FilterPanel({ f, set, leads, count, done }: { f: Filters; set: (x: Partial<Filters>) => void; leads: Lead[]; count: number; done: () => void }) {
  const id = useId()
  const list = useMemo(() => ({
    event: uniq(leads.flatMap((l) => eventsOf(l.event))), by: uniq(leads.map((l) => l.by)),
    name: uniq(leads.map((l) => l.name)), company: uniq(leads.map((l) => l.company)), email: uniq(leads.map((l) => l.email)),
    job: uniq(leads.map((l) => l.job_title)), place: uniq(leads.map((l) => l.city_country)),
  }), [leads])
  const text = (key: 'name' | 'company' | 'email' | 'job' | 'place', label: string) => (
    <div className="min-w-0">
      <Field label={label} value={f[key]} onChange={(e) => set({ [key]: e.target.value })} list={id + key} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="Any" />
      <datalist id={id + key}>{list[key].map((v) => <option key={v} value={v} />)}</datalist>
    </div>
  )
  return (
    <form id="lead-filters" aria-label="Filter leads" onSubmit={(e) => { e.preventDefault(); done() }} onKeyDown={(e) => { if (e.key === 'Escape') done() }}
      className="mt-3 rounded-2xl border border-line bg-surface p-4 [--surface:var(--bg)]">
      <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
        <Choice label="Date added" className={f.date === 'range' ? 'col-span-2 sm:col-span-1' : ''} value={f.date} onChange={(v) => set({ date: v as Filters['date'], ...(v !== 'range' && { from: '', to: '' }) })}>
          <option value="">Any time</option>
          {Object.entries(DATES).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </Choice>
        {f.date === 'range' && <>
          <Field label="From" type="date" value={f.from} onChange={(e) => set({ from: e.target.value })} />
          <Field label="To" type="date" value={f.to} onChange={(e) => set({ to: e.target.value })} />
        </>}
        {(!!list.event.length || f.event) && (
          <Choice label="Event" value={f.event} onChange={(v) => set({ event: v })}>
            <option value="">All events</option>
            {list.event.map((n) => <option key={n}>{n}</option>)}
            {leads.some((l) => !l.event) && <option value={NO_EVENT}>No event</option>}
          </Choice>
        )}
        <Choice label="Contacted" value={f.contact} onChange={(v) => set({ contact: v as Filters['contact'] })}>
          <option value="">Any</option>
          {Object.entries(CONTACTS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </Choice>
        {text('name', 'Name')}
        {text('company', 'Company')}
        {text('email', 'Email')}
        {text('job', 'Job title')}
        {text('place', 'City or country')}
        {(list.by.length > 1 || f.by) && (
          <Choice label="Scanned by" value={f.by} onChange={(v) => set({ by: v })}>
            <option value="">Anyone</option>
            {list.by.map((n) => <option key={n}>{n}</option>)}
          </Choice>
        )}
      </div>
      <Button type="submit" className="mt-4 w-full sm:w-auto">{count ? `Show ${count} ${count === 1 ? 'lead' : 'leads'}` : 'Close filters'}</Button>
    </form>
  )
}

const Choice = ({ label, value, onChange, children, className = '' }: { label: string; className?: string; value: string; onChange: (v: string) => void; children: ReactNode }) => (
  <label className={`block min-w-0 ${className}`}>
    <span className="mb-1.5 block text-sm font-bold text-ink-2">{label}</span>
    <select value={value} onChange={(e) => onChange(e.target.value)}
      className={`min-h-[50px] w-full rounded-xl border bg-surface px-3 text-ink outline-none focus:border-accent ${value ? 'border-accent' : 'border-line'}`}>{children}</select>
  </label>
)

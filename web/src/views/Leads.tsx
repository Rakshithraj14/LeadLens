import { CameraIcon, CheckIcon, MagnifyingGlassIcon, SortDescendingIcon } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { useApp } from '../app/ctx'
import { eventsOf } from '../core/events'
import type { Lead, Temp } from '../core/lead'
import { Button, FitRing, TEMP_VAR, ago } from '../ui/kit'

const FILTERS: (Temp | 'All')[] = ['All', 'Hot', 'Warm', 'Cold', 'Unscored', 'Needs review']
type Sort = 'fit' | 'new'

function useNow(ms = 60_000) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t) }, [ms])
  return now
}

const haystack = (l: Lead) => [l.name, l.company, l.job_title, l.email, l.city_country, l.industry, l.event, l.notes].join(' ').toLowerCase()

export function LeadsView() {
  const { leads: all, loading, setOpen, setTab, open } = useApp()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Temp | 'All'>('All')
  const [at, setAt] = useState('') // '' = every event, ' ' = leads without one
  const events = useMemo(() => [...new Set(all.flatMap((l) => eventsOf(l.event)))], [all])
  const leads = useMemo(() => (!at || (at !== ' ' && !events.includes(at)) ? all : all.filter((l) => (at === ' ' ? !l.event : eventsOf(l.event).includes(at)))), [all, at, events])
  const [sort, setSort] = useState<Sort>('fit')
  const dq = useDeferredValue(q)
  const now = useNow()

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

  return (
    <div>
      <div className="mb-5 flex items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-[-0.02em]">Leads</h1>
          <p className="text-ink-2">{counts.Hot ? `${counts.Hot} hot ${counts.Hot === 1 ? 'lead' : 'leads'} to follow up first.` : `${leads.length} saved.`}</p>
        </div>
        <button onClick={() => setSort(sort === 'fit' ? 'new' : 'fit')} className="flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-ink-2 hover:bg-sunken hover:text-ink">
          <SortDescendingIcon size={18} /> {sort === 'fit' ? 'Best fit first' : 'Newest first'}
        </button>
      </div>
      {!!events.length && (
        <select aria-label="Event" value={at} onChange={(e) => { setAt(e.target.value); setFilter('All') }}
          className="mb-3 w-full rounded-xl border border-line bg-surface px-4 py-3 font-bold outline-none focus:border-accent sm:w-auto sm:max-w-full">
          <option value="">All events</option>
          {events.map((n) => <option key={n}>{n}</option>)}
          {all.some((l) => !l.event) && <option value=" ">No event</option>}
        </select>
      )}
      <label className="relative block">
        <span className="sr-only">Search leads</span>
        <MagnifyingGlassIcon size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-3" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, company, city"
          className="w-full rounded-xl border border-line bg-surface py-3 pl-12 pr-4 outline-none focus:border-accent" />
      </label>
      <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1" role="radiogroup" aria-label="Filter by temperature">
        {FILTERS.filter((f) => f === 'All' || counts[f]).map((f) => (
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
        <p className="mt-10 text-center text-ink-2">No leads match. Try another search or filter.</p>
      ) : (
        <ul className="mt-5 grid grid-cols-1 gap-2">
          {shown.map((l) => (
            <li key={l.id}>
              {open === l.id ? <div className="h-[84px] rounded-2xl bg-sunken" /> : (
                <motion.button layoutId={'lead-' + l.id} data-lead={l.id} onClick={() => setOpen(l.id)}
                  className="flex w-full items-center gap-4 rounded-2xl bg-surface p-3 pr-4 text-left transition-colors hover:bg-sunken">
                  <FitRing fit={l.fit} temp={l.temp} />
                  <span className="min-w-0 flex-1 lg:max-w-xs">
                    <span className="block truncate font-bold">{l.name || l.company || 'Unread photo'}</span>
                    <span className="block truncate text-sm text-ink-2">{[l.job_title, l.company].filter(Boolean).join(' at ') || <span className="lg:hidden">{l.why}</span>}</span>
                  </span>
                  <span className="prose-text hidden min-w-0 flex-1 text-sm text-ink-2 lg:line-clamp-2">{l.why}</span>
                  <span className="shrink-0 text-right text-sm lg:w-28">
                    <span className="block font-bold" style={{ color: TEMP_VAR[l.temp] }}>{l.temp}</span>
                    {l.emailed || l.messaged
                      ? <span className="flex items-center justify-end gap-1 text-ink-3"><CheckIcon size={14} weight="bold" /> Contacted</span>
                      : <span className="block text-ink-3">{ago(l.createdAt, now)}</span>}
                  </span>
                </motion.button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

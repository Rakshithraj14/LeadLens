import { BookOpenIcon, ClockIcon, EnvelopeSimpleIcon, CameraIcon, IdentificationBadgeIcon, IdentificationCardIcon, ImagesIcon, StorefrontIcon, WarningIcon } from '@phosphor-icons/react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useRef, useState, useSyncExternalStore, type DragEvent } from 'react'
import { isActive, useApp, type Job, type JobStatus } from '../app/ctx'
import { readAuto, whenText } from '../core/automail'
import { presetOf } from '../core/ai'
import type { Lead, Source } from '../core/lead'
import { Button, Corners, FitRing, Notice, Segmented, TempBadge } from '../ui/kit'

const SOURCES: { value: Source; label: string; icon: React.ReactNode }[] = [
  { value: 'card', label: 'Card', icon: <IdentificationCardIcon size={18} /> },
  { value: 'badge', label: 'Badge', icon: <IdentificationBadgeIcon size={18} /> },
  { value: 'brochure', label: 'Brochure', icon: <BookOpenIcon size={18} /> },
  { value: 'sign', label: 'Sign', icon: <StorefrontIcon size={18} /> },
]

export const STATUS: Record<JobStatus, string> = {
  queued: 'Next in line', waiting: 'Saved on this device', saving: 'Saving the photo', reading: 'Reading the details', scoring: 'Scoring the fit', filing: 'Saving the lead', done: 'Saved', failed: 'Not sent yet',
}

const HINT: Record<Source, string> = {
  card: 'Fill the frame with the card. Tilted is fine, glare is not.',
  badge: 'Get the name and the QR code in the frame.',
  brochure: 'Capture the page with the company name and contacts.',
  sign: 'Capture the company name and any contact details.',
  manual: '',
}

export function LeadResult({ lead, onOpen }: { lead: Lead; onOpen: () => void }) {
  const { profile } = useApp()
  const auto = profile.mail.auto.on && !lead.emailed ? readAuto(lead.auto_mail) : null
  return (
    <motion.button layoutId={'lead-' + lead.id} data-lead={lead.id} onClick={onOpen}
      className="flex w-full items-start gap-4 rounded-2xl bg-surface p-4 text-left text-ink shadow-lg ring-1 ring-line">
      <FitRing fit={lead.fit} temp={lead.temp} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="truncate font-display text-xl font-extrabold">{lead.name || lead.company || 'Unread photo'}</span>
          <TempBadge temp={lead.temp} />
        </span>
        <span className="block truncate text-sm text-ink-2">{[lead.job_title, lead.company].filter(Boolean).join(' at ')}</span>
        {lead.why && <span className="prose-text mt-2 line-clamp-2 block text-sm text-ink-2">{lead.why}</span>}
        {auto && !auto.error && <span className="mt-2 flex items-center gap-1.5 text-sm font-bold text-ink-2"><EnvelopeSimpleIcon size={16} aria-hidden /> Email goes out {whenText(auto)}</span>}
      </span>
    </motion.button>
  )
}

function Viewport({ job, source, onFile }: { job?: Job; source: Source; onFile: (f: File) => void }) {
  const reduce = useReducedMotion()
  const { setOpen } = useApp()
  const [drag, setDrag] = useState(false)
  const busy = job && isActive(job)
  const drop = (e: DragEvent) => {
    e.preventDefault(); setDrag(false)
    for (const f of Array.from(e.dataTransfer.files)) onFile(f)
  }
  return (
    <div onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={drop}
      className={`relative aspect-[4/3] w-full lg:aspect-[16/10] overflow-hidden rounded-2xl bg-viewfinder transition ${drag ? 'ring-4 ring-accent' : 'ring-1 ring-line'}`}>
      <Corners />
      <AnimatePresence mode="popLayout">
        {job?.status === 'done' && job.leads ? (
          <motion.div key={'r' + job.id} className="absolute inset-0 grid grid-cols-1 content-center gap-3 overflow-y-auto p-6 sm:p-10"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <img src={job.thumb} alt="" className="absolute inset-0 size-full object-cover opacity-25 blur-sm" />
            {job.leads.map((l) => <div key={l.id} className="relative"><LeadResult lead={l} onOpen={() => setOpen(l.id)} /></div>)}
          </motion.div>
        ) : job ? (
          <motion.div key={'j' + job.id} className="absolute inset-0" initial={{ opacity: 0, scale: 1.04 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}>
            <img src={job.thumb} alt="The photo you just took" className="size-full object-contain" />
            {busy && !reduce && (
              <motion.span className="absolute inset-x-6 h-0.5 bg-accent shadow-[0_0_24px_6px_var(--accent)]"
                animate={{ top: ['10%', '90%', '10%'] }} transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }} />
            )}
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-2 bg-gradient-to-t from-black/70 to-transparent p-5 pt-12 font-bold text-white" aria-live="polite">
              {job.status === 'failed' ? <WarningIcon size={20} className="text-[#ff7482]" /> : job.status === 'waiting' ? <ClockIcon size={20} weight="bold" /> : <span className="size-2.5 animate-pulse rounded-full bg-accent" />}
              {STATUS[job.status]}
            </div>
          </motion.div>
        ) : (
          <motion.div key="empty" className="absolute inset-0 grid place-items-center p-10 text-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="max-w-[28ch]">
              <div className="mx-auto mb-4 aspect-[1.75] w-36 rounded-lg border-2 border-dashed border-white/25" />
              <p className="font-bold text-white">{HINT[source]}</p>
              <p className="mt-1 hidden text-sm text-white/60 pointer-fine:block">Or drop photos here.</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

const act = 'min-h-11 rounded-xl px-3 text-sm font-bold hover:bg-sunken'

function TrayItem({ job: j }: { job: Job }) {
  const { retry, typeIn, dismiss, setOpen } = useApp()
  const [sure, setSure] = useState(false)
  const lead = j.leads?.[0]
  const stopped = j.status === 'failed' || j.status === 'waiting'
  return (
    <motion.li layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} className="rounded-2xl bg-surface p-2">
      <div className="flex items-center gap-3 pr-1">
        <img src={j.thumb} alt="" className="size-12 shrink-0 rounded-xl object-cover" />
        <button className="min-w-0 flex-1 text-left disabled:cursor-default" disabled={!lead} onClick={() => lead && setOpen(lead.id)}>
          <span className="block truncate font-bold">{lead ? lead.name || lead.company || 'Unread photo' : j.status === 'waiting' && j.loose ? 'Not sent yet' : STATUS[j.status]}</span>
          <span className={`block text-sm ${j.status === 'failed' ? 'text-danger' : 'text-ink-2'} ${stopped ? '' : 'truncate'}`}>
            {stopped ? j.error : lead ? `${lead.temp}${j.leads!.length > 1 ? `, +${j.leads!.length - 1} more` : ''}` : 'Keep scanning, this runs in the background'}
          </span>
          {j.loose && !lead && <span className="block text-sm text-danger">This browser could not store the photo. Keep this page open.</span>}
        </button>
        {lead ? <FitRing fit={lead.fit} temp={lead.temp} size={40} />
          : j.status === 'waiting' ? <ClockIcon size={20} className="shrink-0 text-ink-3" aria-hidden />
          : j.status !== 'failed' && <span className="size-2.5 shrink-0 animate-pulse rounded-full bg-accent" aria-hidden />}
      </div>
      {stopped && (sure ? (
        <div className="mt-1 flex flex-wrap items-center gap-1 pl-14" role="group" aria-label="Discard this scan?">
          <button autoFocus onClick={() => dismiss(j.id)} className={`${act} text-danger`}>Delete the photo</button>
          <button onClick={() => setSure(false)} className={`${act} text-ink-2`}>Keep it</button>
        </div>
      ) : (
        <div className="mt-1 flex flex-wrap items-center gap-1 pl-14">
          {!j.broken && <button onClick={() => retry(j.id)} className={`${act} text-ink`}>Try again</button>}
          {!j.broken && <button onClick={() => typeIn(j.id)} className={`${act} text-ink-2`}>Type it in</button>}
          <button onClick={() => (j.broken ? dismiss(j.id) : setSure(true))} className={`${act} text-ink-2`}>{j.broken ? 'Remove' : 'Discard'}</button>
        </div>
      ))}
    </motion.li>
  )
}

export function Tray() {
  const { jobs } = useApp()
  if (!jobs.length) return null
  const active = jobs.filter(isActive).length
  const waiting = jobs.filter((j) => j.status === 'waiting').length
  const failed = jobs.filter((j) => j.status === 'failed').length
  const done = jobs.filter((j) => j.status === 'done').length
  return (
    <section aria-label="Your scans">
      <h2 className="mb-3 flex items-baseline justify-between font-display text-lg font-extrabold">
        Your scans
        <span className="text-sm font-medium text-ink-2" role="status">{active ? `${active} in progress` : waiting ? `${waiting} waiting to send` : failed ? `${failed} ${failed === 1 ? 'needs' : 'need'} attention` : `${done} scanned`}</span>
      </h2>
      <ul className="grid grid-cols-1 gap-2">
        <AnimatePresence initial={false}>{jobs.map((j) => <TrayItem key={j.id} job={j} />)}</AnimatePresence>
      </ul>
    </section>
  )
}

const onlineEvents = (f: () => void) => {
  window.addEventListener('online', f); window.addEventListener('offline', f)
  return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f) }
}

/** Before the first scan of the session, the side panel answers "who should I call first?" */
function Best() {
  const { leads, setOpen, setTab } = useApp()
  const best = leads.filter((l) => l.temp === 'Hot' || l.temp === 'Warm').sort((a, b) => b.fit - a.fit).slice(0, 4)
  if (!best.length) return null
  return (
    <section aria-label="Follow up first">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-display text-lg font-extrabold">Follow up first</h2>
        <button onClick={() => setTab('leads')} className="min-h-11 rounded-xl px-2 text-sm font-bold text-ink-2 hover:text-ink">All leads</button>
      </div>
      <ul className="grid grid-cols-1 gap-2">
        {best.map((l) => (
          <li key={l.id}>
            <button data-lead={l.id} onClick={() => setOpen(l.id)} className="flex w-full items-center gap-3 rounded-2xl bg-surface p-3 text-left transition-colors hover:bg-sunken">
              <FitRing fit={l.fit} temp={l.temp} size={44} />
              <span className="min-w-0"><span className="block truncate font-bold">{l.name || l.company}</span><span className="block truncate text-sm text-ink-2">{l.company}</span></span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function ScanView() {
  const { jobs, scan, profile, ai, demo, setTab } = useApp()
  const [source, setSource] = useState<Source>('card')
  const online = useSyncExternalStore(onlineEvents, () => navigator.onLine)
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const pick = (files: FileList | null) => { for (const f of Array.from(files ?? [])) scan(f, source) }

  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div>
        <h1 className="font-display text-3xl font-extrabold tracking-[-0.02em]">Scan a lead</h1>
        <p className="mb-5 text-ink-2">{profile.event ? `At ${profile.event}. ` : ''}Scored for {profile.company}.</p>
        {!ai.apiKey && !demo && presetOf(ai.preset).needsKey && (
          <div className="mb-5"><Notice action={<button className="font-bold underline underline-offset-4" onClick={() => setTab('settings')}>Open Settings</button>}>Add your AI key so LeadLens can read cards.</Notice></div>
        )}
        {!online && !demo && <div className="mb-5"><Notice>You are offline. Keep scanning: photos are stored on this device and sent when you are back online.</Notice></div>}
        <Segmented label="What are you scanning" value={source} options={SOURCES} onChange={setSource} />
        <div className="mt-4"><Viewport job={jobs.find((j) => !j.resumed)} source={source} onFile={(f) => scan(f, source)} /></div>
        <div className="mt-5 hidden justify-center pointer-fine:flex">
          <Button className="min-h-14 px-8 text-lg" icon={<ImagesIcon size={22} />} onClick={() => gallery.current?.click()}>Choose photos</Button>
        </div>
        <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center pointer-fine:hidden">
          <button onClick={() => gallery.current?.click()} className="flex min-h-12 flex-col items-center gap-1 justify-self-center rounded-xl px-3 text-sm font-bold text-ink-2">
            <ImagesIcon size={26} /> Upload
          </button>
          <motion.button whileTap={{ scale: 0.92 }} onClick={() => camera.current?.click()}
            className="grid size-20 place-items-center rounded-full bg-accent text-accent-ink ring-[6px] ring-accent/25" aria-label="Take a photo">
            <CameraIcon size={34} weight="fill" />
          </motion.button>
        </div>
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pick(e.target.files); e.target.value = '' }} />
        <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={(e) => { pick(e.target.files); e.target.value = '' }} />
      </div>
      {jobs.length ? <Tray /> : <Best />}
    </div>
  )
}

import { ArrowClockwiseIcon, BookOpenIcon, CameraIcon, IdentificationBadgeIcon, IdentificationCardIcon, ImagesIcon, StorefrontIcon, WarningIcon, XIcon } from '@phosphor-icons/react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useRef, useState, type DragEvent } from 'react'
import { useApp, type Job, type JobStatus } from '../app/ctx'
import type { Lead, Source } from '../core/lead'
import { FitRing, Segmented, TempBadge } from '../ui/kit'

const SOURCES: { value: Source; label: string; icon: React.ReactNode }[] = [
  { value: 'card', label: 'Card', icon: <IdentificationCardIcon size={18} /> },
  { value: 'badge', label: 'Badge', icon: <IdentificationBadgeIcon size={18} /> },
  { value: 'brochure', label: 'Brochure', icon: <BookOpenIcon size={18} /> },
  { value: 'sign', label: 'Sign', icon: <StorefrontIcon size={18} /> },
]

export const STATUS: Record<JobStatus, string> = {
  saving: 'Saving the photo', reading: 'Reading the details', scoring: 'Scoring the fit', filing: 'Adding to your sheet', done: 'Saved', failed: 'Not saved',
}

const HINT: Record<Source, string> = {
  card: 'Fill the frame with the card. Tilted is fine, glare is not.',
  badge: 'Get the name and the QR code in the frame.',
  brochure: 'Capture the page with the company name and contacts.',
  sign: 'Capture the company name and any contact details.',
  manual: '',
}

const Corners = () => (
  <>
    {['left-4 top-4 border-l-4 border-t-4 rounded-tl-2xl', 'right-4 top-4 border-r-4 border-t-4 rounded-tr-2xl', 'right-4 bottom-4 border-r-4 border-b-4 rounded-br-2xl', 'left-4 bottom-4 border-l-4 border-b-4 rounded-bl-2xl']
      .map((c) => <span key={c} className={`pointer-events-none absolute z-10 size-8 border-accent ${c}`} />)}
  </>
)

export function LeadResult({ lead, onOpen }: { lead: Lead; onOpen: () => void }) {
  return (
    <motion.button layoutId={'lead-' + lead.id} onClick={onOpen}
      className="flex w-full items-start gap-4 rounded-2xl bg-surface p-4 text-left text-ink shadow-lg ring-1 ring-line">
      <FitRing fit={lead.fit} temp={lead.temp} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="truncate font-display text-xl font-extrabold">{lead.name || lead.company || 'Unread photo'}</span>
          <TempBadge temp={lead.temp} />
        </span>
        <span className="block truncate text-sm text-ink-2">{[lead.job_title, lead.company].filter(Boolean).join(' at ')}</span>
        {lead.why && <span className="mt-2 line-clamp-2 block text-sm text-ink-2">{lead.why}</span>}
      </span>
    </motion.button>
  )
}

function Viewport({ job, source, onFile }: { job?: Job; source: Source; onFile: (f: File) => void }) {
  const reduce = useReducedMotion()
  const { setOpen } = useApp()
  const [drag, setDrag] = useState(false)
  const busy = job && job.status !== 'done' && job.status !== 'failed'
  const drop = (e: DragEvent) => {
    e.preventDefault(); setDrag(false)
    for (const f of Array.from(e.dataTransfer.files)) onFile(f)
  }
  return (
    <div onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={drop}
      className={`relative aspect-[4/3] w-full overflow-hidden rounded-[28px] bg-viewfinder transition ${drag ? 'ring-4 ring-accent' : ''}`}>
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
              {job.status === 'failed' ? <WarningIcon size={20} className="text-hot" /> : <span className="size-2.5 animate-pulse rounded-full bg-accent" />}
              {STATUS[job.status]}
            </div>
          </motion.div>
        ) : (
          <motion.div key="empty" className="absolute inset-0 grid place-items-center p-10 text-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="max-w-[28ch]">
              <div className="mx-auto mb-4 aspect-[1.75] w-36 rounded-lg border-2 border-dashed border-white/25" />
              <p className="font-bold text-white">{HINT[source]}</p>
              <p className="mt-1 hidden text-sm text-white/60 lg:block">Or drop photos here.</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export function Tray() {
  const { jobs, retry, dismiss, setOpen } = useApp()
  if (!jobs.length) return null
  const active = jobs.filter((j) => j.status !== 'done' && j.status !== 'failed').length
  return (
    <section aria-label="Scans this session" className="mt-6">
      <h2 className="mb-3 flex items-baseline justify-between font-display text-lg font-extrabold">
        This session
        <span className="text-sm font-medium text-ink-3">{active ? `${active} in progress` : `${jobs.length} scanned`}</span>
      </h2>
      <ul className="grid grid-cols-1 gap-2">
        <AnimatePresence initial={false}>
          {jobs.map((j) => {
            const lead = j.leads?.[0]
            return (
              <motion.li key={j.id} layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }}
                className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-2 pr-3">
                <img src={j.thumb} alt="" className="size-12 shrink-0 rounded-xl object-cover" />
                <button className="min-w-0 flex-1 text-left disabled:cursor-default" disabled={!lead} onClick={() => lead && setOpen(lead.id)}>
                  <span className="block truncate font-bold">{lead ? lead.name || lead.company || 'Unread photo' : STATUS[j.status]}</span>
                  <span className={`block truncate text-sm ${j.status === 'failed' ? 'text-hot' : 'text-ink-3'}`}>
                    {j.status === 'failed' ? j.error : lead ? `${lead.temp}${j.leads!.length > 1 ? `, +${j.leads!.length - 1} more` : ''}` : 'Keep scanning, this runs in the background'}
                  </span>
                </button>
                {j.status === 'failed' && (
                  <>
                    <button onClick={() => retry(j.id)} className="grid size-11 place-items-center rounded-xl text-ink-2 hover:bg-sunken" aria-label="Try this scan again"><ArrowClockwiseIcon size={20} /></button>
                    <button onClick={() => dismiss(j.id)} className="grid size-11 place-items-center rounded-xl text-ink-3 hover:bg-sunken" aria-label="Discard this scan"><XIcon size={20} /></button>
                  </>
                )}
                {lead && <FitRing fit={lead.fit} temp={lead.temp} size={40} />}
                {!lead && j.status !== 'failed' && <span className="size-2.5 animate-pulse rounded-full bg-accent" aria-hidden />}
              </motion.li>
            )
          })}
        </AnimatePresence>
      </ul>
    </section>
  )
}

export function ScanView() {
  const { jobs, scan, profile } = useApp()
  const [source, setSource] = useState<Source>('card')
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const pick = (files: FileList | null) => { for (const f of Array.from(files ?? [])) scan(f, source) }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-5">
        <h1 className="font-display text-3xl font-extrabold tracking-[-0.02em]">Scan a lead</h1>
        <p className="text-ink-2">{profile.event ? `At ${profile.event}. ` : ''}Scored for {profile.company}.</p>
      </div>
      <Segmented label="What are you scanning" value={source} options={SOURCES} onChange={setSource} />
      <div className="mt-4">
        <Viewport job={jobs[0]} source={source} onFile={(f) => scan(f, source)} />
      </div>
      <div className="mt-5 flex items-center justify-center gap-6">
        <button onClick={() => gallery.current?.click()} className="flex min-h-12 flex-col items-center gap-1 rounded-xl px-3 text-sm font-bold text-ink-2 hover:text-ink">
          <ImagesIcon size={26} /> Upload
        </button>
        <motion.button whileTap={{ scale: 0.92 }} onClick={() => camera.current?.click()}
          className="grid size-20 place-items-center rounded-full bg-accent text-accent-ink shadow-lg ring-[6px] ring-accent/25" aria-label="Take a photo">
          <CameraIcon size={34} weight="fill" />
        </motion.button>
        <span className="w-[68px]" aria-hidden />
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pick(e.target.files); e.target.value = '' }} />
      <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={(e) => { pick(e.target.files); e.target.value = '' }} />
      <Tray />
    </div>
  )
}

import { ArrowClockwiseIcon, ArrowSquareOutIcon, CaretDownIcon, EnvelopeSimpleIcon, GlobeIcon, ImageIcon, LinkedinLogoIcon, PhoneIcon, TrashIcon, WhatsappLogoIcon, XIcon } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useApp } from '../app/ctx'
import { aiErrorText } from '../core/ai'
import { devicePhoto, onDevice } from '../core/device'
import { waLink, type Lead } from '../core/lead'
import { Button, Field, FitRing, Notice, TEMP_VAR, TempBadge, ago } from '../ui/kit'

const href = (u: string) => (/^https?:\/\//i.test(u) ? u : 'https://' + u)

function Action({ href: h, icon, label }: { href: string; icon: ReactNode; label: string }) {
  if (!h) return null
  return (
    <a href={h} target={/^(http|blob:)/.test(h) ? '_blank' : undefined} rel="noreferrer"
      className="flex min-h-14 min-w-16 flex-1 flex-col items-center justify-center gap-1 rounded-xl bg-sunken px-2 text-xs font-bold text-ink-2 hover:text-ink">
      {icon}{label}
    </a>
  )
}

const FIELDS: [keyof Lead, string, string?][] = [
  ['name', 'Name'], ['job_title', 'Job title'], ['company', 'Company'], ['phone', 'Phone', 'tel'], ['email', 'Email', 'email'],
  ['website', 'Website', 'url'], ['linkedin', 'LinkedIn', 'url'], ['city_country', 'City and country'], ['industry', 'Industry'], ['company_size', 'Company size'],
]

/** A link that opens the photo. Photos on this device need a temporary address. */
function usePhoto(photo: string) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!onDevice(photo)) { setUrl(photo); return }
    let made = '', gone = false
    void devicePhoto(photo).then((b) => { if (b && !gone) setUrl(made = URL.createObjectURL(b)) }, () => {})
    return () => { gone = true; setUrl(''); if (made) URL.revokeObjectURL(made) }
  }, [photo])
  return url
}

function Sheet({ lead }: { lead: Lead }) {
  const { setOpen, saveLead, deleteLead, rescore, profile } = useApp()
  const [d, setD] = useState(lead)
  const [busy, setBusy] = useState<'' | 'save' | 'score' | 'delete'>('')
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [why, setWhy] = useState(false)
  const typeId = useId()
  const photo = usePhoto(d.photo)
  const close = useRef<HTMLButtonElement>(null)
  const dirty = JSON.stringify(d) !== JSON.stringify(lead)

  useEffect(() => { setD(lead) }, [lead])
  useEffect(() => { close.current?.focus() }, [])
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null)
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [setOpen])

  const set = (k: keyof Lead) => (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value })

  async function act(kind: 'save' | 'score' | 'delete') {
    setBusy(kind); setMsg(null)
    try {
      if (kind === 'delete') { await deleteLead(lead.id); setOpen(null); return }
      if (kind === 'score') {
        const s = await rescore(d)
        setD(s)
        await saveLead(s)
        setMsg({ tone: 'ok', text: `Re-scored: ${s.fit} out of 100, ${s.temp}.` })
      } else {
        await saveLead(d)
        setMsg({ tone: 'ok', text: 'Changes saved.' })
      }
    } catch (e) {
      setMsg({ tone: 'error', text: kind === 'score' ? aiErrorText(e) : e instanceof Error ? e.message : 'Could not save. Try again.' })
    } finally { setBusy('') }
  }

  const scored = d.temp !== 'Unscored' && d.temp !== 'Needs review'
  const phone = d.phone.split('/')[0].trim()

  return (
    <motion.div layoutId={'lead-' + lead.id} role="dialog" aria-modal aria-labelledby="lead-title"
      className="fixed inset-x-0 bottom-0 z-50 flex max-h-[94dvh] flex-col overflow-hidden rounded-t-2xl bg-bg shadow-2xl lg:inset-y-3 lg:left-auto lg:right-3 lg:max-h-none lg:w-[520px] lg:rounded-2xl"
      transition={{ type: 'spring', bounce: 0.12, duration: 0.5 }}>
      <div className="flex items-start gap-4 border-b border-line p-5">
        <FitRing fit={d.fit} temp={d.temp} size={64} />
        <div className="min-w-0 flex-1">
          <h2 id="lead-title" className="font-display text-2xl font-extrabold leading-tight">{d.name || d.company || 'Unread photo'}</h2>
          <p className="text-left text-ink-2">{[d.job_title, d.company].filter(Boolean).join(' at ')}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-3"><TempBadge temp={d.temp} /> <span>{d.lead_type},</span> <span>{ago(d.createdAt)}{d.by ? ` by ${d.by}` : ''}</span></div>
        </div>
        <button ref={close} onClick={() => setOpen(null)} aria-label="Close" className="grid size-11 shrink-0 place-items-center rounded-xl text-ink-2 hover:bg-sunken"><XIcon size={22} /></button>
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        <div className="flex flex-wrap gap-2">
          <Action href={phone ? 'tel:' + phone.replace(/[^\d+]/g, '') : ''} icon={<PhoneIcon size={22} />} label="Call" />
          <Action href={waLink(d.phone)} icon={<WhatsappLogoIcon size={22} />} label="WhatsApp" />
          <Action href={d.email ? 'mailto:' + d.email : ''} icon={<EnvelopeSimpleIcon size={22} />} label="Email" />
          <Action href={d.website ? href(d.website) : ''} icon={<GlobeIcon size={22} />} label="Website" />
          <Action href={d.linkedin ? href(d.linkedin) : ''} icon={<LinkedinLogoIcon size={22} />} label="LinkedIn" />
          <Action href={photo} icon={<ImageIcon size={22} />} label="Photo" />
        </div>

        {d.why && <p className="mt-5 text-lg leading-snug">{d.why}</p>}
        {d.pitch && <p className="mt-2 whitespace-pre-line text-ink-2">{d.pitch}</p>}

        {scored && (
          <section className="mt-6" aria-label="Score breakdown">
            <ul className="grid gap-3">
              {profile.criteria.map((c) => {
                const v = d.scores[c.key] ?? 0
                return (
                  <li key={c.key}>
                    <div className="flex justify-between text-sm"><span className="font-bold">{c.label}</span><span className="tabular text-ink-3">{v} / {c.max}</span></div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-sunken">
                      <motion.div className="h-full rounded-full" style={{ background: TEMP_VAR[d.temp] }} initial={{ width: 0 }} animate={{ width: `${(v / c.max) * 100}%` }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }} />
                    </div>
                  </li>
                )
              })}
            </ul>
            {d.reasoning && (
              <>
                <button onClick={() => setWhy(!why)} aria-expanded={why} className="mt-3 flex min-h-11 items-center gap-1 text-sm font-bold text-ink-2 hover:text-ink">
                  How the AI judged it <CaretDownIcon className={`transition ${why ? 'rotate-180' : ''}`} />
                </button>
                {why && <p className="text-sm text-ink-2">{d.reasoning}</p>}
              </>
            )}
          </section>
        )}

        <section className="mt-8 grid gap-4" aria-label="Edit lead">
          <h3 className="font-display text-lg font-extrabold">Details</h3>
          {FIELDS.map(([k, label, type]) => <Field key={k} label={label} type={type ?? 'text'} value={String(d[k] ?? '')} onChange={set(k)} />)}
          <Field multiline label="What they work on" value={d.works_on} onChange={set('works_on')} />
          <label htmlFor={typeId} className="block">
            <span className="mb-1.5 block text-sm font-bold text-ink-2">Lead type</span>
            <select id={typeId} value={d.lead_type} onChange={set('lead_type')} className="w-full rounded-xl border border-line bg-surface px-4 py-3 outline-none focus:border-accent">
              {[...new Set([...profile.leadTypes, d.lead_type])].map((t) => <option key={t}>{t}</option>)}
            </select>
          </label>
          <Field multiline label="Notes" placeholder="What you talked about, what they asked for" value={d.notes} onChange={set('notes')} />
          <Field label="Follow up on" type="date" value={d.follow_up} onChange={set('follow_up')} />
          {photo.startsWith('blob:') && <img src={photo} alt="The scanned photo" className="w-full rounded-xl" />}
          {photo.startsWith('http') && (
            <a href={photo} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-bold text-ink-2 underline underline-offset-4">
              Open the original photo in Drive <ArrowSquareOutIcon size={14} />
            </a>
          )}
        </section>
      </div>

      <div className="grid gap-3 border-t border-line p-4">
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        <div className="flex flex-wrap gap-2">
          <Button className="flex-1" onClick={() => act('save')} busy={busy === 'save'} disabled={!dirty || !!busy}>Save changes</Button>
          <Button variant="ghost" onClick={() => act('score')} busy={busy === 'score'} disabled={!!busy} icon={<ArrowClockwiseIcon size={18} />}>Re-score</Button>
          {confirm
            ? <Button variant="danger" onClick={() => act('delete')} busy={busy === 'delete'}>Delete for good</Button>
            : <Button variant="quiet" onClick={() => setConfirm(true)} aria-label="Delete lead" icon={<TrashIcon size={18} />} />}
        </div>
      </div>
    </motion.div>
  )
}

export function LeadSheet() {
  const { open, setOpen, leads, jobs } = useApp()
  const lead = leads.find((l) => l.id === open) ?? jobs.flatMap((j) => j.leads ?? []).find((l) => l.id === open)
  return (
    <AnimatePresence>
      {lead && (
        <>
          <motion.div key="scrim" className="fixed inset-0 z-40 bg-black/45" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(null)} />
          <Sheet key={lead.id} lead={lead} />
        </>
      )}
    </AnimatePresence>
  )
}

import { ArrowClockwiseIcon, ArrowSquareOutIcon, CaretDownIcon, EnvelopeSimpleIcon, GlobeIcon, LinkedinLogoIcon, PhoneIcon, TrashIcon, WhatsappLogoIcon, XIcon } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useEffectEvent, useId, useRef, useState, type ReactNode } from 'react'
import { useApp } from '../app/ctx'
import { aiErrorText } from '../core/ai'
import { readAuto, whenText } from '../core/automail'
import { devicePhoto, onDevice } from '../core/device'
import { eventsOf, lastEvent } from '../core/events'
import { waLink, type Lead } from '../core/lead'
import { KINDS, fillMail, pickMail, templates, type Channel, type MailKind } from '../core/mail'
import type { Template } from '../core/profile'
import { findSite, searchUrl, siteUrl } from '../core/site'
import { fmtDate } from '../core/store'
import { Button, Field, FitRing, Notice, TEMP_VAR, TempBadge, ago, since } from '../ui/kit'
import { MailDraft } from './MailDraft'

function Action({ href: h = '', onClick, icon, label }: { href?: string; onClick?: () => void; icon: ReactNode; label: string }) {
  const cls = 'flex min-h-14 min-w-16 flex-1 flex-col items-center justify-center gap-1 rounded-xl bg-sunken px-2 text-xs font-bold text-ink-2 hover:text-ink'
  if (onClick && !h) return <button onClick={onClick} className={cls}>{icon}{label}</button>
  if (!h) return null
  return (
    <a href={h} target={/^http/.test(h) ? '_blank' : undefined} rel="noreferrer" className={cls}
      onClick={onClick && ((e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); onClick() })}>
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

const LABEL = 'font-display text-lg font-extrabold'

function Sheet({ lead }: { lead: Lead }) {
  const { setOpen, saveLead, deleteLead, rescore, personalise, me, profile, cancelMail, retryMail } = useApp()
  const [d, setD] = useState(lead)
  const [busy, setBusy] = useState<'' | 'save' | 'score' | 'delete' | 'mail'>('')
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [ask, setAsk] = useState<'' | 'delete' | 'leave' | 'mail'>('')
  const [writing, setWriting] = useState<Channel | null>(null)
  const [version, setVersion] = useState<MailKind | null>(null)
  const [drafts, setDrafts] = useState<Partial<Record<Channel, Record<MailKind, Template>>>>({})
  const [unsent, setUnsent] = useState<Channel[]>([]) // changed by the user and not used yet
  const [why, setWhy] = useState(false)
  const [site, setSite] = useState<{ for: string; url: string; result: 'checking' | 'ok' | 'other' | 'unsure' } | null>(null)
  const typeId = useId()
  const eventId = useId()
  const photo = usePhoto(d.photo)
  const closeBtn = useRef<HTMLButtonElement>(null)
  const saved = JSON.stringify(lead)
  const dirty = JSON.stringify(d) !== saved

  // Compare by content: a list refresh makes new objects and must not wipe what is being typed.
  useEffect(() => { setD(JSON.parse(saved) as Lead) }, [saved])
  useEffect(() => { closeBtn.current?.focus() }, [])

  const close = () => { if (busy) return; if (dirty) setAsk('leave'); else if (unsent.length) setAsk('mail'); else setOpen(null) }
  function write(c: Channel) {
    // Keep a draft the user has changed. Otherwise fill it again, in case the details were corrected.
    const t = templates(profile.mail, c)
    if (!unsent.includes(c)) setDrafts({ ...drafts, [c]: Object.fromEntries(KINDS.map(({ kind }) => [kind, fillMail(t[kind], d, profile, me)])) as Record<MailKind, Template> })
    setVersion(version ?? pickMail(d))
    setWriting(c)
  }
  async function visit() {
    const website = d.website
    if (site?.for === website && site.result === 'checking') return
    setSite({ for: website, url: '', result: 'checking' })
    const found = await findSite(website)
    setSite({ for: website, ...found })
    if (found.result !== 'unsure') window.open(found.url, '_blank', 'noopener,noreferrer')
  }
  const used = (c: Channel) => setUnsent((u) => u.filter((x) => x !== c))
  /** Remember when this lead was contacted. This also keeps a corrected address or number. */
  async function contacted(c: Channel, on: string) {
    const next = { ...d, [c === 'chat' ? 'messaged' : 'emailed']: on }
    setD(next); setBusy('save'); setMsg(null)
    try { await saveLead(next) }
    catch (e) { setMsg({ tone: 'error', text: `The contact date was not saved. ${e instanceof Error ? e.message : 'Try again.'}` }) }
    finally { setBusy('') }
  }
  const onEscape = useEffectEvent((e: KeyboardEvent) => { if (e.key === 'Escape') close() })
  useEffect(() => {
    const k = (e: KeyboardEvent) => onEscape(e)
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  const set = (k: keyof Lead) => (e: { target: { value: string } }) => { setAsk(''); setD({ ...d, [k]: e.target.value }) }

  async function act(kind: 'save' | 'score' | 'delete', thenClose = false) {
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
        if (thenClose && !unsent.length) { setOpen(null); return }
        setMsg({ tone: 'ok', text: 'Changes saved.' })
      }
    } catch (e) {
      setMsg({ tone: 'error', text: kind === 'score' ? aiErrorText(e) : e instanceof Error ? e.message : 'Could not save. Try again.' })
    } finally { setBusy(''); setAsk('') }
  }

  /** Stop the queued email, or send a failed one again. */
  async function autoMail(stop: boolean) {
    setBusy('mail'); setMsg(null)
    try {
      if (!stop) { await retryMail(lead.id); setMsg({ tone: 'ok', text: 'It will go out in the next few minutes.' }) }
      else setMsg(await cancelMail(lead.id) ? { tone: 'ok', text: 'The email will not be sent. You can still send one yourself.' } : { tone: 'error', text: 'Too late: the email had already been sent.' })
    } catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Could not change it. Try again.' }) }
    finally { setBusy('') }
  }
  const auto = d.emailed ? null : readAuto(d.auto_mail)

  const unread = d.temp === 'Needs review'
  const scored = d.temp !== 'Unscored' && !unread
  const phone = d.phone.split('/')[0].trim()

  const picture = photo.startsWith('blob:')
    ? <img src={photo} alt="The scanned photo" className="w-full rounded-xl" />
    : photo.startsWith('http') && (
      <a href={photo} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-ink-2 underline underline-offset-4">
        Open the original photo in Drive <ArrowSquareOutIcon size={14} />
      </a>
    )

  const followUp = (
    <section key="follow" className="grid gap-4" aria-labelledby="lead-follow">
      <h3 id="lead-follow" className={LABEL}>Follow up</h3>
      <Field multiline label="Notes" placeholder="What you talked about, what they asked for" value={d.notes} onChange={set('notes')} />
      <Field label="Follow up on" type="date" value={d.follow_up} onChange={set('follow_up')} />
    </section>
  )
  const details = (
    <section key="details" className="grid gap-4 lg:grid-cols-2" aria-labelledby="lead-details">
      <h3 id="lead-details" className={`${LABEL} lg:col-span-2`}>Details</h3>
      {FIELDS.map(([k, label, type]) => <Field key={k} label={label} type={type ?? 'text'} value={String(d[k] ?? '')} onChange={set(k)} />)}
      <Field className="lg:col-span-2" multiline label="What they work on" value={d.works_on} onChange={set('works_on')} />
      {(!!profile.events.length || !!d.event) && (
        <label htmlFor={eventId} className="block">
          <span className="mb-1.5 block text-sm font-bold text-ink-2">Met at</span>
          <select id={eventId} value={d.event} onChange={set('event')} className="w-full rounded-xl border border-line bg-surface px-4 py-3 outline-none focus:border-accent">
            <option value="">No event</option>
            {[...new Set([d.event, lead.event, ...profile.events.map((e) => e.name)])].filter(Boolean).map((n) => <option key={n} value={n}>{eventsOf(n).join(' and ')}</option>)}
          </select>
        </label>
      )}
      <label htmlFor={typeId} className={`block ${profile.events.length || d.event ? '' : 'lg:col-span-2'}`}>
        <span className="mb-1.5 block text-sm font-bold text-ink-2">Lead type</span>
        <select id={typeId} value={d.lead_type} onChange={set('lead_type')} className="w-full rounded-xl border border-line bg-surface px-4 py-3 outline-none focus:border-accent">
          {[...new Set([...profile.leadTypes, d.lead_type])].map((t) => <option key={t}>{t}</option>)}
        </select>
      </label>
    </section>
  )

  return (
    <>
      <motion.div className="fixed inset-0 z-40 bg-black/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close} />
      <motion.div layoutId={'lead-' + lead.id} role="dialog" aria-modal aria-labelledby="lead-title"
        className="fixed inset-x-0 bottom-0 z-50 flex max-h-[94dvh] flex-col overflow-hidden rounded-t-2xl bg-bg shadow-2xl ring-1 ring-line md:inset-0 md:m-auto md:h-[min(88dvh,820px)] md:w-[min(1080px,calc(100%-3rem))] md:rounded-2xl"
        transition={{ type: 'spring', bounce: 0.1, duration: 0.45 }}>
        <div className="flex items-start gap-4 border-b border-line p-5 md:items-center md:px-8">
          <FitRing fit={d.fit} temp={d.temp} size={72} />
          <div className="min-w-0 flex-1">
            <h2 id="lead-title" className="font-display text-2xl font-extrabold leading-tight wrap-break-word md:text-3xl">{d.name || d.company || 'Unread photo'}</h2>
            <p className="text-left text-ink-2">{[d.job_title, d.company].filter(Boolean).join(' at ')}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-3"><TempBadge temp={d.temp} /> <span>{d.lead_type && !unread ? `${d.lead_type}, ` : ''}{ago(d.createdAt)}{d.event ? ` at ${lastEvent(d.event)}` : ''}{d.by ? ` by ${d.by}` : ''}</span></div>
          </div>
          <button ref={closeBtn} onClick={close} aria-label="Close" className="grid size-11 shrink-0 place-items-center self-start rounded-xl text-ink-2 hover:bg-sunken"><XIcon size={22} /></button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto md:grid md:grid-cols-[5fr_6fr] md:grid-rows-[minmax(0,1fr)] md:overflow-hidden">
          <div className={`grid content-start gap-6 p-5 ${writing ? 'max-md:hidden' : ''} md:overflow-y-auto md:border-r md:border-line md:p-8`}>
            {unread && picture}
            <div className="flex flex-wrap gap-2 empty:hidden">
              <Action href={phone ? 'tel:' + phone.replace(/[^\d+]/g, '') : ''} icon={<PhoneIcon size={22} />} label="Call" />
              <Action onClick={waLink(d.phone) ? () => write('chat') : undefined} icon={<WhatsappLogoIcon size={22} />} label="WhatsApp" />
              <Action onClick={d.name || d.company || d.email ? () => write('mail') : undefined} icon={<EnvelopeSimpleIcon size={22} />} label="Email" />
              <Action href={d.website ? siteUrl(d.website) : ''} onClick={visit} icon={<GlobeIcon size={22} />} label={site?.for === d.website && site.result === 'checking' ? 'Checking' : 'Website'} />
              <Action href={d.linkedin ? siteUrl(d.linkedin) : ''} icon={<LinkedinLogoIcon size={22} />} label="LinkedIn" />
            </div>

            {site?.for === d.website && site.result === 'other' && (
              <Notice>The saved address did not answer, so LeadLens opened <a className="font-bold underline underline-offset-4" href={site.url} target="_blank" rel="noreferrer">{new URL(site.url).hostname}</a> instead.</Notice>
            )}
            {site?.for === d.website && site.result === 'unsure' && (
              <Notice tone="error">
                This website could not be reached. The address may be old.
                <span className="mt-1 flex flex-wrap gap-x-5">
                  <a className="inline-flex min-h-11 items-center font-bold underline underline-offset-4" href={searchUrl(d.company, d.website)} target="_blank" rel="noreferrer">Search on Google</a>
                  <a className="inline-flex min-h-11 items-center font-bold underline underline-offset-4" href={site.url} target="_blank" rel="noreferrer">Open anyway</a>
                </span>
              </Notice>
            )}
            {auto && (
              <Notice tone={auto.error ? 'error' : 'info'} action={
                <span className="flex shrink-0 flex-col items-end">
                  {auto.error && <button className="min-h-11 font-bold underline underline-offset-4" disabled={!!busy} onClick={() => void autoMail(false)}>Try again</button>}
                  <button className="min-h-11 font-bold underline underline-offset-4" disabled={!!busy} onClick={() => void autoMail(true)}>{busy === 'mail' ? 'Saving' : 'Don\u2019t send'}</button>
                </span>}>
                <span className="block text-left wrap-anywhere">{auto.error
                  ? <>The automatic email to {auto.to} was not sent. {auto.error}</>
                  : !profile.mail.auto.on ? <>An email to {auto.to} is waiting. Automatic emails are off, so it will not go until you turn them on.</>
                  : <>Follow-up email goes out by itself {whenText(auto)}, to {auto.to}.</>}</span>
              </Notice>
            )}
            {(d.emailed || d.messaged) && (
              <p className="-mt-3 text-left text-sm text-ink-3">{[d.emailed && `Emailed ${since(d.emailed)}`, d.messaged && `Messaged ${since(d.messaged)}`].filter(Boolean).join(', ')}.</p>
            )}

            {(d.why || d.pitch) && (
              <div>
                {d.why && <p className="text-lg leading-snug">{d.why}</p>}
                {d.pitch && <p className="mt-2 whitespace-pre-line text-ink-2">{d.pitch}</p>}
              </div>
            )}

            {scored && (
              <section aria-label="Score breakdown">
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
            {!unread && picture}
          </div>

          <div className="grid content-start gap-8 p-5 md:overflow-y-auto md:p-8">
            {writing && version && drafts[writing]
              ? <MailDraft key={writing} channel={writing} kind={version} setKind={setVersion}
                  to={writing === 'chat' ? d.phone : d.email} setTo={(v) => { setAsk(''); setD({ ...d, [writing === 'chat' ? 'phone' : 'email']: v }) }}
                  draft={drafts[writing][version]} personalise={(t) => personalise(d, t, writing)}
                  setDraft={(t) => { setAsk(''); setUnsent((u) => [...new Set([...u, writing])]); setDrafts((x) => ({ ...x, [writing]: { ...x[writing]!, [version]: t } })) }}
                  sentOn={writing === 'chat' ? d.messaged : d.emailed} onNotSent={() => void contacted(writing, '')}
                  onBack={() => setWriting(null)} onCopied={() => used(writing)} onHandedOver={() => { used(writing); void contacted(writing, fmtDate(Date.now())) }} />
              : unread ? [details, followUp] : [followUp, details]}
          </div>
        </div>

        {(!writing || ask || msg || dirty) && <div className="grid gap-3 border-t border-line p-4 md:px-8">
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          {ask ? (
            <div role="alertdialog" aria-labelledby="lead-ask" className="flex flex-wrap items-center justify-end gap-2">
              <p id="lead-ask" className="w-full text-left font-bold sm:w-auto sm:flex-1">{ask === 'leave' ? 'Save your changes first?' : ask === 'mail' ? 'Close without using this message? The draft is not kept.' : 'Delete this lead? This cannot be undone.'}</p>
              {ask === 'leave' ? (
                <>
                  <Button variant="quiet" onClick={() => { if (unsent.length) { setD(lead); setAsk('mail') } else setOpen(null) }} disabled={!!busy}>Discard</Button>
                  <Button autoFocus onClick={() => act('save', true)} busy={busy === 'save'}>Save and close</Button>
                </>
              ) : ask === 'mail' ? (
                <>
                  <Button variant="quiet" onClick={() => setOpen(null)}>Discard</Button>
                  <Button autoFocus onClick={() => { setAsk(''); setWriting(unsent[0]) }}>Keep writing</Button>
                </>
              ) : (
                <>
                  <Button autoFocus variant="quiet" onClick={() => setAsk('')} disabled={!!busy}>Keep it</Button>
                  <Button variant="danger" onClick={() => act('delete')} busy={busy === 'delete'}>Delete for good</Button>
                </>
              )}
            </div>
          ) : (
            <div className="flex gap-2">
              <Button variant="quiet" className="px-4 md:-ml-4" onClick={() => setAsk('delete')} disabled={!!busy} aria-label="Delete lead" icon={<TrashIcon size={20} />} />
              <Button variant="ghost" className="md:ml-auto" onClick={() => act('score')} busy={busy === 'score'} disabled={!!busy} icon={<ArrowClockwiseIcon size={18} />}>Re-score</Button>
              <Button className="flex-1 md:flex-none" onClick={() => act('save')} busy={busy === 'save'} disabled={!dirty || !!busy}>Save changes</Button>
            </div>
          )}
        </div>}
      </motion.div>
    </>
  )
}

export function LeadSheet() {
  const { open, leads, jobs } = useApp()
  const lead = leads.find((l) => l.id === open) ?? jobs.flatMap((j) => j.leads ?? []).find((l) => l.id === open)
  const id = lead?.id

  // While a lead is open the page behind it cannot be scrolled or tabbed into. Closing returns focus to its row.
  useEffect(() => {
    const shell = document.getElementById('shell')
    if (!id || !shell) return
    shell.inert = true
    document.documentElement.style.overflow = 'hidden'
    return () => {
      shell.inert = false
      document.documentElement.style.overflow = ''
      document.querySelector<HTMLElement>(`[data-lead="${CSS.escape(id)}"]`)?.focus({ preventScroll: true })
    }
  }, [id])

  return <AnimatePresence>{lead && <Sheet key={lead.id} lead={lead} />}</AnimatePresence>
}

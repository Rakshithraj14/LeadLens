import { GlobeIcon, ImageIcon, PencilSimpleIcon } from '@phosphor-icons/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { encode } from 'uqr'
import { useApp } from '../app/ctx'
import { DARK, NEUTRAL, linkedinUrl, loadCard, paint, site, storeCard, websiteUrl, Card as CardData } from '../core/card'
import { fetchBrand, openLogo } from '../lib/brand'
import { Button, Field, Notice, Panel, PanelBody, Row } from '../ui/kit'

/** Dark squares on lit ones, like a grid of chips. The lit shades are all bright enough for any camera. */
function Qr({ text, tones }: { text: string; tones: string[] }) {
  const { size, paths } = useMemo(() => {
    const { data, size } = encode(text, { ecc: 'M', border: 4 })
    const paths = ['', '', '', ''] // three shades, then the dark squares
    data.forEach((row, y) => row.forEach((on, x) => {
      // The border and the three corner squares stay one colour: cameras look for those first.
      const at = (v: number) => (v < 12 ? 0 : v >= size - 12 ? 2 : 1)
      const plain = x < 4 || y < 4 || x >= size - 4 || y >= size - 4 || (at(x) !== 1 && at(y) !== 1 && !(at(x) === 2 && at(y) === 2))
      const n = plain ? 0 : (x * 73 + y * 151 + x * y * 31) % 11
      paths[on ? 3 : n < 6 ? 0 : n < 9 ? 1 : 2] += `M${x} ${y}h1v1h-1z`
    }))
    return { size, paths }
  }, [text])
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="QR code that opens your company website" className="w-full">
      <rect width={size} height={size} fill={tones[0]} />
      {paths.map((d, i) => <path key={i} d={d} fill={tones[i] ?? DARK} />)}
    </svg>
  )
}

/** Circuit traces that run off the card's edge. */
const Traces = () => (
  <svg aria-hidden viewBox="0 0 460 96" className="block w-full opacity-55" fill="none" stroke="currentColor" strokeWidth="4.5">
    <path d="M22 26H212L232 6H460M72 58H262L282 38H460M122 90H312L332 70H460" />
    <circle cx="13" cy="26" r="8" /><circle cx="63" cy="58" r="8" /><circle cx="113" cy="86" r="8" />
  </svg>
)

export function VisitingCard({ c }: { c: CardData }) {
  const p = useMemo(() => paint(c.color), [c.color])
  const web = websiteUrl(c.website)
  const host = web && site(web).split('/')[0]
  const first = c.name.trim().split(/\s+/)[0].toLowerCase()
  const rows = [
    ['TEL', c.phone], ['MAIL', c.email],
    ['IN', c.linkedin.trim() && site(linkedinUrl(c.linkedin)).replace(/^linkedin\.com\/in\//i, '')],
  ].filter(([, v]) => v.trim())

  return (
    <article aria-label="Your visiting card" className="@container">
      <div className="grid overflow-hidden rounded-2xl @xl:grid-cols-[1.18fr_1fr]" style={{ background: DARK }}>
        <div className="relative flex min-w-0 flex-col p-7 pb-0 @xl:p-8 @xl:pb-0" style={{ color: p.ink, background: `linear-gradient(135deg, ${p.panel[0]}, ${p.panel[1]} 38%, ${p.panel[2]})` }}>
          <span aria-hidden className="absolute left-3 top-3 size-4 border-l-[3px] border-t-[3px] border-current opacity-55" />
          {c.logo && <img src={c.logo} alt={c.company ? `${c.company} logo` : 'Company logo'} className={`mb-5 h-14 max-w-44 self-start rounded-lg object-contain ${c.plate && 'p-1.5'}`} style={{ background: c.plate || undefined }} />}
          <p className={`font-display text-[1.75rem] font-extrabold leading-[1.1] tracking-[-0.02em] wrap-anywhere ${c.name.trim() ? '' : 'opacity-60'}`} style={{ textAlign: 'left' }}>{c.name.trim() || 'Your name'}</p>
          {(c.title.trim() || c.company.trim()) && (
            <p className="mt-1.5 font-medium leading-snug wrap-anywhere" style={{ textAlign: 'left' }}>{c.title}{c.title.trim() && c.company.trim() && <br />}<b>{c.company}</b></p>
          )}
          {first && <p aria-hidden className="mt-6 font-mono text-sm font-bold wrap-anywhere" style={{ textAlign: 'left' }}>$ {host || 'card'} <span className="whitespace-nowrap">--connect</span> {first}_</p>}
          <dl className="mb-6 mt-4 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5">
            {rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="rounded-md px-2 py-0.5 text-center font-mono text-sm font-bold" style={{ background: DARK, color: p.chipText }}>{k}</dt>
                <dd className="font-bold leading-tight wrap-anywhere">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="-mr-7 mt-auto pb-6 @xl:-mr-8"><Traces /></div>
        </div>
        <div className="grid content-center justify-items-center gap-4 p-6" style={{ color: p.chipText }}>
          {web ? <>
            <div className="w-full max-w-80"><Qr text={web} tones={p.qr} /></div>
            <p className="flex items-center gap-2.5 font-mono font-bold"><span aria-hidden className="size-2 bg-white" />visit our website_</p>
          </> : <p className="py-10 text-center font-medium">Add your company website to get your QR code.</p>}
        </div>
      </div>
    </article>
  )
}

/** Enough for a card worth showing. The rest is optional. */
const isFilled = (c: CardData) => !!(c.name.trim() && c.company.trim() && websiteUrl(c.website) && (c.phone.trim() || c.email.trim()))

/** The card and the details on it. Saved as the user types. The details fold away once they are filled in. */
export function MyCard() {
  const { choice, demo, me, profile, rename, tab, user } = useApp()
  const [c, setC] = useState<CardData>(() => {
    const saved = loadCard()
    return saved ? { ...saved, name: saved.name || me, website: saved.website || profile.website } : CardData.parse({ name: me, company: profile.company, website: profile.website, email: user.email })
  })
  const [error, setError] = useState('')
  const [badMail, setBadMail] = useState(false)
  const [looking, setLooking] = useState(false)
  const [note, setNote] = useState('')
  const [editing, setEditing] = useState(() => !isFilled(c))
  if (editing && tab !== 'settings' && isFilled(c)) setEditing(false) // left for another tab
  const card = useRef<HTMLDivElement>(null)
  const form = useRef<HTMLDivElement>(null)
  const edit = useRef<HTMLButtonElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const latest = useRef(c) // a logo arrives seconds later, when the user may have typed more

  function set(patch: Partial<CardData>) {
    const next = { ...latest.current, ...patch }
    latest.current = next
    setC(next)
    setError(demo || storeCard(next) ? '' : 'This browser could not save your card. Free some space, or allow LeadLens to store data.')
    if (patch.name !== undefined && choice.kind !== 'google') rename(patch.name)
  }
  async function pickLogo(f?: File) {
    if (!f) return
    setNote('')
    try { const { color, ...logo } = await openLogo(f); set({ ...logo, color: color ?? NEUTRAL }) }
    catch (e) { setError(e instanceof Error ? e.message : 'That file could not be opened.') }
  }
  /** Get the logo and colour from the company website. On its own (`asked` false) it never replaces what the user chose. */
  async function look(asked: boolean) {
    const web = websiteUrl(latest.current.website)
    if (!web || looking || (!asked && (demo || latest.current.logo || latest.current.lookedUp === web))) return
    setLooking(true); setNote('')
    try {
      const found = await fetchBrand(web)
      const now = latest.current
      if (websiteUrl(now.website) !== web || (!asked && now.logo)) return
      if (found) {
        const { color, ...logo } = found
        set({ ...logo, lookedUp: web, ...((asked || now.color === CardData.parse({}).color) && { color: color ?? NEUTRAL }) })
      } else {
        if (navigator.onLine !== false) set({ lookedUp: web })
        setNote(`No sharp logo found on ${site(web)}. Add it from a file.`)
      }
    } finally { setLooking(false) }
  }
  const lookOnce = useRef(look)
  useEffect(() => { void lookOnce.current(false) }, [])
  function open() {
    flushSync(() => setEditing(true))
    form.current?.focus({ preventScroll: true })
    form.current?.scrollIntoView({ block: 'start' })
  }
  function done() {
    const wrong = form.current?.querySelector<HTMLElement>('[aria-invalid="true"], input:invalid:not([required])')
    if (wrong) return wrong.focus()
    flushSync(() => setEditing(false))
    edit.current?.focus({ preventScroll: true })
    card.current?.scrollIntoView({ block: 'nearest' })
  }
  const field = (k: keyof CardData) => ({ value: c[k], maxLength: 100, onChange: (e: { target: { value: string } }) => set({ [k]: e.target.value }) })

  return (
    <div className="grid grid-cols-1 gap-6">
      <div ref={card} className="scroll-mt-22"><VisitingCard c={c} /></div>
      {!editing ? (
        <Panel>
          <Row title="Card details" hint="Name, contact details, logo and colour.">
            <Button ref={edit} variant="ghost" aria-expanded={false} icon={<PencilSimpleIcon size={18} />} onClick={open}>Edit details</Button>
          </Row>
        </Panel>
      ) : (
      <div ref={form} tabIndex={-1} className="scroll-mt-22 outline-none">
      <Panel title="Card details" hint={demo ? 'The demo does not save these.' : 'Saved on this device as you type.'}>
        <PanelBody className="sm:grid-cols-2">
          <Field label="Your name" autoComplete="name" required className="sm:col-span-2" hint={choice.kind === 'google' ? undefined : 'Also shown as “Scanned by” on each lead, and used to sign your messages.'} {...field('name')} />
          <Field label="Job title" autoComplete="organization-title" {...field('title')} />
          <Field label="Company" autoComplete="organization" {...field('company')} />
          <Field label="Mobile number" type="tel" autoComplete="tel" hint="Start with your country code, like +91." {...field('phone')} />
          <Field label="Work email" type="email" autoComplete="email" error={badMail ? 'This does not look like a full email address.' : undefined}
            onBlur={(e) => setBadMail(!!e.target.value && !e.target.validity.valid)} {...field('email')} />
          <Field label="Company website" inputMode="url" autoComplete="url" hint="Your QR code opens this." error={c.website.trim() && !websiteUrl(c.website) ? 'Enter a full address, like example.com.' : undefined} onBlur={() => void look(false)} {...field('website')} />
          <Field label="LinkedIn (optional)" inputMode="url" placeholder="linkedin.com/in/you" {...field('linkedin')} />
        </PanelBody>
        <PanelBody>
          <p className="font-bold">Logo and colour</p>
          <div className="flex flex-wrap items-center gap-3">
            <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void pickLogo(e.target.files?.[0]); e.target.value = '' }} />
            <Button variant="ghost" icon={<GlobeIcon size={20} />} busy={looking} disabled={!websiteUrl(c.website)} onClick={() => void look(true)}>{looking ? 'Getting logo' : 'Get from website'}</Button>
            <Button variant="ghost" icon={<ImageIcon size={20} />} onClick={() => file.current?.click()}>Choose a file</Button>
            {c.logo && <Button variant="quiet" onClick={() => set({ logo: '', plate: '' })}>Remove</Button>}
            <label className="flex min-h-12 cursor-pointer items-center gap-3 font-bold sm:ml-auto">
              Card colour
              <input type="color" value={c.color} onChange={(e) => set({ color: e.target.value })} className="h-11 w-14 cursor-pointer rounded-lg border border-line bg-transparent p-1" />
            </label>
          </div>
          <p className="text-sm text-ink-2">LeadLens gets both from your company website. If the site does not allow that, it sends the website’s name to two public logo services, apistemic and icon.horse. Logos by <a href="https://logos.apistemic.com" target="_blank" rel="noopener" className="font-bold underline underline-offset-4 hover:text-ink">apistemic logos</a>.</p>
          {note && <Notice>{note}</Notice>}
        </PanelBody>
        <PanelBody><div><Button onClick={done}>Done</Button></div></PanelBody>
      </Panel>
      </div>
      )}
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  )
}

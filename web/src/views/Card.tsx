import { ImageIcon } from '@phosphor-icons/react'
import { useMemo, useRef, useState } from 'react'
import { encode } from 'uqr'
import { useApp } from '../app/ctx'
import { DARK, canShare, linkedinUrl, loadCard, paint, readLogo, site, storeCard, vcard, Card as CardData } from '../core/card'
import { Button, Field, Notice, Panel, PanelBody } from '../ui/kit'

/** Dark squares on lit ones, like a grid of chips. The lit shades are all bright enough for any camera. */
function Qr({ text, tones }: { text: string; tones: string[] }) {
  const { size, paths } = useMemo(() => {
    const { data, size } = encode(text, { ecc: 'L', border: 4 })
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
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="QR code that saves your contact" className="w-full">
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
  const host = site(c.website).split('/')[0]
  const first = c.name.trim().split(/\s+/)[0].toLowerCase()
  const rows = [
    ['TEL', c.phone], ['MAIL', c.email], ['WEB', site(c.website)],
    ['IN', c.linkedin.trim() && site(linkedinUrl(c.linkedin)).replace(/^linkedin\.com\/in\//i, '')], ['LOC', c.place],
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
          {first && <p aria-hidden className="mt-6 font-mono text-sm font-bold wrap-anywhere" style={{ textAlign: 'left' }}>$ {host || 'card'} --connect {first}_</p>}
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
          {canShare(c) ? <>
            <div className="w-full max-w-80"><Qr text={vcard(c)} tones={p.qr} /></div>
            <p className="flex items-center gap-2.5 font-mono font-bold"><span aria-hidden className="size-2 bg-white" />scan to connect_</p>
          </> : <p className="py-10 text-center font-medium">Add your name and a phone number or email to get your QR code.</p>}
        </div>
      </div>
    </article>
  )
}

/** Shrink a logo to what the card needs, and read its colour. */
async function openLogo(file: File) {
  const img = new Image()
  const src = URL.createObjectURL(file)
  try {
    img.src = src
    await img.decode().catch(() => { throw new Error('That file could not be opened. Use a PNG, JPG or SVG logo.') })
    const [w, h] = [img.naturalWidth || 400, img.naturalHeight || 400] // some SVGs have no size of their own
    const scale = 400 / Math.max(w, h)
    const k = document.createElement('canvas')
    k.width = Math.max(1, Math.round(w * scale)); k.height = Math.max(1, Math.round(h * scale))
    const g = k.getContext('2d')!
    g.drawImage(img, 0, 0, k.width, k.height)
    return { logo: k.toDataURL('image/png'), ...readLogo(g.getImageData(0, 0, k.width, k.height).data, k.width) }
  } finally { URL.revokeObjectURL(src) }
}

/** The card and the details on it. Saved as the user types. */
export function MyCard() {
  const { choice, demo, me, profile, rename, user } = useApp()
  const [c, setC] = useState<CardData>(() => {
    const saved = loadCard()
    return saved ? { ...saved, name: saved.name || me } : CardData.parse({ name: me, company: profile.company, website: profile.website, email: user.email })
  })
  const [error, setError] = useState('')
  const [badMail, setBadMail] = useState(false)
  const file = useRef<HTMLInputElement>(null)

  function set(patch: Partial<CardData>) {
    const next = { ...c, ...patch }
    setC(next)
    setError(demo || storeCard(next) ? '' : 'This browser could not save your card. Free some space, or allow LeadLens to store data.')
    if (patch.name !== undefined && choice.kind !== 'google') rename(patch.name)
  }
  async function pickLogo(f?: File) {
    if (!f) return
    try { const { color, ...logo } = await openLogo(f); set({ ...logo, ...(color && { color }) }) }
    catch (e) { setError(e instanceof Error ? e.message : 'That file could not be opened.') }
  }
  const field = (k: keyof CardData) => ({ value: c[k], maxLength: 100, onChange: (e: { target: { value: string } }) => set({ [k]: e.target.value }) })

  return (
    <div className="grid grid-cols-1 gap-6">
      <VisitingCard c={c} />
      <Panel title="Card details" hint={demo ? 'The demo does not save these.' : 'Saved on this device as you type. Anyone who scans your card gets all of them except the logo.'}>
        <PanelBody className="sm:grid-cols-2">
          <Field label="Your name" autoComplete="name" required className="sm:col-span-2" hint={choice.kind === 'google' ? undefined : 'Also shown as “Scanned by” on each lead, and used to sign your messages.'} {...field('name')} />
          <Field label="Job title" autoComplete="organization-title" {...field('title')} />
          <Field label="Company" autoComplete="organization" {...field('company')} />
          <Field label="Mobile number" type="tel" autoComplete="tel" hint="Start with your country code, like +91." {...field('phone')} />
          <Field label="Work email" type="email" autoComplete="email" error={badMail ? 'This does not look like a full email address.' : undefined}
            onBlur={(e) => setBadMail(!!e.target.value && !e.target.validity.valid)} {...field('email')} />
          <Field label="Website (optional)" inputMode="url" autoComplete="url" {...field('website')} />
          <Field label="LinkedIn (optional)" inputMode="url" placeholder="linkedin.com/in/you" {...field('linkedin')} />
          <Field label="City and country (optional)" className="sm:col-span-2" {...field('place')} />
        </PanelBody>
        <PanelBody>
          <div className="flex flex-wrap items-center gap-3">
            <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void pickLogo(e.target.files?.[0]); e.target.value = '' }} />
            <Button variant="ghost" icon={<ImageIcon size={20} />} onClick={() => file.current?.click()}>{c.logo ? 'Change logo' : 'Add company logo'}</Button>
            {c.logo && <Button variant="quiet" onClick={() => set({ logo: '', plate: '' })}>Remove</Button>}
            <label className="flex min-h-12 cursor-pointer items-center gap-3 font-bold sm:ml-auto">
              Card colour
              <input type="color" value={c.color} onChange={(e) => set({ color: e.target.value })} className="h-11 w-14 cursor-pointer rounded-lg border border-line bg-transparent p-1" />
            </label>
          </div>
          <p className="text-sm text-ink-2">The card takes its colour from your logo. You can change it.</p>
        </PanelBody>
      </Panel>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  )
}

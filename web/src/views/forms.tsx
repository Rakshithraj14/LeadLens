import { ArrowSquareOutIcon, CheckIcon, EnvelopeSimpleIcon, PlusIcon, SparkleIcon, TrashIcon, WarningIcon, WhatsappLogoIcon } from '@phosphor-icons/react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { AiSettings, PRESETS, aiErrorText, callAI, checkAI, listModels, presetOf } from '../core/ai'
import { parseJSON } from '../core/lead'
import { TAGS, mailError, templates, type Channel, type MailKind } from '../core/mail'
import { Criterion, DEFAULT_CRITERIA, DEFAULT_LEAD_TYPES, DEFAULT_MAIL, NOT_RELEVANT, Profile, type MailSettings, type Region, type Template } from '../core/profile'
import { criteriaPrompt } from '../core/prompts'
import { Button, Field, Notice, Segmented } from '../ui/kit'

/* ---------------------------------------------------------------- company */

export interface CompanyDraft { company: string; website: string; offer: string; idealCustomer: string; event: string; primary: string; secondary: string }

export const companyDraft = (p: Profile | null): CompanyDraft => ({
  company: p?.company ?? '', website: p?.website ?? '', offer: p?.offer ?? '', idealCustomer: p?.idealCustomer ?? '', event: p?.event ?? '',
  primary: p?.regions[0]?.places.join(', ') ?? '', secondary: p?.regions[1]?.places.join(', ') ?? '',
})

const places = (s: string) => s.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean)

export function regionsFrom(d: CompanyDraft, criteria: Criterion[]): Region[] {
  const max = criteria.find((c) => c.key === 'region')?.max ?? 10
  const out: Region[] = []
  if (places(d.primary).length) out.push({ label: 'Primary', points: max, places: places(d.primary) })
  if (places(d.secondary).length) out.push({ label: 'Secondary', points: Math.round(max * 0.7), places: places(d.secondary) })
  return out
}

export function companyErrors(d: CompanyDraft) {
  return {
    company: d.company.trim() ? '' : 'Enter your company name.',
    offer: d.offer.trim().length >= 10 ? '' : 'Describe what you sell in a sentence or two.',
    idealCustomer: d.idealCustomer.trim().length >= 5 ? '' : 'Describe who you want to meet.',
  }
}

export function CompanyForm({ d, set, showErrors }: { d: CompanyDraft; set: (d: CompanyDraft) => void; showErrors: boolean }) {
  const e = showErrors ? companyErrors(d) : { company: '', offer: '', idealCustomer: '' }
  const f = (k: keyof CompanyDraft) => ({ value: d[k], onChange: (ev: { target: { value: string } }) => set({ ...d, [k]: ev.target.value }) })
  return (
    <div className="grid gap-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Company name" autoComplete="organization" error={e.company} {...f('company')} />
        <Field label="Website" placeholder="example.com" inputMode="url" {...f('website')} />
      </div>
      <Field multiline label="What you sell" hint="The AI uses this to judge how much each contact needs you." error={e.offer}
        placeholder="Managed GPU compute for AI training and inference, cheaper than the big clouds." {...f('offer')} />
      <Field multiline label="Who you want to meet" error={e.idealCustomer}
        placeholder="AI startups, telecom and fintech teams, research labs that run large models." {...f('idealCustomer')} />
      <Field label="Where you are meeting people" hint="Optional. Helps with local phone numbers." placeholder="GITEX 2026, Dubai" {...f('event')} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Main target regions" hint="Countries, cities or phone codes." placeholder="UAE, Dubai, +971" {...f('primary')} />
        <Field label="Secondary regions" hint="Optional. Scored a little lower." placeholder="Saudi Arabia, India, +966, +91" {...f('secondary')} />
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- AI provider */

const NO_EYES = 'This model cannot see photos, so LeadLens reads the text on your device and sends that. A model that sees photos is more accurate.'

type Check = { state: 'idle' | 'busy' | 'ok' | 'error'; text?: string; vision?: boolean }

export function AiForm({ ai, set, onChecked }: { ai: AiSettings; set: (a: AiSettings) => void; onChecked?: (ok: boolean) => void }) {
  const preset = presetOf(ai.preset)
  const [check, setCheck] = useState<Check>({ state: 'idle' })
  const [models, setModels] = useState<string[]>([])
  const listId = useId()
  const selectId = useId()
  const custom = preset.id === 'custom' || preset.id === 'ollama'

  /** Any edit makes the last connection check out of date. */
  function edit(patch: Partial<AiSettings>) {
    const other = 'preset' in patch || 'model' in patch || 'baseUrl' in patch // a different model may see photos
    set({ ...ai, ...(other && { vision: true }), ...patch })
    setCheck({ state: 'idle' })
    if (patch.preset) setModels([])
    onChecked?.(false)
  }

  async function run() {
    setCheck({ state: 'busy' })
    try {
      const found = await listModels(ai).catch(() => [] as string[])
      setModels(found)
      let next = ai
      if (!ai.model && !preset.models.extract.length && found.length) next = { ...ai, model: found[0] }
      const { vision } = await checkAI(next)
      set({ ...next, vision })
      setCheck({ state: 'ok', vision, text: vision ? 'Connected. This model can read photos.' : NO_EYES })
      onChecked?.(true)
    } catch (e) {
      setCheck({ state: 'error', text: aiErrorText(e) })
      onChecked?.(false)
    }
  }

  return (
    <div className="grid gap-5">
      <label htmlFor={selectId} className="block">
        <span className="mb-1.5 block text-sm font-bold text-ink-2">AI provider</span>
        <select id={selectId} value={ai.preset} onChange={(e) => edit({ preset: e.target.value, apiKey: '', model: '', scoreModel: '', baseUrl: '' })}
          className="w-full appearance-none rounded-xl border border-line bg-surface px-4 py-3 text-ink outline-none focus:border-accent">
          {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </label>
      {custom && <Field label="API address" placeholder="https://api.example.com/v1" value={ai.baseUrl || preset.baseUrl} onChange={(e) => edit({ baseUrl: e.target.value })} inputMode="url" />}
      <div>
        <Field label={preset.needsKey ? 'API key' : 'API key (optional)'} type="password" autoComplete="off" spellCheck={false}
          value={ai.apiKey} onChange={(e) => edit({ apiKey: e.target.value.trim() })}
          hint="Stored only on this device. Sent only to the provider above." />
        {preset.keyUrl && (
          <a href={preset.keyUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-bold text-ink-2 underline decoration-line underline-offset-4 hover:text-ink">
            Get a {preset.label} key <ArrowSquareOutIcon size={14} />
          </a>
        )}
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Model for reading cards" list={listId} placeholder={preset.models.extract[0] ?? 'Choose after checking'} value={ai.model}
          onChange={(e) => edit({ model: e.target.value })} hint="Best with a model that sees images." />
        <Field label="Model for scoring" list={listId} placeholder={preset.models.score[0] ?? 'Same as reading'} value={ai.scoreModel}
          onChange={(e) => edit({ scoreModel: e.target.value })} hint="A stronger model scores more consistently." />
        <datalist id={listId}>{models.map((m) => <option key={m} value={m} />)}</datalist>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" busy={check.state === 'busy'} onClick={run} disabled={preset.needsKey && !ai.apiKey}>
          {check.state === 'busy' ? 'Checking' : 'Check connection'}
        </Button>
        {models.length > 0 && <span className="text-sm text-ink-3">{models.length} models available</span>}
      </div>
      {check.state === 'ok' && <Notice tone={check.vision ? 'ok' : 'info'}>{check.vision ? <CheckIcon className="mr-1 inline" /> : <WarningIcon className="mr-1 inline" />}{check.text}</Notice>}
      {check.state === 'idle' && !ai.vision && <Notice>{NO_EYES} Tap Check connection to test it again.</Notice>}
      {check.state === 'error' && <Notice tone="error">{check.text}</Notice>}
    </div>
  )
}

/* ---------------------------------------------------------------- scoring */

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30) || 'criterion'

/** Ask the AI to design criteria for this business. Falls back to the defaults when it cannot. */
export async function suggestCriteria(ai: AiSettings, d: CompanyDraft): Promise<{ criteria: Criterion[]; leadTypes: string[] }> {
  const reply = parseJSON(await callAI(ai, 'score', criteriaPrompt({ company: d.company, website: d.website, offer: d.offer, idealCustomer: d.idealCustomer })))
  const r = reply as { criteria?: unknown[]; leadTypes?: unknown[] } | null
  const criteria = (r?.criteria ?? []).map((c) => {
    const x = c as Record<string, unknown>
    const label = String(x.label ?? x.key ?? '').trim()
    return { key: x.key === 'region' ? 'region' : slug(String(x.key ?? label)), label, max: Math.max(1, Math.round(Number(x.max) || 0)), guide: String(x.guide ?? '').trim() }
  }).filter((c) => c.label && c.guide)
  if (!criteria.some((c) => c.key === 'region')) throw new Error('No region criterion')
  // Rescale weights so they add up to exactly 100.
  const sum = criteria.reduce((s, c) => s + c.max, 0)
  criteria.forEach((c) => { c.max = Math.max(1, Math.round((c.max * 100) / sum)) })
  criteria[0].max += 100 - criteria.reduce((s, c) => s + c.max, 0)
  const types = (r?.leadTypes ?? []).map((t) => String(t).trim()).filter((t) => t && t.toLowerCase() !== 'not relevant').slice(0, 6)
  return { criteria: criteria.map((c) => Criterion.parse(c)), leadTypes: [...(types.length ? types : DEFAULT_LEAD_TYPES.slice(0, -1)), NOT_RELEVANT] }
}

export function CriteriaEditor({ criteria, set, leadTypes, setLeadTypes, ai, draft, autoSuggest }: {
  criteria: Criterion[]; set: (c: Criterion[]) => void; leadTypes: string[]; setLeadTypes: (t: string[]) => void; ai?: AiSettings; draft?: CompanyDraft; autoSuggest?: boolean
}) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [typesText, setTypesText] = useState<string | null>(null) // raw text while typing, so commas survive
  const started = useRef(false)
  const total = criteria.reduce((s, c) => s + (Number(c.max) || 0), 0)
  const upd = (i: number, patch: Partial<Criterion>) => set(criteria.map((c, j) => (j === i ? { ...c, ...patch } : c)))

  async function suggest() {
    if (!ai || !draft) return
    setBusy(true); setErr('')
    try {
      const s = await suggestCriteria(ai, draft)
      set(s.criteria); setLeadTypes(s.leadTypes)
    } catch (e) {
      setErr(e instanceof Error && e.message === 'No region criterion' ? 'The suggestion was incomplete. Try again, or edit the criteria below.' : aiErrorText(e))
    } finally { setBusy(false) }
  }

  useEffect(() => {
    if (!autoSuggest || started.current) return
    started.current = true
    void suggest()
  })

  return (
    <div className="grid gap-4">
      {ai && draft && (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="ghost" icon={<SparkleIcon weight="fill" size={18} />} busy={busy} onClick={suggest}>
            {busy ? 'Writing criteria for your business' : 'Suggest criteria for my business'}
          </Button>
          <Button variant="quiet" onClick={() => { set(DEFAULT_CRITERIA); setLeadTypes(DEFAULT_LEAD_TYPES) }}>Use the defaults</Button>
        </div>
      )}
      {err && <Notice tone="error">{err}</Notice>}
      <fieldset disabled={busy} className={`grid gap-4 transition ${busy ? 'opacity-50' : ''}`}>
      <div>
        <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden>
          {criteria.filter((c) => c.max > 0).map((c, i) => <span key={c.key} className="h-full bg-accent transition-all" style={{ flexGrow: c.max, flexBasis: 0, opacity: Math.max(0.25, 1 - i * 0.15) }} />)}
        </div>
        <p className={`tabular mt-2 text-sm font-bold ${total === 100 ? 'text-ok' : 'text-danger'}`} aria-live="polite">Weights total {total} of 100</p>
      </div>
      <ul className="grid gap-3">
        {criteria.map((c, i) => (
          <li key={c.key} className="rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-end gap-3">
              <Field className="flex-1" label="Criterion" value={c.label} onChange={(e) => upd(i, { label: e.target.value })} />
              <Field className="w-24" label="Weight" type="number" min={1} max={100} inputMode="numeric" value={String(c.max)} onChange={(e) => upd(i, { max: Math.round(Number(e.target.value) || 0) })} />
              <button onClick={() => set(criteria.filter((_, j) => j !== i))} disabled={c.key === 'region' || criteria.length < 2}
                aria-label={`Remove ${c.label}`} className="mb-1 grid size-11 place-items-center rounded-xl text-ink-3 hover:bg-sunken hover:text-danger disabled:opacity-30">
                <TrashIcon size={20} />
              </button>
            </div>
            <Field multiline className="mt-3" label="How to score it" value={c.guide} onChange={(e) => upd(i, { guide: e.target.value })}
              hint={c.key === 'region' ? 'Region is scored from your target regions when the country is known.' : undefined} />
          </li>
        ))}
      </ul>
      <div><Button variant="ghost" icon={<PlusIcon size={18} />} onClick={() => set([...criteria, { key: 'c_' + Date.now().toString(36), label: 'New criterion', max: 0, guide: '' }])}>Add criterion</Button></div>
      <Field label="Lead types" hint="Comma separated. Not relevant is always included."
        value={typesText ?? leadTypes.filter((t) => t !== NOT_RELEVANT).join(', ')} onBlur={() => setTypesText(null)}
        onChange={(e) => { setTypesText(e.target.value); setLeadTypes([...e.target.value.split(',').map((t) => t.trim()).filter((t) => t && t !== NOT_RELEVANT), NOT_RELEVANT]) }} />
      </fieldset>
    </div>
  )
}

/** Build and validate a profile; returns the first problem in plain words. */
export function buildProfile(d: CompanyDraft, criteria: Criterion[], leadTypes: string[], mail: MailSettings = DEFAULT_MAIL): { profile?: Profile; error?: string } {
  const e = Object.values(companyErrors(d)).find(Boolean)
  if (e) return { error: e }
  if (criteria.some((c) => !c.label.trim() || !c.guide.trim())) return { error: 'Give every criterion a name and a scoring guide.' }
  const total = criteria.reduce((s, c) => s + c.max, 0)
  if (total !== 100) return { error: `Criteria weights add up to ${total}. Make them add up to 100.` }
  const m = mailError(mail)
  if (m) return { error: m }
  const r = Profile.safeParse({
    company: d.company.trim(), website: d.website.trim(), offer: d.offer.trim(), idealCustomer: d.idealCustomer.trim(), event: d.event.trim(),
    leadTypes: [...new Set(leadTypes)], criteria, regions: regionsFrom(d, criteria), mail,
  })
  return r.success ? { profile: r.data } : { error: r.error.issues[0]?.message ?? 'Check the settings.' }
}

/* ---------------------------------------------------------------- messages */

const Labeled = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="grid gap-1.5"><span className="text-sm font-bold text-ink-2">{label}</span>{children}</div>
)

/** Whether follow-up emails go out by themselves. `status` says whether this sheet can send them. */
function AutoForm({ m, set, status }: { m: MailSettings; set: (m: MailSettings) => void; status?: ReactNode }) {
  const a = m.auto
  const upd = (patch: Partial<MailSettings['auto']>) => set({ ...m, auto: { ...a, ...patch } })
  return (
    <section className="grid gap-4" aria-labelledby="auto-title">
      <div>
        <h3 id="auto-title" className="font-display text-lg font-extrabold">Send automatically</h3>
        <p className="text-ink-2">Each new lead's email goes out by itself after a short wait. Until then you can stop it from the lead.</p>
      </div>
      <Segmented label="Send automatically" value={a.on ? 'on' : 'off'} onChange={(v) => upd({ on: v === 'on' })}
        options={[{ value: 'off', label: 'Off, I press Send' }, { value: 'on', label: 'On' }]} />
      {a.on && (
        <>
          <Labeled label="Who gets one">
            <Segmented label="Who gets one" value={a.who} onChange={(who) => upd({ who })}
              options={[{ value: 'all', label: 'Everyone with an email' }, { value: 'strong', label: `Strong fit, ${m.from}+` }]} />
          </Labeled>
          <Labeled label="Wait before sending">
            <Segmented label="Wait before sending" value={String(a.wait)} onChange={(v) => upd({ wait: Number(v) })}
              options={[...new Set([5, 10, 30, 60, a.wait])].sort((x, y) => x - y).map((n) => ({ value: String(n), label: n < 60 ? `${n} min` : n === 60 ? '1 hour' : `${Math.round(n / 60)} hours` }))} />
          </Labeled>
          <p className="text-sm text-ink-3">Never sent to cards without an email, cards that were hard to read, leads marked {NOT_RELEVANT.toLowerCase()}, or people at your own company. Scanning someone again does not send a second email.</p>
          {status}
        </>
      )}
    </section>
  )
}

export function MailForm({ m, set, status }: { m: MailSettings; set: (m: MailSettings) => void; status?: ReactNode }) {
  const [channel, setChannel] = useState<Channel>('mail')
  const chat = channel === 'chat'
  const t = templates(m, channel)
  const upd = (k: MailKind, patch: Partial<Template>) => set(chat ? { ...m, chat: { ...m.chat, [k]: { ...t[k], ...patch } } } : { ...m, [k]: { ...t[k], ...patch } })
  const edit = (k: MailKind, title: string, body: string) => (
    <section className="grid gap-4" aria-label={title}>
      <div>
        <h3 className="font-display text-lg font-extrabold">{title}</h3>
        <p className="text-ink-2">{body}</p>
      </div>
      {!chat && <Field label="Subject" value={t[k].subject} onChange={(e) => upd(k, { subject: e.target.value })} />}
      <Field label="Message" multiline rows={chat ? 5 : 10} value={t[k].body} onChange={(e) => upd(k, { body: e.target.value })} />
    </section>
  )
  return (
    <div className="grid gap-8">
      <AutoForm m={m} set={set} status={status} />
      <Field label="Strong fit starts at this score" type="number" inputMode="numeric" min={0} max={100} className="max-w-64" value={m.from} onChange={(e) => set({ ...m, from: Number(e.target.value) })} />
      <Segmented label="Message type" value={channel} onChange={setChannel} options={[{ value: 'mail', label: 'Email', icon: <EnvelopeSimpleIcon size={18} /> }, { value: 'chat', label: 'WhatsApp', icon: <WhatsappLogoIcon size={18} /> }]} />
      <Notice>LeadLens fills in {TAGS.join(', ')} for each lead.</Notice>
      {edit('thanks', 'Thank you', 'A formal note for anyone you met.')}
      {edit('strong', 'Strong fit', `Your default for leads that score ${m.from} or more.`)}
    </div>
  )
}

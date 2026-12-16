import { ArrowSquareOutIcon, CaretDownIcon, CheckIcon, PlusIcon, SparkleIcon, TrashIcon, WarningIcon } from '@phosphor-icons/react'
import { useEffect, useId, useRef, useState } from 'react'
import { AiSettings, PRESETS, aiErrorText, callAI, checkAI, listModels, presetOf } from '../core/ai'
import { lookUp } from '../core/company'
import { parseJSON } from '../core/lead'
import { mailError } from '../core/mail'
import { Criterion, DEFAULT_CRITERIA, DEFAULT_LEAD_TYPES, DEFAULT_MAIL, NOT_RELEVANT, Profile, type MailSettings, type Region } from '../core/profile'
import { criteriaPrompt } from '../core/prompts'
import { Button, Field, Notice, Panel, PanelBody } from '../ui/kit'

/* ---------------------------------------------------------------- company */

export interface CompanyDraft { company: string; website: string; offer: string; idealCustomer: string; primary: string; secondary: string }

export const companyDraft = (p: Profile | null): CompanyDraft => ({
  company: p?.company ?? '', website: p?.website ?? '', offer: p?.offer ?? '', idealCustomer: p?.idealCustomer ?? '',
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

/** `ai` is missing when no AI is connected, so there is nothing to look the company up with. */
export function CompanyForm({ d, set, ai }: { d: CompanyDraft; set: (d: CompanyDraft) => void; ai?: AiSettings }) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ tone: 'info' | 'ok' | 'error'; text: string } | null>(null)
  const f = (k: keyof CompanyDraft) => ({ value: d[k], onChange: (ev: { target: { value: string } }) => set({ ...d, [k]: ev.target.value }) })
  const name = d.company.trim()

  async function fill() {
    if (!ai || !name || busy) return
    setBusy(true); setNote(null)
    try {
      const r = await lookUp(ai, d)
      if (!r) return setNote({ tone: 'info', text: `Your AI does not know ${name}, and the name does not say what it does. Add your website or a few words under What you sell, then try again.` })
      set({ ...d, website: d.website.trim() || r.website, offer: r.offer, idealCustomer: r.idealCustomer, primary: d.primary.trim() || r.primary, secondary: d.secondary.trim() || r.secondary })
      setNote(!r.sure ? { tone: 'info', text: `Your AI does not know ${name}, so this is a guess from ${d.website.trim() || d.offer.trim() ? 'what you typed' : 'the name'}. Correct it before you save, because leads are scored against it.` }
        : { tone: 'ok', text: 'Filled in. Check it, because the AI can get details wrong.' })
    } catch (e) { setNote({ tone: 'error', text: aiErrorText(e) }) } finally { setBusy(false) }
  }

  return (
    <fieldset disabled={busy} className="grid min-w-0 gap-8">
      <Panel><PanelBody>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Company name" autoComplete="organization" {...f('company')} onKeyDown={(e) => { if (e.key === 'Enter') void fill() }} />
        <Field label="Website" hint="Optional. Helps the AI find the right company." placeholder="example.com" inputMode="url" {...f('website')} />
      </div>
      {ai
        ? <div><Button variant="ghost" icon={<SparkleIcon weight="fill" size={18} />} busy={busy} disabled={!name} onClick={fill}>{busy ? 'Looking up your company' : 'Fill in the rest with AI'}</Button></div>
        : <p className="text-sm text-ink-3">Connect your AI and it can fill in the rest from your company name.</p>}
      {note && <Notice tone={note.tone}>{note.text}</Notice>}
      </PanelBody></Panel>
      <Panel title="What leads are scored against" hint="Be specific. The AI compares every contact with this."><PanelBody>
      <Field multiline label="What you sell" hint="The AI uses this to judge how much each contact needs you."
        placeholder="Managed GPU compute for AI training and inference, cheaper than the big clouds." {...f('offer')} />
      <Field multiline label="Who you want to meet"
        placeholder="AI startups, telecom and fintech teams, research labs that run large models." {...f('idealCustomer')} />
      </PanelBody></Panel>
      <Panel title="Target regions" hint="Countries, cities or phone codes, separated by commas."><PanelBody>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Main regions" hint="Full region points." placeholder="UAE, Dubai, +971" {...f('primary')} />
        <Field label="Secondary regions" hint="Optional. Scored a little lower." placeholder="Saudi Arabia, India, +966, +91" {...f('secondary')} />
      </div>
      </PanelBody></Panel>
    </fieldset>
  )
}

/* ---------------------------------------------------------------- AI provider */

const NO_EYES = 'This model cannot see photos, so LeadLens reads the text on your device and sends that. A model that sees photos is more accurate.'

type Check = { state: 'idle' | 'busy' | 'ok' | 'error'; text?: string; vision?: boolean }

export function AiForm({ ai, set }: { ai: AiSettings; set: (a: AiSettings) => void }) {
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
    } catch (e) {
      setCheck({ state: 'error', text: aiErrorText(e) })
    }
  }

  return (
    <div className="grid gap-8">
      <Panel><PanelBody>
      <label htmlFor={selectId} className="block">
        <span className="mb-1.5 block text-sm font-bold text-ink-2">AI provider</span>
        <select id={selectId} value={ai.preset} onChange={(e) => edit({ preset: e.target.value, apiKey: '', model: '', scoreModel: '', baseUrl: '' })}
          className="w-full rounded-xl border border-line bg-surface px-4 py-3 text-ink outline-none focus:border-accent">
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
      </PanelBody></Panel>
      <Panel title="Models" hint="Leave these empty to use the suggested ones."><PanelBody>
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
      </PanelBody></Panel>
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
  const [opened, setOpened] = useState<string | null>(null) // the criterion being edited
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
      <fieldset disabled={busy} className={`grid min-w-0 gap-8 transition ${busy ? 'opacity-50' : ''}`}>
        <Panel>
          <PanelBody className="gap-2">
            <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden>
              {criteria.filter((c) => c.max > 0).map((c, i) => <span key={c.key} className="h-full bg-accent transition-all" style={{ flexGrow: c.max, flexBasis: 0, opacity: Math.max(0.25, 1 - i * 0.15) }} />)}
            </div>
            <p className={`tabular text-left text-sm font-bold ${total === 100 ? 'text-ok' : 'text-danger'}`} aria-live="polite">
              {total === 100 ? 'Points add up to 100' : `Points add up to ${total}. ${total < 100 ? `Add ${100 - total}` : `Take away ${total - 100}`} to reach 100.`}
            </p>
          </PanelBody>
          {criteria.map((c, i) => {
            const open = opened === c.key
            return (
              <div key={c.key}>
                <div className="flex items-center gap-3 pr-4 sm:pr-5">
                  <button type="button" aria-expanded={open} onClick={() => setOpened(open ? null : c.key)} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left sm:pl-5">
                    <CaretDownIcon size={16} weight="bold" className={`shrink-0 text-ink-3 transition-transform ${open ? '' : '-rotate-90'}`} />
                    <span className="min-w-0">
                      <span className="block truncate font-bold">{c.label.trim() || 'Unnamed'}</span>
                      {!open && <span className={`block truncate text-sm ${c.guide.trim() ? 'text-ink-2' : 'text-danger'}`}>{c.guide.trim() || 'Say how to score it'}</span>}
                    </span>
                  </button>
                  <label className="flex shrink-0 items-center gap-2 text-sm text-ink-2">
                    <input type="number" min={1} max={100} inputMode="numeric" aria-label={`Points for ${c.label}`} value={String(c.max)} onChange={(e) => upd(i, { max: Math.round(Number(e.target.value) || 0) })}
                      className="tabular min-h-11 w-18 rounded-xl border border-line bg-surface px-3 text-base font-bold text-ink outline-none focus:border-accent" />
                    <span aria-hidden className="max-sm:hidden">points</span>
                  </label>
                </div>
                {open && (
                  <div className="grid gap-4 px-4 pb-5 sm:pl-12 sm:pr-5">
                    <Field label="Name" value={c.label} onChange={(e) => upd(i, { label: e.target.value })} />
                    <Field multiline label="How to score it" value={c.guide} onChange={(e) => upd(i, { guide: e.target.value })}
                      hint={c.key === 'region' ? 'Scored from your target regions when the country is known, so it cannot be removed.' : 'Give the points for each case, from best to worst.'} />
                    {c.key !== 'region' && criteria.length > 1 && <div><Button variant="danger" icon={<TrashIcon size={18} />} onClick={() => { set(criteria.filter((_, j) => j !== i)); setOpened(null) }}>Remove</Button></div>}
                  </div>
                )}
              </div>
            )
          })}
          <div className="p-2 sm:px-3"><Button variant="quiet" className="px-3" icon={<PlusIcon size={18} />} onClick={() => { const key = 'c_' + Date.now().toString(36); set([...criteria, { key, label: 'New criterion', max: 0, guide: '' }]); setOpened(key) }}>Add criterion</Button></div>
        </Panel>
        <Panel title="Lead types" hint="The AI sorts every lead into one of these."><PanelBody>
          <Field label="Types" hint="Comma separated. Not relevant is always included."
            value={typesText ?? leadTypes.filter((t) => t !== NOT_RELEVANT).join(', ')} onBlur={() => setTypesText(null)}
            onChange={(e) => { setTypesText(e.target.value); setLeadTypes([...e.target.value.split(',').map((t) => t.trim()).filter((t) => t && t !== NOT_RELEVANT), NOT_RELEVANT]) }} />
        </PanelBody></Panel>
      </fieldset>
    </div>
  )
}

/** Emails are signed with the company, so they cannot go out without one. */
export const NO_COMPANY = 'Add your company name first. Automatic emails are signed with it.'

/** Build and validate a profile; returns the first problem in plain words. */
export function buildProfile(d: CompanyDraft, criteria: Criterion[], leadTypes: string[], mail: MailSettings = DEFAULT_MAIL): { profile?: Profile; error?: string } {
  if (mail.auto.on && !d.company.trim()) return { error: NO_COMPANY }
  if (criteria.some((c) => !c.label.trim() || !c.guide.trim())) return { error: 'Give every criterion a name and a scoring guide.' }
  const total = criteria.reduce((s, c) => s + c.max, 0)
  if (total !== 100) return { error: `Criteria points add up to ${total}. Make them add up to 100.` }
  const m = mailError(mail)
  if (m) return { error: m }
  const r = Profile.safeParse({
    company: d.company.trim(), website: d.website.trim(), offer: d.offer.trim(), idealCustomer: d.idealCustomer.trim(),
    leadTypes: [...new Set(leadTypes)], criteria, regions: regionsFrom(d, criteria), mail,
  })
  return r.success ? { profile: r.data } : { error: r.error.issues[0]?.message ?? 'Check the settings.' }
}

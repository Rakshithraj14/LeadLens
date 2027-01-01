import { addEvents } from './events'
import { NOT_RELEVANT, type Criterion, type Profile, type Region } from './profile'

export type Temp = 'Hot' | 'Warm' | 'Cold' | 'Unscored' | 'Needs review'
/** Scans are 'photo': the AI works out what is in it. The other kinds are on leads and queued scans from before that. */
export type Source = 'photo' | 'card' | 'badge' | 'brochure' | 'sign' | 'manual'

export interface Lead {
  id: string
  createdAt: number
  by: string
  event: string // where they were met; several when met again (see events.ts)
  name: string
  job_title: string
  company: string
  phone: string
  email: string
  website: string
  linkedin: string
  city_country: string
  industry: string
  company_size: string
  works_on: string
  confidence: string
  lead_type: string
  scores: Record<string, number>
  fit: number
  temp: Temp
  why: string
  reasoning: string
  pitch: string
  notes: string
  follow_up: string
  emailed: string // when an email was last handed to the user's mail app
  messaged: string // the same for WhatsApp
  auto_mail: string // an email waiting to be sent by itself, as JSON (see automail.ts), or ''
  source: Source
  photo: string
}

export const CONTACT_KEYS = ['name', 'job_title', 'company', 'phone', 'email', 'website', 'linkedin', 'city_country',
  'industry', 'company_size', 'works_on', 'confidence'] as const

export const tempOf = (fit: number): Temp => (fit >= 75 ? 'Hot' : fit >= 50 ? 'Warm' : 'Cold')
export const digits = (s: unknown) => String(s ?? '').replace(/\D/g, '')
export const newId = () => 'L' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const str = (v: unknown, max = 800) => String(v ?? '').trim().slice(0, max)

export function emptyLead(over: Partial<Lead> = {}): Lead {
  return {
    id: newId(), createdAt: Date.now(), by: '', event: '', name: '', job_title: '', company: '', phone: '', email: '', website: '',
    linkedin: '', city_country: '', industry: '', company_size: '', works_on: '', confidence: '', lead_type: NOT_RELEVANT,
    scores: {}, fit: 0, temp: 'Unscored', why: '', reasoning: '', pitch: '', notes: '', follow_up: '', emailed: '', messaged: '', auto_mail: '', source: 'card', photo: '',
    ...over,
  }
}

export function waLink(phone: string) {
  const d = digits(phone.split('/')[0])
  return d.length >= 8 ? 'https://wa.me/' + d : ''
}

/** First number in a value: 30, "30", "30/35", {score: 30} all give 30. */
export function num(v: unknown): number {
  if (v == null) return 0
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>
    return num(o.score ?? o.value ?? o.points)
  }
  const m = String(v).match(/-?\d+(?:\.\d+)?/)
  return m ? Number(m[0]) : 0
}

/** Parse model output that may be wrapped in prose or a code fence. */
export function parseJSON(t: unknown): unknown {
  const s = String(t ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').trim()
  const tries = [s, s.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1]]
  const a = s.search(/[[{]/)
  const b = Math.max(s.lastIndexOf('}'), s.lastIndexOf(']'))
  if (a >= 0 && b > a) tries.push(s.slice(a, b + 1))
  for (const x of tries) {
    if (!x) continue
    try { return JSON.parse(x) } catch { /* next */ }
  }
  return null
}

/** Contacts from the extraction reply: filtered to ones with something useful, capped at 6. */
export function contactsFrom(reply: unknown): Partial<Lead>[] {
  const d = reply as { contacts?: unknown[]; name?: unknown; company?: unknown } | null
  const list = Array.isArray(d?.contacts) ? d.contacts : d && (d.name || d.company) ? [d] : []
  return list
    .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object')
    .map((c) => {
      const o: Record<string, string> = {}
      for (const k of CONTACT_KEYS) o[k] = str(c[k])
      const p2 = str(c.phone2)
      if (p2 && p2 !== o.phone) o.phone = [o.phone, p2].filter(Boolean).join(' / ')
      return o as Partial<Lead>
    })
    .filter((c) => c.name || c.company || c.email || c.phone)
    .slice(0, 6)
}

export function matchLeadType(t: unknown, types: string[]): string {
  const f = flat(String(t ?? ''))
  if (!f) return NOT_RELEVANT
  return types.find((x) => flat(x) === f) ?? types.find((x) => f.includes(flat(x)) || flat(x).includes(f)) ?? NOT_RELEVANT
}

/** Region points by rule, or null when nothing reliable is known (the model's score is kept). */
export function regionScore(lead: Pick<Lead, 'city_country' | 'phone'>, regions: Region[], elsewhere: number): number | null {
  const text = ' ' + lead.city_country.toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' '
  for (const r of regions) {
    for (const p of r.places) {
      if (p.startsWith('+')) continue
      const w = p.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
      if (w && text.includes(' ' + w + ' ')) return r.points
    }
  }
  const phone = lead.phone.trim()
  if (!phone.startsWith('+')) return null
  const d = digits(phone.split('/')[0])
  // Country codes are prefix-free, so the first listed code that matches is the country.
  for (const r of regions) if (r.places.some((p) => p.startsWith('+') && d.startsWith(digits(p)))) return r.points
  return elsewhere
}

export interface Scored {
  scores: Record<string, number>
  fit: number
  temp: Temp
  lead_type: string
  why: string
  reasoning: string
  pitch: string
}

/** Turn the scoring model's reply into clamped, summed scores. Rule-based region overrides the model. */
export function scoreFrom(reply: unknown, lead: Pick<Lead, 'city_country' | 'phone'>, profile: Profile): Scored {
  if (!reply || typeof reply !== 'object') throw new Error('SCORE_UNREADABLE')
  const r = reply as Record<string, unknown>
  const src = (r.scores && typeof r.scores === 'object' ? r.scores : r) as Record<string, unknown>
  const byKey: Record<string, unknown> = {}
  for (const k of Object.keys(src)) byKey[flat(k)] = src[k]
  const scores: Record<string, number> = {}
  for (const c of profile.criteria) {
    const raw = byKey[flat(c.key)] ?? byKey[flat(c.label)]
    scores[c.key] = clamp(Math.round(num(raw)), 0, c.max)
  }
  const region = profile.criteria.find((c) => c.key === 'region')
  let reasoning = typeof r.reasoning === 'object' ? JSON.stringify(r.reasoning) : str(r.reasoning, 1500)
  if (region) {
    const rule = regionScore(lead, profile.regions, profile.elsewherePoints)
    if (rule != null) {
      scores.region = clamp(rule, 0, region.max)
      reasoning = [reasoning, 'Region scored by rule.'].filter(Boolean).join(' ')
    }
  }
  const fit = total(scores, profile.criteria)
  const next = str(r.next_step, 200)
  return {
    scores, fit, temp: tempOf(fit), reasoning,
    lead_type: matchLeadType(r.lead_type, profile.leadTypes),
    why: str(r.why, 300),
    pitch: [str(r.pitch, 300), next ? 'Next: ' + next : ''].filter(Boolean).join('\n'),
  }
}

export const total = (scores: Record<string, number>, criteria: Criterion[]) =>
  criteria.reduce((s, c) => s + clamp(scores[c.key] ?? 0, 0, c.max), 0)

export const breakdown = (scores: Record<string, number>, criteria: Criterion[]) =>
  criteria.map((c) => `${c.label} ${scores[c.key] ?? 0}/${c.max}`).join(' | ')

function clamp(n: number, a: number, b: number) { return Math.max(a, Math.min(b, n)) }

/** Same person: same email, or same last 9 phone digits. */
export function isDuplicate(a: Pick<Lead, 'email' | 'phone'>, b: Pick<Lead, 'email' | 'phone'>) {
  const e = a.email.trim().toLowerCase()
  const p = digits(a.phone.split('/')[0]).slice(-9)
  if (e && e === b.email.trim().toLowerCase()) return true
  return p.length >= 8 && p === digits(b.phone.split('/')[0]).slice(-9)
}

/** Fill empty fields from the new scan; take the newest score unless the new one failed. */
export function merge(old: Lead, neu: Lead, when: string): Lead {
  const m: Lead = { ...old }
  const rec = m as unknown as Record<string, unknown>
  const nrec = neu as unknown as Record<string, unknown>
  for (const k of CONTACT_KEYS) if (!rec[k] && nrec[k]) rec[k] = nrec[k]
  if (!m.photo) m.photo = neu.photo
  m.event = addEvents(old.event, neu.event)
  if (neu.temp !== 'Unscored' && neu.temp !== 'Needs review') {
    Object.assign(m, { scores: neu.scores, fit: neu.fit, temp: neu.temp, lead_type: neu.lead_type, why: neu.why, reasoning: neu.reasoning, pitch: neu.pitch || m.pitch })
  }
  m.notes = [old.notes, `Scanned again by ${neu.by || '?'} on ${when}`].filter(Boolean).join(' | ')
  return m
}


import { AiError, aiReady, callAI, canSearch, type AiSettings } from './ai'
import { parseJSON } from './lead'
import { companyPrompt } from './prompts'

export interface CompanyFacts { website: string; offer: string; idealCustomer: string; primary: string; secondary: string }
/** `sure` is false when the AI does not know the company and worked from its name or the user's own words. */
export type Looked = CompanyFacts & { sure: boolean }
type Known = { company: string; website: string; offer: string }

const text = (v: unknown, max: number) => (Array.isArray(v) ? v.join(', ') : typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim().slice(0, max)

/** The AI's answer as plain fields, or null when it has nothing to go on. Throws when the answer is unusable. */
export function factsFrom(reply: string): Looked | null {
  const r = parseJSON(reply) as Record<string, unknown> | null
  if (!r || typeof r !== 'object') throw new AiError('EMPTY')
  const sure = r.known !== false
  if (!sure && !text(r.offer, 600)) return null
  const site = text(r.website, 200).replace(/^https?:\/\//i, '').replace(/\/$/, '')
  const f = {
    website: sure && /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(site) ? site : '',
    offer: text(r.offer, 600), idealCustomer: text(r.idealCustomer, 600), primary: sure ? text(r.primary, 200) : '', secondary: sure ? text(r.secondary, 200) : '', sure,
  }
  if (!f.offer || !f.idealCustomer) throw new AiError('EMPTY')
  return f
}

/** Describe the user's company from its name. Searches the web where the provider offers it, otherwise uses what the AI knows. */
export async function lookUp(ai: AiSettings, c: Known): Promise<Looked | null> {
  if (!aiReady(ai)) throw new AiError(ai.apiKey ? 'NO_MODEL' : 'NO_KEY')
  const ask = async (search: boolean) => factsFrom(await callAI(ai, 'score', companyPrompt(c, search), undefined, undefined, search))
  if (!canSearch(ai)) return ask(false)
  // Search can be switched off for an account, or missing on an older model.
  try { return await ask(true) } catch (e) { if (e instanceof AiError && e.code === 'RATE') throw e; return ask(false) }
}

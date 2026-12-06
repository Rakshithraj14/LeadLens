import { AiError, aiErrorText, callAI, type AiSettings, type Image } from './ai'
import { contactsFrom, emptyLead, parseJSON, scoreFrom, type Lead, type Source } from './lead'
import { mailFrom, type Channel } from './mail'
import type { Profile, Template } from './profile'
import { mailPrompt, scorePrompt, scanPrompt } from './prompts'

export interface ScanInput { id: string; by: string; source: Source; image?: Image; ocr?: string; qr?: string; photo: string }

/**
 * Read one photo and score every contact in it, in parallel.
 * Never loses the scan: an unreadable photo becomes one "Needs review" lead, a failed score becomes "Unscored".
 * Throws only NO_VISION (the caller retries with OCR text), AUTH and NO_KEY (setup problems).
 */
export async function readAndScore(profile: Profile, ai: AiSettings, input: ScanInput, signal?: AbortSignal, onScoring?: () => void): Promise<Lead[]> {
  const base = { by: input.by, source: input.source, photo: input.photo }
  let contacts: Partial<Lead>[]
  try {
    const img = input.ocr ? undefined : input.image
    const reply = await callAI(ai, 'extract', scanPrompt(profile, input.source, input.qr, input.ocr), img, signal)
    contacts = contactsFrom(parseJSON(reply))
    if (!contacts.length) throw new Error('NO_CONTACT')
  } catch (e) {
    if (e instanceof AiError && ['NO_VISION', 'AUTH', 'NO_KEY'].includes(e.code)) throw e
    if (signal?.aborted) throw e
    const reason = e instanceof AiError ? aiErrorText(e) : 'No contact details found in this photo.'
    return [emptyLead({ ...base, id: input.id, temp: 'Needs review', why: `${reason} Open the photo and type the details.` })]
  }
  onScoring?.()
  return Promise.all(
    contacts.map(async (c, i) => {
      const lead = emptyLead({ ...base, ...c, id: input.id + (i ? '-' + (i + 1) : '') })
      try {
        const reply = await callAI(ai, 'score', scorePrompt(profile, lead), undefined, signal)
        return { ...lead, ...scoreFrom(parseJSON(reply), lead, profile) }
      } catch (e) {
        if (e instanceof AiError && e.code === 'AUTH') throw e
        return { ...lead, temp: 'Unscored' as const, why: 'Score not available yet. Open the lead and tap Re-score.' }
      }
    }),
  )
}

/** Score an edited lead again. */
export async function rescore(profile: Profile, ai: AiSettings, lead: Lead): Promise<Lead> {
  const reply = await callAI(ai, 'score', scorePrompt(profile, lead))
  return { ...lead, ...scoreFrom(parseJSON(reply), lead, profile) }
}

/** Rewrite an email or WhatsApp draft for one lead. */
export const personalise = async (profile: Profile, ai: AiSettings, lead: Lead, draft: Template, me: string, channel: Channel): Promise<Template> =>
  mailFrom(await callAI(ai, 'score', mailPrompt(profile, lead, draft, me, channel)), channel)

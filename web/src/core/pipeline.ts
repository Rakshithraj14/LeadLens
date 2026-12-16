import { AiError, aiErrorText, callAI, type AiSettings, type Image } from './ai'
import { lastEvent } from './events'
import { contactsFrom, emptyLead, parseJSON, scoreFrom, type Lead, type Source } from './lead'
import { mailFrom, type Channel } from './mail'
import { qrContact, withQr } from './qr'
import { isDescribed, type Profile, type Template } from './profile'
import { mailPrompt, scorePrompt, scanPrompt } from './prompts'

export interface ScanInput { id: string; by: string; at?: number; source: Source; image?: Image; ocr?: string; qr?: string; photo: string }

/**
 * Read one photo and score every contact in it, in parallel.
 * An unreadable photo becomes one "Needs review" lead, a failed score becomes "Unscored".
 * Throws when the AI could not be asked at all, so the caller can keep the photo and try again (NO_VISION: with OCR text).
 */
export async function readAndScore(profile: Profile, ai: AiSettings, input: ScanInput, signal?: AbortSignal, onScoring?: () => void): Promise<Lead[]> {
  const base = { by: input.by, source: input.source, photo: input.photo, createdAt: input.at ?? Date.now() }
  const qr = qrContact(input.qr)
  let contacts: Partial<Lead>[]
  try {
    const img = input.ocr !== undefined ? undefined : input.image
    const reply = await callAI(ai, 'extract', scanPrompt(profile, input.source, input.qr, input.ocr), img, signal)
    contacts = withQr(contactsFrom(parseJSON(reply)), qr)
    if (!contacts.length) throw new Error('NO_CONTACT')
  } catch (e) {
    if (e instanceof AiError && e.code !== 'EMPTY') throw e
    if (signal?.aborted) throw e
    contacts = withQr([], qr) // the code alone is enough
    const reason = e instanceof AiError ? aiErrorText(e) : 'No contact details found in this photo.'
    if (!contacts.length) return [emptyLead({ ...qr, ...base, id: input.id, temp: 'Needs review', why: `${reason} Open the photo and type the details.` })]
  }
  const score = isDescribed(profile)
  if (score) onScoring?.()
  return Promise.all(
    contacts.map(async (c, i) => {
      const lead = emptyLead({ ...base, ...c, id: input.id + (i ? '-' + (i + 1) : '') })
      if (!score) return { ...lead, why: 'Not scored yet. Say what your company sells in Settings, then open the lead and tap Re-score.' }
      try {
        const reply = await callAI(ai, 'score', scorePrompt(profile, lead), undefined, signal)
        return { ...lead, ...scoreFrom(parseJSON(reply), lead, profile) }
      } catch (e) {
        if (e instanceof AiError && ['AUTH', 'NETWORK'].includes(e.code)) throw e
        return { ...lead, temp: 'Unscored' as const, why: 'Score not available yet. Open the lead and tap Re-score.' }
      }
    }),
  )
}

/** The profile as it was for this lead: prompts name the event where they were met. */
const metAt = (p: Profile, l: Lead): Profile => ({ ...p, event: lastEvent(l.event) })

/** Score an edited lead again. */
export async function rescore(profile: Profile, ai: AiSettings, lead: Lead): Promise<Lead> {
  if (!isDescribed(profile)) throw new Error('Say what your company sells in Settings first, so there is something to score against.')
  const reply = await callAI(ai, 'score', scorePrompt(metAt(profile, lead), lead))
  return { ...lead, ...scoreFrom(parseJSON(reply), lead, profile) }
}

/** Rewrite an email or WhatsApp draft for one lead. */
export const personalise = async (profile: Profile, ai: AiSettings, lead: Lead, draft: Template, me: string, channel: Channel): Promise<Template> =>
  mailFrom(await callAI(ai, 'score', mailPrompt(metAt(profile, lead), lead, draft, me, channel)), channel)

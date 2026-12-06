import { parseJSON, waLink, type Lead } from './lead'
import type { MailSettings, Profile, Template } from './profile'

export type MailKind = 'thanks' | 'strong'
export type Channel = 'mail' | 'chat'
export const templates = (m: MailSettings, c: Channel): Record<MailKind, Template> => (c === 'chat' ? m.chat : m)

/** Leads at or above the chosen score get the strong-fit version. Everyone else, scored or not, gets the thank-you. */
export const pickMail = (lead: Pick<Lead, 'fit' | 'temp'>, m: MailSettings): MailKind =>
  lead.temp !== 'Unscored' && lead.temp !== 'Needs review' && lead.fit >= m.from ? 'strong' : 'thanks'

export const TAGS = ['{name}', '{company}', '{event}', '{my_name}', '{my_company}']

/** Fill a template for one lead. A missing detail is worded around, so no email goes out with a gap in it. */
export function fillMail(t: Template, lead: Pick<Lead, 'name' | 'company'>, p: Pick<Profile, 'company' | 'event'>, me: string): Template {
  const values: Record<string, string> = {
    '{name}': lead.name || (lead.company ? `${lead.company} team` : 'Sir or Madam'),
    '{company}': lead.company || 'your company',
    '{event}': p.event, '{my_name}': me, '{my_company}': p.company,
  }
  const fill = (s: string) => {
    let x = s
    if (!p.event) x = x.replace(/ (at|from|during) \{event\}/g, '')
    if (!me) x = x.replace(/^\{my_name\}\n/gm, '').replace(/\{my_name\} from /g, '')
    return x.replace(/\{\w+\}/g, (tag) => values[tag] ?? tag)
  }
  return { subject: fill(t.subject).replace(/\s+/g, ' ').trim(), body: fill(t.body).trim() }
}

/** First problem with the email settings in plain words, or ''. */
export function mailError(m: MailSettings): string {
  if (!Number.isInteger(m.from) || m.from < 0 || m.from > 100) return 'The score for the strong-fit version must be from 0 to 100.'
  if ([m.thanks, m.strong].some((t) => !t.subject.trim() || !t.body.trim())) return 'Give both emails a subject and a message.'
  if ([m.chat.thanks, m.chat.strong].some((t) => !t.body.trim())) return 'Write both WhatsApp messages.'
  for (const t of [m.thanks, m.strong, m.chat.thanks, m.chat.strong]) {
    const odd = (t.subject + t.body).match(/\{[^{}]*\}/g)?.find((x) => !TAGS.includes(x))
    if (odd) return `${odd} is not a detail LeadLens can fill in. Use ${TAGS.join(', ')}.`
  }
  return ''
}

/** Card text can hold anything, so only a plain address is used as the recipient. */
export const mailTo = (email: string) => email.match(/[^\s<>,;:/?&"'()]+@[^\s<>,;:/?&"'()]+\.[a-z0-9-]{2,}/i)?.[0] ?? ''

export const gmailLink = (to: string, m: Template) =>
  `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(mailTo(to))}&su=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`
export const mailtoLink = (to: string, m: Template) =>
  `mailto:${encodeURIComponent(mailTo(to)).replace('%40', '@')}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body.replace(/\r?\n/g, '\r\n'))}`

/** Without a usable number, WhatsApp asks who to send it to. */
export const chatLink = (phone: string, m: Template) => `${waLink(phone) || 'https://wa.me/'}?text=${encodeURIComponent(m.body)}`

export function mailFrom(reply: string, channel: Channel = 'mail'): Template {
  const r = parseJSON(reply) as Partial<Record<keyof Template, unknown>> | null
  if (channel === 'chat' && typeof r?.body === 'string' && r.body.trim()) return { subject: '', body: r.body.trim() }
  if (channel === 'chat' || typeof r?.subject !== 'string' || typeof r.body !== 'string' || !r.subject.trim() || !r.body.trim()) throw new Error('The AI did not return a usable message. Try again.')
  return { subject: r.subject.replace(/\s+/g, ' ').trim(), body: r.body.trim() }
}

/** The email that invites a teammate to the shared sheet. `url` opens LeadLens with the sheet filled in. */
export const inviteMail = (company: string, me: string, url: string): Template => ({
  subject: `Join ${company} on LeadLens`,
  body: `Hello,\n\n${me ? `${me} from ${company}` : company} invited you to scan business cards into one shared lead list.\n\n1. Open this link on the phone or computer you will use:\n${url}\n2. Tap Connect sheet.\n3. Add your AI key in Settings, then start scanning.\n\nPlease keep this link private. Anyone who has it can read and change our leads.`,
})

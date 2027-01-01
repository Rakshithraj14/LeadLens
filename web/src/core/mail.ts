import { lastEvent } from './events'
import { parseJSON, waLink, type Lead, type Temp } from './lead'
import type { MailSettings, Profile, Template } from './profile'

export type MailKind = 'strong' | 'warm' | 'thanks'
/** Which message each kind of lead gets, hottest first. The scores follow `tempOf`. */
export const KINDS: { kind: MailKind; temp: Extract<Temp, 'Hot' | 'Warm' | 'Cold'>; scores: string }[] = [
  { kind: 'strong', temp: 'Hot', scores: '75 or more' },
  { kind: 'warm', temp: 'Warm', scores: '50 to 74' },
  { kind: 'thanks', temp: 'Cold', scores: 'under 50, or none' },
]
export type Channel = 'mail' | 'chat'
export const templates = (m: MailSettings, c: Channel): Record<MailKind, Template> => (c === 'chat' ? m.chat : m)

/** The message that matches the lead's badge. A lead without a score gets the plain thank-you. */
export const pickMail = (lead: Pick<Lead, 'temp'>): MailKind => KINDS.find((k) => k.temp === lead.temp)?.kind ?? 'thanks'

export const TAGS = ['{name}', '{company}', '{event}', '{my_name}', '{my_company}']

/** Fill a template for one lead. A missing detail is worded around, so no email goes out with a gap in it. */
export function fillMail(t: Template, lead: Pick<Lead, 'name' | 'company' | 'event'>, p: Pick<Profile, 'company'>, me: string): Template {
  const event = lastEvent(lead.event)
  const values: Record<string, string> = {
    '{name}': lead.name || (lead.company ? `${lead.company} team` : 'Sir or Madam'),
    '{company}': lead.company || 'your company',
    '{event}': event, '{my_name}': me, '{my_company}': p.company || 'our company',
  }
  const fill = (s: string) => {
    let x = s
    if (!event) x = x.replace(/ (at|from|during) \{event\}/g, '')
    if (!me) x = x.replace(/^\{my_name\}\n/gm, '').replace(/\{my_name\} from /g, '')
    if (!p.company) x = x.replace(/^\{my_company\}$/gm, '').replace(/ from \{my_company\}/g, '')
    return x.replace(/\{\w+\}/g, (tag) => values[tag] ?? tag)
  }
  return { subject: fill(t.subject).replace(/\s+/g, ' ').trim(), body: fill(t.body).trim() }
}

/** First problem with the email settings in plain words, or ''. */
export function mailError(m: MailSettings): string {
  const mails = KINDS.map((k) => m[k.kind]), chats = KINDS.map((k) => m.chat[k.kind])
  if (mails.some((t) => !t.subject.trim() || !t.body.trim())) return 'Give all three emails a subject and a message.'
  if (chats.some((t) => !t.body.trim())) return 'Write all three WhatsApp messages.'
  for (const t of [...mails, ...chats]) {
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
  subject: `Join ${company || 'our team'} on LeadLens`,
  body: `Hello,\n\n${me && company ? `${me} from ${company}` : me || company || 'Our team'} invited you to scan business cards into one shared lead list.\n\n1. Open this link on the phone or computer you will use:\n${url}\n2. Tap Connect sheet.\n3. Add your AI key in Settings, then start scanning.\n\nPlease keep this link private. Anyone who has it can read and change our leads.`,
})

import { parseJSON, type Lead } from './lead'
import type { MailSettings, Profile, Template } from './profile'

export type MailKind = 'thanks' | 'strong'

/** Leads at or above the chosen score get the strong-fit email. Everyone else, scored or not, gets the thank-you. */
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
    if (!me) x = x.replace(/^\{my_name\}\n/gm, '')
    return x.replace(/\{\w+\}/g, (tag) => values[tag] ?? tag)
  }
  return { subject: fill(t.subject).replace(/\s+/g, ' ').trim(), body: fill(t.body).trim() }
}

/** First problem with the email settings in plain words, or ''. */
export function mailError(m: MailSettings): string {
  if (!Number.isInteger(m.from) || m.from < 0 || m.from > 100) return 'The score for the strong-fit email must be from 0 to 100.'
  for (const t of [m.thanks, m.strong]) {
    if (!t.subject.trim() || !t.body.trim()) return 'Give both emails a subject and a message.'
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

export function mailFrom(reply: string): Template {
  const r = parseJSON(reply) as Partial<Record<keyof Template, unknown>> | null
  if (typeof r?.subject !== 'string' || typeof r.body !== 'string' || !r.subject.trim() || !r.body.trim()) throw new Error('The AI did not return a usable email. Try again.')
  return { subject: r.subject.replace(/\s+/g, ' ').trim(), body: r.body.trim() }
}

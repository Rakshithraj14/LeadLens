import { isTemporary } from './later'
import type { Lead } from './lead'
import { fillMail, mailTo, pickMail } from './mail'
import { NOT_RELEVANT, type Profile } from './profile'
import { fmtDate, type LeadStore } from './store'

/**
 * Emails that go out by themselves. A scan puts a finished email on its lead with a time it is due,
 * and something that can send (the sheet's script, or this browser through Gmail) sends it once that time has passed.
 * Until then the user can stop it. The sheet's script reads the same JSON, so keep the fields in step with connector.gs.
 */
export interface AutoMail {
  id: string // one per email, so it is never sent twice
  to: string
  subject: string
  body: string
  name: string // the sender's display name
  me?: string // who signs it, to write it again if the lead is corrected
  due: number // ms
  error?: string // why it was not sent; it then waits for the user
}

export function readAuto(s: string): AutoMail | null {
  if (!s) return null
  try {
    const m = JSON.parse(s)
    return m && typeof m.to === 'string' && typeof m.body === 'string' && Number.isFinite(m.due) ? m : null
  } catch { return null }
}

const domain = (s: string) => {
  try { return new URL(/^https?:\/\//.test(s) ? s : 'https://' + s).hostname.replace(/^www\./, '').toLowerCase() } catch { return '' }
}

/** Why this lead gets no automatic email, or '' when it does. */
export function skipReason(l: Lead, p: Profile): string {
  const a = p.mail.auto
  if (!a.on) return 'Automatic emails are off.'
  const to = mailTo(l.email)
  if (!to) return 'No email address.'
  if (l.temp === 'Needs review') return 'Not read by the AI.'
  if (l.confidence.toLowerCase() === 'low') return 'The card was hard to read, so the address may be wrong.'
  if (l.lead_type === NOT_RELEVANT) return 'Marked not relevant.'
  const own = domain(p.website)
  const theirs = to.split('@')[1].toLowerCase()
  if (own && (theirs === own || theirs.endsWith('.' + own))) return 'Someone from your own company.'
  if (a.who === 'strong' && pickMail(l) !== 'strong') return 'Not a hot lead.'
  return ''
}

/** The email to queue for a new lead, as the JSON kept on the lead, or '' when it gets none. `me` signs it. */
export function queueFor(l: Lead, p: Profile, me: string, now = Date.now()): string {
  if (skipReason(l, p)) return ''
  const t = fillMail(p.mail[pickMail(l)], l, p, me)
  const m: AutoMail = {
    id: 'M' + now.toString(36) + Math.random().toString(36).slice(2, 6),
    to: mailTo(l.email), subject: t.subject, body: t.body,
    name: [me, p.company].filter(Boolean).join(', '), me,
    due: now + p.mail.auto.wait * 60_000,
  }
  return JSON.stringify(m)
}

/**
 * The lead with its queued email brought in line with it, or null when nothing needs to change.
 * A corrected address, name or score writes the email again for the same time. One the user already emailed, or who should not get one now, loses it.
 */
export function revise(l: Lead, p: Profile): Lead | null {
  const old = readAuto(l.auto_mail)
  if (!old) return null
  if (l.emailed) return { ...l, auto_mail: '' }
  if (!p.mail.auto.on) return null // waits until they are on again
  const made = readAuto(queueFor(l, p, old.me ?? (l.by === 'You' ? '' : l.by)))
  if (!made) return { ...l, auto_mail: '' }
  if (made.to === old.to && made.subject === old.subject && made.body === old.body) return null
  return { ...l, auto_mail: JSON.stringify({ ...made, id: old.id, due: old.due }) }
}

/** When a queued email goes, in words: "at 14:32", or soon once it is due (the sender checks every few minutes). */
export function whenText(m: AutoMail, now = Date.now()): string {
  if (m.due <= now) return 'in the next few minutes'
  const d = new Date(m.due)
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  return d.toDateString() === new Date(now).toDateString() ? `at ${time}` : `on ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} at ${time}`
}

export const isDue = (l: Lead, now = Date.now()) => {
  const m = readAuto(l.auto_mail)
  return !!m && !m.error && !l.emailed && m.due <= now
}

/** Stop an email before it goes. Resolves false when it had already been sent. */
export async function cancel(store: LeadStore, id: string): Promise<boolean> {
  let sent = false
  await store.update(id, (s) => {
    if (!s.auto_mail) { sent = !!s.emailed; return null }
    return { ...s, auto_mail: '' }
  })
  return !sent
}

/** Send a failed email again, now. */
export const retry = (store: LeadStore, id: string, now = Date.now()) =>
  store.update(id, (s) => {
    const m = readAuto(s.auto_mail)
    if (!m) return null
    const { error: _, ...rest } = m
    return { ...s, auto_mail: JSON.stringify({ ...rest, due: now }) }
  })

/**
 * Send what is due, through `send`. Used where the browser itself sends (Google sign-in).
 * Each email is marked sent before it goes, so a crash cannot send it twice; a failure puts it back.
 * Returns how many went and how many failed. Stops at a temporary problem, such as no connection, and tries again next time.
 */
export async function sendDue(store: LeadStore, p: Profile, send: (m: AutoMail) => Promise<void>, now = Date.now(), most = 10): Promise<{ sent: number; failed: number }> {
  let sent = 0, failed = 0
  if (!p.mail.auto.on) return { sent, failed }
  for (const l of (await store.list()).filter((x) => isDue(x, now)).slice(0, most)) {
    const got: { mail?: AutoMail | null } = {}
    const marked = await store.update(l.id, (s) => {
      if (!isDue(s, now)) return null // stopped, or sent from another device
      got.mail = readAuto(s.auto_mail)
      return { ...s, auto_mail: '', emailed: fmtDate(now) }
    })
    const mail = got.mail
    if (!marked || !mail) continue
    try {
      await send(mail)
      sent++
    } catch (e) {
      const temporary = isTemporary(e)
      const back = temporary ? mail : { ...mail, error: e instanceof Error ? e.message : 'Could not send.' }
      await store.update(l.id, (s) => ({ ...s, auto_mail: JSON.stringify(back), emailed: '' }))
      if (temporary) break
      failed++
    }
  }
  return { sent, failed }
}

/* ---------------------------------------------------------------- an email as Gmail's API takes it */

const utf8 = (s: string) => new TextEncoder().encode(s)
const b64 = (bytes: Uint8Array) => {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}
const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim()
/** A header value: plain when it is plain ASCII, otherwise encoded so any language survives. */
const word = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(utf8(s))}?=`)
const person = (name: string, email: string) => {
  const n = oneLine(name)
  if (!n) return email
  return /^[\x20-\x7e]*$/.test(n) ? `"${n.replace(/["\\]/g, '\\$&')}" <${email}>` : `${word(n)} <${email}>`
}

/** The whole message, base64url as Gmail's `raw` field wants. `from` is the signed-in address; without it Gmail uses the account's own. */
export function rawMail(m: Pick<AutoMail, 'to' | 'subject' | 'body' | 'name'>, from = ''): string {
  const to = mailTo(m.to)
  if (!to) throw new Error('This email address is not usable.')
  const body = b64(utf8(m.body.replace(/\r?\n/g, '\r\n'))).replace(/.{76}/g, '$&\r\n')
  const head = [
    from && `From: ${person(m.name, from)}`,
    `To: ${to}`,
    `Subject: ${word(oneLine(m.subject))}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
  ].filter(Boolean)
  return b64(utf8(head.join('\r\n') + '\r\n\r\n' + body)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

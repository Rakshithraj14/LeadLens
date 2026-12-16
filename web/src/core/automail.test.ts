import { describe, expect, it, vi } from 'vitest'
import { cancel, isDue, queueFor, rawMail, readAuto, retry, revise, sendDue, skipReason } from './automail'
import { DemoStore } from './demo'
import { TryLater } from './later'
import { emptyLead, type Lead } from './lead'
import { LinkStore, connectorScript } from './link'
import { DEFAULT_CRITERIA, DEFAULT_LEAD_TYPES, DEFAULT_MAIL, Profile } from './profile'

const base = Profile.parse({ company: 'Bean & Co', website: 'www.bean.example', offer: 'x', idealCustomer: 'y', leadTypes: DEFAULT_LEAD_TYPES, criteria: DEFAULT_CRITERIA })
const on = (over: Partial<Profile['mail']['auto']> = {}): Profile => ({ ...base, mail: { ...DEFAULT_MAIL, auto: { on: true, who: 'all', wait: 10, ...over } } })
const lead = (over: Partial<Lead> = {}) => emptyLead({ event: 'Expo', name: 'Mira', company: 'Saltline', email: 'mira@saltline.example', lead_type: 'Customer', temp: 'Warm', fit: 60, confidence: 'high', ...over })
const T0 = Date.parse('2026-12-14T10:00:00')

describe('which leads get an automatic email', () => {
  it('skips what could go wrong or should not be emailed', () => {
    expect(skipReason(lead(), base)).toMatch(/off/)
    expect(skipReason(lead(), on())).toBe('')
    expect(skipReason(lead({ email: '' }), on())).toMatch(/No email/)
    expect(skipReason(lead({ email: 'not an address' }), on())).toMatch(/No email/)
    expect(skipReason(lead({ temp: 'Needs review' }), on())).toMatch(/Not read/)
    expect(skipReason(lead({ confidence: 'low' }), on())).toMatch(/hard to read/)
    expect(skipReason(lead({ lead_type: 'Not relevant' }), on())).toMatch(/not relevant/)
    expect(skipReason(lead({ email: 'suraj@bean.example' }), on())).toMatch(/own company/)
    expect(skipReason(lead({ email: 'a@mail.bean.example' }), on())).toMatch(/own company/)
    expect(skipReason(lead({ email: 'a@notbean.example' }), on())).toBe('')
    expect(skipReason(lead({ fit: 74 }), on({ who: 'strong' }))).toMatch(/hot/)
    expect(skipReason(lead({ fit: 80, temp: 'Hot' }), on({ who: 'strong' }))).toBe('')
  })
  it('writes the email now, picked by score and signed by whoever scanned', () => {
    const m = readAuto(queueFor(lead({ fit: 80, temp: 'Hot' }), on({ wait: 15 }), 'Surya', T0))!
    expect(m).toMatchObject({ to: 'mira@saltline.example', subject: 'Next steps for Saltline and Bean & Co', name: 'Surya, Bean & Co', due: T0 + 15 * 60_000 })
    expect(m.body).toMatch(/^Dear Mira,[\s\S]*at Expo[\s\S]*Surya\nBean & Co$/)
    expect(readAuto(queueFor(lead(), on(), '', T0))!.subject).toBe('Following up from Bean & Co')
    expect(readAuto(queueFor(lead({ fit: 20, temp: 'Cold' }), on(), '', T0))!.subject).toBe('Thank you for meeting with Bean & Co')
    expect(queueFor(lead({ email: '' }), on(), '')).toBe('')
  })
})

describe('a queued email follows its lead', () => {
  const l = lead({ auto_mail: queueFor(lead(), on(), 'Sam', T0) })
  const was = readAuto(l.auto_mail)!
  it('is written again when the lead is corrected, for the same time', () => {
    expect(revise({ ...l, notes: 'Called' }, on())).toBeNull()
    const m = readAuto(revise({ ...l, email: 'mira@new.example', name: 'Meera', temp: 'Hot', fit: 80 }, on())!.auto_mail)!
    expect(m).toMatchObject({ id: was.id, due: was.due, to: 'mira@new.example', subject: 'Next steps for Saltline and Bean & Co' })
    expect(m.body).toMatch(/^Dear Meera,[\s\S]*Sam\nBean & Co$/)
  })
  it('is dropped when it should no longer go, and waits while automatic emails are off', () => {
    for (const over of [{ emailed: '2026-12-14 10:01' }, { email: '' }, { lead_type: 'Not relevant' }]) expect(revise({ ...l, ...over }, on())!.auto_mail).toBe('')
    expect(revise({ ...l, name: 'Meera' }, base)).toBeNull()
  })
})

describe('sending from this browser', () => {
  async function setup(leads: Lead[]) {
    const s = new DemoStore()
    for (const l of (await s.list())) await s.deleteLead(l.id)
    await s.addMissing(leads)
    return s
  }
  const queued = (id: string, over = {}) => lead({ id, auto_mail: queueFor(lead(), on(), 'Sam', T0), ...over })

  it('sends what is due once, and marks it sent', async () => {
    const s = await setup([queued('a'), queued('b', { auto_mail: queueFor(lead(), on({ wait: 60 }), 'Sam', T0) })])
    const send = vi.fn(async () => {})
    expect(await sendDue(s, on(), send, T0 + 9 * 60_000)).toEqual({ sent: 0, failed: 0 }) // not yet
    expect(await sendDue(s, on(), send, T0 + 10 * 60_000)).toEqual({ sent: 1, failed: 0 })
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: 'mira@saltline.example' }))
    const a = (await s.list()).find((l) => l.id === 'a')!
    expect(a).toMatchObject({ auto_mail: '', emailed: '2026-12-14 10:10' })
    expect(await sendDue(s, on(), send, T0 + 20 * 60_000)).toEqual({ sent: 0, failed: 0 })
    expect(await sendDue(s, { ...on(), mail: { ...on().mail, auto: { ...on().mail.auto, on: false } } }, send, T0 + 90 * 60_000)).toEqual({ sent: 0, failed: 0 })
    expect(send).toHaveBeenCalledTimes(1)
  })
  it('does not send again when an older open copy of the lead is saved', async () => {
    const s = await setup([queued('a')])
    const open = (await s.list())[0] // the lead sheet was opened before it went
    await sendDue(s, on(), async () => {}, T0 + 11 * 60_000)
    const saved = await s.saveLead({ ...open, notes: 'Called' })
    expect(saved).toMatchObject({ notes: 'Called', auto_mail: '', emailed: '2026-12-14 10:11' })
    expect(isDue((await s.list())[0], T0 + 99 * 60_000)).toBe(false)
  })
  it('can be stopped before it goes, and says so when it is too late', async () => {
    const s = await setup([queued('a'), queued('b')])
    expect(await cancel(s, 'a')).toBe(true)
    await sendDue(s, on(), async () => {}, T0 + 11 * 60_000)
    expect(await cancel(s, 'b')).toBe(false)
    expect((await s.list()).map((l) => [l.id, l.emailed])).toEqual(expect.arrayContaining([['a', ''], ['b', '2026-12-14 10:11']]))
  })
  it('keeps a refused email for the user, and one that hit a passing problem for next time', async () => {
    const s = await setup([queued('a'), queued('b')])
    const r = await sendDue(s, on(), async (m) => { if (m.to) throw new Error('Google 403: Insufficient Permission') }, T0 + 11 * 60_000)
    expect(r).toEqual({ sent: 0, failed: 2 })
    const a = (await s.list()).find((l) => l.id === 'a')!
    expect(a.emailed).toBe('')
    expect(readAuto(a.auto_mail)?.error).toMatch(/Insufficient/)
    expect(isDue(a, T0 + 99 * 60_000)).toBe(false) // waits for Try again
    await retry(s, 'a', T0 + 12 * 60_000)
    const flaky = vi.fn(async () => { throw new TryLater('Could not reach Google.') })
    expect(await sendDue(s, on(), flaky, T0 + 13 * 60_000)).toEqual({ sent: 0, failed: 0 })
    expect(flaky).toHaveBeenCalledTimes(1) // stops at the first passing problem
    expect(isDue((await s.list()).find((l) => l.id === 'a')!, T0 + 13 * 60_000)).toBe(true)
  })
})

describe("Gmail's raw format", () => {
  const decode = (raw: string) => new TextDecoder().decode(Uint8Array.from(atob(raw.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))
  it('builds a plain-text message that keeps any language and cannot add headers', () => {
    const text = decode(rawMail({ to: 'mira@saltline.example', subject: 'Merci, Zoë\nBcc: evil@x.example', body: 'Hello\nشكرا', name: 'Surya, GPU NET' }, 'me@gpu.example'))
    const [head, body] = text.split('\r\n\r\n')
    expect(head).toContain('From: "Surya, GPU NET" <me@gpu.example>')
    expect(head).toContain('To: mira@saltline.example')
    expect(head).toMatch(/^Subject: =\?UTF-8\?B\?.+\?=$/m)
    expect(head).not.toMatch(/^Bcc:/m)
    expect(new TextDecoder().decode(Uint8Array.from(atob(body.replace(/\r\n/g, '')), (c) => c.charCodeAt(0)))).toBe('Hello\r\nشكرا')
    expect(decode(rawMail({ to: 'a@b.example', subject: 's', body: 'b', name: '' }))).not.toContain('From:')
    expect(() => rawMail({ to: 'nope', subject: 's', body: 'b', name: '' })).toThrow()
  })
})

/** connector.gs with enough of Google's services to run it, including email, the timer and stored properties. */
function fakeGoogle({ quota = 100, mailAllowed = true } = {}) {
  const tabs: Record<string, unknown[][]> = {}
  const tab = (name: string) => {
    const v = tabs[name]
    return {
      getLastRow: () => v.length, getLastColumn: () => Math.max(0, ...v.map((r) => r.length)), getMaxRows: () => 1000, getMaxColumns: () => 100,
      deleteRow: (n: number) => { v.splice(n - 1, 1) },
      getRange: (r: number, c: number, h = 1, w = 1) => ({
        getValue: () => v[r - 1]?.[c - 1] ?? '',
        getValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => v[r - 1 + i]?.[c - 1 + j] ?? '')),
        setValues: (x: unknown[][]) => x.forEach((row, i) => {
          const at = (v[r - 1 + i] ??= [])
          row.forEach((s, j) => { at[c - 1 + j] = typeof s === 'string' ? s.replace(/^'/, '') : s })
        }),
      }),
    }
  }
  const book = { getUrl: () => 'https://docs.google.com/spreadsheets/d/x', getSheetByName: (n: string) => (tabs[n] ? tab(n) : null), insertSheet: (n: string) => { tabs[n] = []; return tab(n) } }
  const sent: { to: string; subject: string; name?: string }[] = []
  const triggers: string[] = []
  const props: Record<string, string> = {}
  const mail = {
    getRemainingDailyQuota: () => { if (!mailAllowed) throw new Error('Authorization is required'); return quota - sent.length },
    sendEmail: (m: { to: string; subject: string; name?: string }) => { sent.push(m) },
  }
  const g = new Function('SpreadsheetApp', 'LockService', 'ContentService', 'MailApp', 'ScriptApp', 'PropertiesService', 'Utilities', 'Session',
    connectorScript('secret') + '\nreturn { doPost, sendDue }')(
    { getActiveSpreadsheet: () => book }, { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) },
    { MimeType: {}, createTextOutput: (s: string) => ({ setMimeType: () => s }) },
    mail,
    { getProjectTriggers: () => triggers.map((f) => ({ getHandlerFunction: () => f })), newTrigger: (f: string) => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => { triggers.push(f) } }) }) }) },
    { getScriptProperties: () => ({ getProperty: (k: string) => props[k] ?? null, setProperty: (k: string, v: string) => { props[k] = v } }) },
    { formatDate: (d: Date) => d.toISOString().slice(0, 16).replace('T', ' ') }, { getScriptTimeZone: () => 'UTC' })
  vi.stubGlobal('fetch', async (_: string, init: { body: string }) => new Response(g.doPost({ postData: { contents: init.body } })))
  return { tabs, sent, triggers, sendDue: g.sendDue as () => void }
}

describe('sending from the sheet script', () => {
  const link = 'https://script.google.com/macros/s/abc/exec#secret'
  it('starts its timer, sends each due email once, and only while automatic emails are on', async () => {
    const g = fakeGoogle()
    const s = new LinkStore(link)
    await s.open()
    expect(s.sender()).toBe('script')
    expect(g.triggers).toEqual(['sendDue'])
    await s.saveProfile(on())
    const now = Date.now()
    await s.saveScan('a', [lead({ id: 'a', auto_mail: queueFor(lead(), on(), 'Sam', now - 11 * 60_000) })])
    await s.saveScan('b', [lead({ id: 'b', email: 'bo@x.example', phone: '1', auto_mail: queueFor(lead({ email: 'bo@x.example' }), on(), 'Sam', now) })])
    const stale = (await s.list()).find((l) => l.id === 'a')!
    g.sendDue()
    expect(g.sent).toEqual([expect.objectContaining({ to: 'mira@saltline.example', name: 'Sam, Bean & Co' })])
    let a = (await s.list()).find((l) => l.id === 'a')!
    expect(a.auto_mail).toBe('')
    expect(a.emailed).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d$/)
    // Someone's phone writes back an older copy that still holds the queued email: it is never sent twice.
    const head = g.tabs.LeadLens[0] as string[]
    const row = g.tabs.LeadLens.findIndex((r) => r[head.indexOf('Lead ID')] === 'a')
    g.tabs.LeadLens[row][head.indexOf('Auto email')] = stale.auto_mail
    g.tabs.LeadLens[row][head.indexOf('Emailed on')] = ''
    g.sendDue()
    expect(g.sent).toHaveLength(1)
    a = (await s.list()).find((l) => l.id === 'a')!
    expect(a.auto_mail).toBe('')
    await s.saveProfile(base) // switched off: queued emails wait
    await s.update('b', (l) => ({ ...l, auto_mail: JSON.stringify({ ...readAuto(l.auto_mail)!, due: 0 }) }))
    g.sendDue()
    expect(g.sent).toHaveLength(1)
  })
  it('stops at the daily limit, and reports a script that cannot send yet or is too old', async () => {
    const g = fakeGoogle({ quota: 0 })
    const s = new LinkStore(link)
    await s.open()
    await s.saveProfile(on())
    await s.saveScan('a', [lead({ id: 'a', auto_mail: queueFor(lead(), on(), '', Date.now() - 3_600_000) })])
    g.sendDue()
    expect(g.sent).toHaveLength(0)
    expect((await s.list())[0].auto_mail).not.toBe('')

    fakeGoogle({ mailAllowed: false })
    const t = new LinkStore(link)
    await t.open()
    expect(t.sender()).toBe('script-auth')
  })
})

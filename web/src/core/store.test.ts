import { describe, expect, it, vi } from 'vitest'
import * as google from './google'
import { emptyLead } from './lead'
import { LinkStore, connectorScript, parseLink } from './link'
import { DEFAULT_CRITERIA, DEFAULT_LEAD_TYPES, Profile } from './profile'
import { viewFormula } from './events'
import { COLUMNS, GoogleStore, HEADERS, fromRow, peopleFrom, toCsv, toRow } from './store'

const profile = Profile.parse({ company: 'A', offer: 'x', idealCustomer: 'y', leadTypes: DEFAULT_LEAD_TYPES, criteria: DEFAULT_CRITERIA })

describe('sheet rows', () => {
  it('round-trips a lead, even when the user reordered and added columns', () => {
    const header = [...COLUMNS.map((c) => c[1])].reverse()
    header.splice(3, 0, 'My own column')
    const l = emptyLead({ name: 'Ana', phone: '+971 50 123 4567', fit: 72, temp: 'Warm', scores: { need: 30, region: 10 }, createdAt: Date.parse('2026-12-06T14:05:00') })
    const row = toRow(l, header, profile)
    expect(row[header.indexOf('My own column')]).toBeNull()
    expect(row[header.indexOf('WhatsApp')]).toBe('https://wa.me/971501234567')
    expect(row[header.indexOf('Score breakdown')]).toContain('Region 10/10')
    const back = fromRow(row, header)
    expect(back).toEqual(l)
  })
})

/** Just enough of Google's Apps Script to run connector.gs. A leading apostrophe means "keep as text", as in Sheets. */
function fakeGoogle() {
  const tabs: Record<string, unknown[][]> = {}
  const tab = (name: string) => {
    const v = tabs[name]
    const a1 = (c: number) => (c > 26 ? String.fromCharCode(64 + Math.floor((c - 1) / 26)) : '') + String.fromCharCode(65 + ((c - 1) % 26))
    return {
      insertColumnsAfter() {}, setFrozenRows() {}, protect: () => ({ setWarningOnly: () => ({ setDescription() {} }) }),
      getLastRow: () => v.length, getLastColumn: () => Math.max(0, ...v.map((r) => r.length)), getMaxRows: () => 1000, getMaxColumns: () => 100,
      deleteRow: (n: number) => { v.splice(n - 1, 1) },
      getRange: (r: number, c: number, h = 1, w = 1) => ({
        getA1Notation: () => a1(c) + r, setFormula: (f: string) => { v[0] = [f] },
        getValue: () => v[r - 1]?.[c - 1] ?? '',
        getValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => v[r - 1 + i]?.[c - 1 + j] ?? '')),
        setValues: (x: unknown[][]) => x.forEach((row, i) => {
          if (row.some((s) => typeof s === 'string' && s && s[0] !== "'")) throw new Error('unescaped text')
          const at = (v[r - 1 + i] ??= [])
          row.forEach((s, j) => { at[c - 1 + j] = typeof s === 'string' ? s.replace(/^'/, '') : s })
        }),
      }),
    }
  }
  const book = { getUrl: () => 'https://docs.google.com/spreadsheets/d/x', getSheetByName: (n: string) => (tabs[n] ? tab(n) : null), insertSheet: (n: string) => { tabs[n] = []; return tab(n) } }
  const doPost = new Function('SpreadsheetApp', 'LockService', 'ContentService', connectorScript('secret') + '\nreturn doPost')(
    { getActiveSpreadsheet: () => book }, { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    { MimeType: {}, createTextOutput: (s: string) => ({ setMimeType: () => s }) })
  vi.stubGlobal('fetch', async (_: string, init: { body: string }) => new Response(doPost({ postData: { contents: init.body } })))
  return tabs
}

describe('sheet link', () => {
  const link = 'https://script.google.com/macros/s/abc/exec'
  it('saves, merges duplicates, edits and deletes through the real connector script', async () => {
    const tabs = fakeGoogle()
    const s = new LinkStore(link + '#secret')
    await s.open()
    expect(s.profile).toBeNull()
    await s.saveProfile(profile)
    const lead = (id: string, over = {}) => emptyLead({ id, name: 'Ana', phone: '+971 50 123 4567', temp: 'Warm', fit: 60, scores: { need: 30 }, ...over })
    // Two scans of the same person finishing at the same moment become one row.
    await Promise.all([s.saveScan('a', [lead('a', { notes: '=1+1' })]), s.saveScan('b', [lead('b', { email: 'ana@x.example' })])])
    await s.saveScan('c', [lead('c', { name: 'Bo', phone: '' })])
    expect(tabs.LeadLens).toHaveLength(3)
    tabs.LeadLens[0].splice(2, 0, 'Mine'); tabs.LeadLens.slice(1).forEach((r) => r.splice(2, 0, 'keep me')) // the user adds a column
    const again = new LinkStore(link + '#secret')
    await again.open()
    expect(again.profile).toEqual(profile)
    const ana = (await again.list()).find((l) => l.name === 'Ana')!
    expect(ana).toMatchObject({ id: 'a', email: 'ana@x.example', phone: '+971 50 123 4567', fit: 60, scores: { need: 30 } })
    expect(ana.notes).toMatch(/^=1\+1/)
    await again.saveLead({ ...ana, notes: 'Call' })
    await again.deleteLead('c')
    expect(tabs.LeadLens[1][2]).toBe('keep me')
    expect((await again.list()).map((l) => l.notes)).toEqual(['Call'])
    expect(await again.addMissing([lead('a'), lead('z')])).toBe(1)
  })
  it('gives each event one tab, and keeps someone met twice in both', async () => {
    const tabs = fakeGoogle()
    const s = new LinkStore(link + '#secret')
    await s.open()
    expect(s.eventTabs).toBe(true)
    const ana = (id: string, event: string) => emptyLead({ id, name: 'Ana', email: 'ana@x.example', temp: 'Warm', event })
    await s.saveScan('a', [ana('a', 'GITEX "26"')])
    await s.saveScan('b', [ana('b', 'Settings')])
    await s.saveScan('c', [ana('c', '')])
    expect((await s.list()).map((l) => l.event)).toEqual(['GITEX "26"; Settings'])
    expect(Object.keys(tabs)).toEqual(['LeadLens', 'LeadLens settings', 'GITEX "26"', 'Settings event'])
    // The script and the app build the same formula, for tabs with different names.
    expect(tabs['GITEX "26"'][0][0]).toBe(viewFormula('GITEX "26"', HEADERS).replaceAll('Leads!', 'LeadLens!'))
  })
  it('refuses a wrong key', async () => {
    fakeGoogle()
    await expect(new LinkStore(link + '#nope').open()).rejects.toThrow('key does not match')
  })
  it('accepts only Apps Script links', () => {
    expect(parseLink(link, 'k')).toEqual({ link: link + '#k' })
    expect(parseLink(` ${link}#theirs `, 'k')).toEqual({ link: link + '#theirs' })
    expect(parseLink('https://script.google.com/a/macros/corp.example/s/abc/exec', 'k')).toHaveProperty('link')
    for (const bad of ['', 'https://docs.google.com/spreadsheets/d/1/edit', 'https://evil.example/macros/s/a/exec', 'postgres://u:p@h/db', link.replace('exec', 'dev')]) expect(parseLink(bad, 'k')).toHaveProperty('error')
  })
})

it('exports CSV that keeps phone numbers and defuses formulas', () => {
  const csv = toCsv([emptyLead({ name: '=HYPERLINK("x")', phone: '+971 50 123', notes: 'a, "b"' })], profile)
  expect(csv).toContain(`"'=HYPERLINK(""x"")"`)
  expect(csv).toContain(',+971 50 123,')
  expect(csv).toContain('"a, ""b"""')
})

it('lists who a sheet is shared with, owner first', () => {
  expect(peopleFrom([
    { id: '1', type: 'user', role: 'writer', displayName: 'Asha', emailAddress: 'asha@x.com' },
    { id: '2', type: 'user', role: 'reader', emailAddress: 'new@x.com' },
    { id: '3', type: 'user', role: 'owner', displayName: 'Zed', emailAddress: 'zed@x.com' },
    { id: '4', type: 'user', role: 'writer', displayName: 'Gone', deleted: true },
    { id: '5', type: 'anyone', role: 'reader' },
  ]).map((p) => `${p.name}: ${p.role}`)).toEqual(['Zed: Owner', 'Anyone with the link: Can view', 'Asha: Can edit', 'new@x.com: Can view'])
  expect(peopleFrom(undefined)).toEqual([])
})

it('adds an event tab once in a signed-in sheet, and still saves the lead when that fails', async () => {
  const sent: string[] = []
  let refuse = true
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} })
  vi.spyOn(google, 'gfetch').mockImplementation(async (url, init) => {
    if (init?.method) sent.push(`${url.split('/').pop()!.split('?')[0]} ${String(init.body)}`)
    if (url.includes(':batchUpdate') && refuse) throw new Error('busy')
    if (url.includes('fields=sheets.properties')) return Response.json({ sheets: [{ properties: { title: 'Leads', sheetId: 0 } }, { properties: { title: 'Mine' } }] })
    if (url.includes('1:1')) return Response.json({ values: [HEADERS] })
    if (url.includes('drive/v3')) return Response.json({ files: [{ id: 'x' }] })
    return Response.json({})
  })
  const s = new GoogleStore()
  await s.open()
  const save = (id: string, event: string) => s.saveScan(id, [emptyLead({ id, event, email: id + '@x.example' })])
  await save('a', 'Expo')
  refuse = false
  await save('b', 'Expo'); await save('c', 'Expo'); await save('d', 'Mine')
  expect(sent.filter((x) => x.includes('addSheet'))).toHaveLength(2) // refused once, then made once
  expect(sent.filter((x) => x.startsWith('Leads!A1:append'))).toHaveLength(4)
})

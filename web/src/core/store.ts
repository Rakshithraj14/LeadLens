import { canSend, gfetch } from './google'
import { eventsOf, tabTitle, viewFormula } from './events'
import { breakdown, emptyLead, isDuplicate, merge, waLink, type Lead } from './lead'
import { Profile } from './profile'

/**
 * Saving rules, plus the Google sign-in store (a sheet with "Leads" + "Settings" tabs and a Drive photo folder).
 * Columns are found by header name, so users can reorder or add columns.
 * ponytail: GoogleStore has no cross-device lock; two phones editing the same existing row at once can overwrite.
 */

const SHEET_NAME = 'LeadLens Leads'
const FOLDER_NAME = 'LeadLens Photos'
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets'
const DRIVE = 'https://www.googleapis.com/drive/v3/files'

type Col = [keyof Lead | 'whatsapp' | 'breakdown', string]
export const COLUMNS: Col[] = [
  ['id', 'Lead ID'], ['createdAt', 'Scanned at'], ['by', 'Scanned by'], ['event', 'Event'], ['name', 'Name'], ['job_title', 'Job title'],
  ['company', 'Company'], ['phone', 'Phone'], ['email', 'Email'], ['website', 'Website'], ['linkedin', 'LinkedIn'],
  ['city_country', 'City / Country'], ['industry', 'Industry'], ['company_size', 'Company size'], ['works_on', 'What they work on'],
  ['lead_type', 'Lead type'], ['fit', 'Fit %'], ['temp', 'Temperature'], ['why', 'Why this score'], ['pitch', 'Pitch / next step'],
  ['notes', 'Notes'], ['follow_up', 'Follow-up'], ['whatsapp', 'WhatsApp'], ['source', 'Source'], ['photo', 'Photo'],
  ['breakdown', 'Score breakdown'], ['reasoning', 'Score reasoning'], ['confidence', 'Read confidence'], ['scores', 'Score data'],
  ['emailed', 'Emailed on'], ['messaged', 'WhatsApp sent on'], ['auto_mail', 'Auto email'],
]
export const HEADERS = COLUMNS.map((c) => c[1])

const pad = (n: number) => String(n).padStart(2, '0')
export function fmtDate(ms: number) {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Lead to sheet values, in the sheet's own column order. */
export function toRow(l: Lead, header: string[], profile: Profile | null): (string | number | null)[] {
  return header.map((h) => {
    const key = COLUMNS.find((c) => c[1] === h)?.[0]
    if (!key) return null // the user's own column: null leaves the cell alone
    if (key === 'createdAt') return fmtDate(l.createdAt)
    if (key === 'whatsapp') return waLink(l.phone)
    if (key === 'breakdown') return profile && Object.keys(l.scores).length ? breakdown(l.scores, profile.criteria) : ''
    if (key === 'scores') return Object.keys(l.scores).length ? JSON.stringify(l.scores) : ''
    const v = l[key as keyof Lead]
    return typeof v === 'number' ? v : String(v ?? '')
  })
}

export function fromRow(r: unknown[], header: string[]): Lead {
  const l = emptyLead({ id: '' }) as unknown as Record<string, unknown>
  header.forEach((h, i) => {
    const key = COLUMNS.find((c) => c[1] === h)?.[0]
    const v = r[i]
    if (!key || key === 'whatsapp' || key === 'breakdown' || v == null || v === '') return
    if (key === 'createdAt') l.createdAt = Date.parse(String(v).replace(' ', 'T')) || 0
    else if (key === 'fit') l.fit = Number(v) || 0
    else if (key === 'scores') { try { l.scores = JSON.parse(String(v)) } catch { /* edited by hand */ } }
    else l[key] = String(v)
  })
  return l as unknown as Lead
}

interface Sheet { id: string; leadsTab: number; header: string[]; tabs: Set<string> }
export interface Row { row: number; lead: Lead } // row is 1-based

/** What the app needs from storage. */
export interface LeadStore {
  profile: Profile | null
  readonly url: string
  open(): Promise<void>
  saveProfile(p: Profile): Promise<void>
  /** The settings as saved now: a teammate may have changed them since this store opened. */
  readProfile(): Promise<Profile | null>
  list(): Promise<Lead[]>
  saveScan(scanId: string, leads: Lead[]): Promise<{ leads: Lead[]; repeated: boolean }>
  saveLead(l: Lead): Promise<Lead>
  deleteLead(id: string): Promise<void>
  savePhoto(scanId: string, blob: Blob): Promise<string>
  /** Add leads this store does not have yet, as they are. */
  addMissing(leads: Lead[]): Promise<number>
  /** Change a lead as it is saved now, not as an open copy of it remembers it. Resolves with the saved lead, or null if `fn` changed nothing or it is gone. */
  update(id: string, fn: (saved: Lead) => Lead | null): Promise<Lead | null>
  /** What sends automatic emails for this store, and whether it is ready. */
  sender(): Sender
}

/**
 * none: nothing can send (leads on this device, or the demo).
 * script / script-old / script-auth: the sheet's own script sends; it is ready, too old, or not yet allowed to send email.
 * gmail / gmail-allow: this browser sends through Gmail; it is allowed, or still needs permission.
 */
export type Sender = 'none' | 'script' | 'script-old' | 'script-auth' | 'gmail' | 'gmail-allow'
export const canQueue = (s: Sender) => s === 'script' || s === 'gmail'

/** Saving rules shared by every store. A store only supplies reading, appending, writing and removing rows. */
export abstract class RowStore implements LeadStore {
  profile: Profile | null = null
  abstract readonly url: string
  abstract open(): Promise<void>
  abstract saveProfile(p: Profile): Promise<void>
  abstract readProfile(): Promise<Profile | null>
  abstract savePhoto(scanId: string, blob: Blob): Promise<string>
  protected abstract rows(): Promise<Row[]>
  protected abstract append(leads: Lead[]): Promise<void>
  protected abstract write(at: Row, l: Lead): Promise<void>
  protected abstract remove(at: Row): Promise<void>

  private queue: Promise<unknown> = Promise.resolve()
  /** One change at a time, so two scans finishing together cannot miss each other's duplicates or shift rows. */
  private turn<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.queue.then(fn)
    this.queue = p.catch(() => {})
    return p
  }

  async list(): Promise<Lead[]> {
    return (await this.rows()).map((x) => x.lead).sort((a, b) => b.createdAt - a.createdAt)
  }

  /**
   * Save the leads from one scan. Safe to call again with the same scan id (returns what is saved).
   * Duplicates (same email or phone) are merged into the existing row.
   */
  saveScan(scanId: string, leads: Lead[]): Promise<{ leads: Lead[]; repeated: boolean }> {
    return this.turn(async () => {
      let rows = await this.rows()
      const mine = (x: Row) => x.lead.id === scanId || x.lead.id.startsWith(scanId + '-')
      const done = rows.filter((x) => mine(x) && x.lead.temp !== 'Needs review')
      if (done.length) return { leads: done.map((x) => x.lead), repeated: true }
      const review = rows.find((x) => mine(x) && x.lead.temp === 'Needs review')
      if (review) {
        if (leads.every((l) => l.temp === 'Needs review')) return { leads: [review.lead], repeated: true }
        await this.remove(review)
        rows = await this.rows()
      }
      const out: Lead[] = []
      const fresh: Lead[] = []
      for (const l of leads) {
        const dup = l.temp === 'Needs review' ? undefined : rows.find((x) => isDuplicate(l, x.lead))
        if (dup) {
          const m = merge(dup.lead, l, fmtDate(Date.now()))
          await this.write(dup, m)
          dup.lead = m
          out.push(m)
        } else {
          fresh.push(l)
          out.push(l)
        }
      }
      if (fresh.length) await this.append(fresh)
      return { leads: out, repeated: false }
    })
  }

  sender(): Sender { return 'none' }

  /**
   * Update an existing lead, or add it if it is new.
   * The automatic email is kept as saved: it changes only through `update`, so a copy opened before it was sent cannot queue it again.
   */
  saveLead(l: Lead) {
    return this.turn(async () => {
      const found = (await this.rows()).find((x) => x.lead.id === l.id)
      if (found) {
        const s = found.lead
        const sentSince = !!l.auto_mail && !s.auto_mail && !!s.emailed
        l = { ...l, auto_mail: s.auto_mail, emailed: sentSince ? s.emailed : l.emailed }
        await this.write(found, l)
      } else await this.append([l])
      return l
    })
  }

  update(id: string, fn: (saved: Lead) => Lead | null) {
    return this.turn(async () => {
      const found = (await this.rows()).find((x) => x.lead.id === id)
      const next = found && fn(found.lead)
      if (!found || !next) return null
      await this.write(found, next)
      return next
    })
  }

  deleteLead(id: string) {
    return this.turn(async () => {
      const found = (await this.rows()).find((x) => x.lead.id === id)
      if (found) await this.remove(found)
    })
  }

  addMissing(leads: Lead[]) {
    return this.turn(async () => {
      const have = new Set((await this.rows()).map((x) => x.lead.id))
      const fresh = leads.filter((l) => !have.has(l.id))
      if (fresh.length) await this.append(fresh)
      return fresh.length
    })
  }
}

export interface Person { id: string; name: string; email: string; role: string }
const ROLES: Record<string, string> = { owner: 'Owner', writer: 'Can edit', commenter: 'Can comment', reader: 'Can view' }

/** Who a Drive file is shared with, owner first. Google gives no name for some invited addresses. */
export function peopleFrom(permissions: any[] = []): Person[] {
  return permissions.filter((p) => !p.deleted).map((p) => ({
    id: String(p.id),
    name: p.type === 'anyone' ? 'Anyone with the link' : p.type === 'domain' ? `Everyone at ${p.displayName || p.domain}` : p.displayName || p.emailAddress || 'Unknown person',
    email: p.emailAddress ?? '',
    role: ROLES[p.role] ?? 'Has access',
  })).sort((a, b) => Number(b.role === 'Owner') - Number(a.role === 'Owner') || a.name.localeCompare(b.name))
}

/** Google sign-in: talks to the Sheets and Drive APIs with the user's own token. */
export class GoogleStore extends RowStore {
  private sheet: Sheet | null = null
  private folderId = ''

  get url() { return this.sheet ? `https://docs.google.com/spreadsheets/d/${this.sheet.id}` : '' }
  sender(): Sender { return canSend() ? 'gmail' : 'gmail-allow' }

  /** Find the user's LeadLens sheet and folder, creating them on first run. */
  async open(): Promise<void> {
    const id = (await findFile(SHEET_NAME, 'application/vnd.google-apps.spreadsheet')) ?? (await this.createSheet())
    const meta = await (await gfetch(`${SHEETS}/${id}?fields=sheets.properties`)).json()
    const leads = meta.sheets.find((s: any) => s.properties.title === 'Leads')
    const head = await (await gfetch(`${SHEETS}/${id}/values/Leads!1:1`)).json()
    let header: string[] = head.values?.[0] ?? []
    const missing = HEADERS.filter((h) => !header.includes(h))
    if (missing.length) { // new app version added columns: append them at the end
      // The sheet is created exactly as wide as its columns, so make room first.
      if (head.values?.length) await gfetch(`${SHEETS}/${id}:batchUpdate`, { method: 'POST', body: JSON.stringify({ requests: [{ appendDimension: { sheetId: leads.properties.sheetId, dimension: 'COLUMNS', length: missing.length } }] }) })
      header = [...header, ...missing]
      await this.put(id, 'Leads!A1', [header])
    }
    this.sheet = { id, leadsTab: leads.properties.sheetId, header, tabs: new Set(meta.sheets.map((s: any) => String(s.properties.title).toLowerCase())) }
    this.folderId = (await findFile(FOLDER_NAME, 'application/vnd.google-apps.folder')) ?? (await createFolder(FOLDER_NAME))
    this.profile = await this.readProfile()
  }

  async readProfile() {
    const s = await (await gfetch(`${SHEETS}/${this.s.id}/values/Settings!A2`)).json()
    return parseProfile(s.values?.[0]?.[0])
  }

  /** Give each event on these leads its own tab. The leads are saved already, so a problem here waits for the next save. */
  private async addTabs(leads: Lead[]) {
    for (const name of new Set(leads.flatMap((l) => eventsOf(l.event)))) {
      const title = tabTitle(name)
      const { header, tabs } = this.s
      if (tabs.has(title.toLowerCase())) continue // made before, or a tab of the user's own, which is left alone
      const sheetId = Math.floor(Math.random() * 2 ** 31)
      try {
        await gfetch(`${SHEETS}/${this.s.id}:batchUpdate`, { method: 'POST', body: JSON.stringify({ requests: [
          { addSheet: { properties: { sheetId, title, gridProperties: { frozenRowCount: 1, rowCount: 5000, columnCount: header.length } } } },
          { updateCells: { start: { sheetId, rowIndex: 0, columnIndex: 0 }, fields: 'userEnteredValue', rows: [{ values: [{ userEnteredValue: { formulaValue: viewFormula(name, header) } }] }] } },
          // Typing in this tab would break the formula, so Sheets warns first.
          { addProtectedRange: { protectedRange: { range: { sheetId }, warningOnly: true, description: 'Filled in from the Leads tab. Change leads there or in LeadLens.' } } },
        ] }) })
        tabs.add(title.toLowerCase())
      } catch { /* tried again with the next lead */ }
    }
  }

  private async createSheet(): Promise<string> {
    const res = await gfetch(SHEETS, {
      method: 'POST',
      body: JSON.stringify({
        properties: { title: SHEET_NAME },
        sheets: [
          { properties: { title: 'Leads', gridProperties: { frozenRowCount: 1, columnCount: HEADERS.length } } },
          { properties: { title: 'Settings' } },
        ],
      }),
    })
    const { spreadsheetId } = await res.json()
    await this.put(spreadsheetId, 'Leads!A1', [HEADERS])
    await this.put(spreadsheetId, 'Settings!A1', [['LeadLens settings. Change these in the app, not here.']])
    return spreadsheetId
  }

  private async put(id: string, range: string, values: unknown[][]) {
    await gfetch(`${SHEETS}/${id}/values/${encodeURIComponent(range)}?valueInputOption=RAW`, { method: 'PUT', body: JSON.stringify({ values }) })
  }

  private get s() {
    if (!this.sheet) throw new Error('Store not opened')
    return this.sheet
  }

  async saveProfile(p: Profile) {
    await this.put(this.s.id, 'Settings!A2', [[JSON.stringify(p)]])
    this.profile = p
  }

  protected async rows(): Promise<Row[]> {
    const j = await (await gfetch(`${SHEETS}/${this.s.id}/values/Leads?valueRenderOption=UNFORMATTED_VALUE`)).json()
    const vals: unknown[][] = j.values ?? []
    return vals.slice(1).map((r, i) => ({ row: i + 2, lead: fromRow(r, this.s.header) })).filter((x) => x.lead.id)
  }

  protected async append(leads: Lead[]) {
    const values = leads.map((l) => toRow(l, this.s.header, this.profile))
    await gfetch(`${SHEETS}/${this.s.id}/values/Leads!A1:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { method: 'POST', body: JSON.stringify({ values }) })
    await this.addTabs(leads)
  }

  protected async write({ row }: Row, l: Lead) {
    await this.put(this.s.id, `Leads!A${row}`, [toRow(l, this.s.header, this.profile)])
    await this.addTabs([l])
  }

  protected async remove({ row }: Row) {
    await gfetch(`${SHEETS}/${this.s.id}:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({ requests: [{ deleteDimension: { range: { sheetId: this.s.leadsTab, dimension: 'ROWS', startIndex: row - 1, endIndex: row } } }] }),
    })
  }

  /** Everyone the sheet is shared with, read from Google so it matches the Share window. */
  async people(): Promise<Person[]> {
    const fields = encodeURIComponent('permissions(id,type,role,displayName,emailAddress,domain,deleted)')
    return peopleFrom((await (await gfetch(`${DRIVE}/${this.s.id}/permissions?pageSize=100&fields=${fields}`)).json()).permissions)
  }

  /** Upload a photo to the LeadLens folder; reuses the file if this scan id was uploaded before. */
  async savePhoto(scanId: string, blob: Blob): Promise<string> {
    const name = `${scanId}.jpg`
    const existing = await findFile(name, blob.type || 'image/jpeg', this.folderId)
    if (existing) return driveLink(existing)
    const form = new FormData()
    form.append('metadata', new Blob([JSON.stringify({ name, parents: [this.folderId] })], { type: 'application/json' }))
    form.append('file', blob)
    const res = await gfetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', body: form })
    return driveLink((await res.json()).id)
  }
}

const driveLink = (id: string) => `https://drive.google.com/file/d/${id}/view`

export function parseProfile(s: unknown): Profile | null {
  try { return Profile.parse(JSON.parse(String(s))) } catch { return null }
}

async function findFile(name: string, mime: string, parent?: string): Promise<string | undefined> {
  const q = [`name='${name.replace(/'/g, "\\'")}'`, `mimeType='${mime}'`, 'trashed=false', parent ? `'${parent}' in parents` : '']
    .filter(Boolean).join(' and ')
  const j = await (await gfetch(`${DRIVE}?q=${encodeURIComponent(q)}&fields=files(id)&spaces=drive`)).json()
  return j.files?.[0]?.id
}

async function createFolder(name: string): Promise<string> {
  const res = await gfetch(`${DRIVE}?fields=id`, { method: 'POST', body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder' }) })
  return (await res.json()).id
}

/** All leads as a CSV file. Cells that a spreadsheet would run as a formula are neutralised; phone numbers are kept. */
export function toCsv(leads: Lead[], profile: Profile | null): string {
  const cell = (v: string | number | null) => {
    const s = String(v ?? '')
    const safe = /^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d\s()/.+-]+$/.test(s) ? "'" + s : s
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
  }
  return '\ufeff' + [HEADERS, ...leads.map((l) => toRow(l, HEADERS, profile))].map((r) => r.map(cell).join(',')).join('\r\n')
}

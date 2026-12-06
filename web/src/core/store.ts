import { gfetch } from './google'
import { breakdown, emptyLead, isDuplicate, merge, waLink, type Lead } from './lead'
import { Profile } from './profile'

/**
 * The user's own Google Sheet ("Leads" + "Settings" tabs) and Drive photo folder.
 * Columns are found by header name, so users can reorder or add columns.
 * ponytail: no cross-device lock; two phones editing the same existing row at once can overwrite. Appends are safe.
 */

const SHEET_NAME = 'LeadLens Leads'
const FOLDER_NAME = 'LeadLens Photos'
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets'
const DRIVE = 'https://www.googleapis.com/drive/v3/files'

type Col = [keyof Lead | 'whatsapp' | 'breakdown', string]
export const COLUMNS: Col[] = [
  ['id', 'Lead ID'], ['createdAt', 'Scanned at'], ['by', 'Scanned by'], ['name', 'Name'], ['job_title', 'Job title'],
  ['company', 'Company'], ['phone', 'Phone'], ['email', 'Email'], ['website', 'Website'], ['linkedin', 'LinkedIn'],
  ['city_country', 'City / Country'], ['industry', 'Industry'], ['company_size', 'Company size'], ['works_on', 'What they work on'],
  ['lead_type', 'Lead type'], ['fit', 'Fit %'], ['temp', 'Temperature'], ['why', 'Why this score'], ['pitch', 'Pitch / next step'],
  ['notes', 'Notes'], ['follow_up', 'Follow-up'], ['whatsapp', 'WhatsApp'], ['source', 'Source'], ['photo', 'Photo'],
  ['breakdown', 'Score breakdown'], ['reasoning', 'Score reasoning'], ['confidence', 'Read confidence'], ['scores', 'Score data'],
]
const HEADERS = COLUMNS.map((c) => c[1])

const pad = (n: number) => String(n).padStart(2, '0')
export function fmtDate(ms: number) {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Lead to sheet values, in the sheet's own column order. */
export function toRow(l: Lead, header: string[], profile: Profile | null): (string | number)[] {
  return header.map((h) => {
    const key = COLUMNS.find((c) => c[1] === h)?.[0]
    if (!key) return ''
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

interface Sheet { id: string; leadsTab: number; header: string[] }
export interface Row { row: number; lead: Lead } // row is 1-based

/** What the app needs from storage. The Google store is the real one; the demo store keeps data in memory. */
export interface LeadStore {
  profile: Profile | null
  readonly url: string
  open(): Promise<void>
  saveProfile(p: Profile): Promise<void>
  list(): Promise<Lead[]>
  saveScan(scanId: string, leads: Lead[]): Promise<{ leads: Lead[]; repeated: boolean }>
  saveLead(l: Lead): Promise<Lead>
  deleteLead(id: string): Promise<void>
  savePhoto(scanId: string, blob: Blob): Promise<string>
}

export class Store implements LeadStore {
  private sheet: Sheet | null = null
  private folderId = ''
  profile: Profile | null = null

  get url() { return this.sheet ? `https://docs.google.com/spreadsheets/d/${this.sheet.id}` : '' }

  /** Find the user's LeadLens sheet and folder, creating them on first run. */
  async open(): Promise<void> {
    const id = (await findFile(SHEET_NAME, 'application/vnd.google-apps.spreadsheet')) ?? (await this.createSheet())
    const meta = await (await gfetch(`${SHEETS}/${id}?fields=sheets.properties`)).json()
    const leads = meta.sheets.find((s: any) => s.properties.title === 'Leads')
    const head = await (await gfetch(`${SHEETS}/${id}/values/Leads!1:1`)).json()
    let header: string[] = head.values?.[0] ?? []
    const missing = HEADERS.filter((h) => !header.includes(h))
    if (missing.length) { // new app version added columns: append them at the end
      header = [...header, ...missing]
      await this.put(id, 'Leads!A1', [header])
    }
    this.sheet = { id, leadsTab: leads.properties.sheetId, header }
    this.folderId = (await findFile(FOLDER_NAME, 'application/vnd.google-apps.folder')) ?? (await createFolder(FOLDER_NAME))
    const s = await (await gfetch(`${SHEETS}/${id}/values/Settings!A2`)).json()
    const parsed = Profile.safeParse(safeJSON(s.values?.[0]?.[0]))
    this.profile = parsed.success ? parsed.data : null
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

  async rows(): Promise<Row[]> {
    const j = await (await gfetch(`${SHEETS}/${this.s.id}/values/Leads?valueRenderOption=UNFORMATTED_VALUE`)).json()
    const vals: unknown[][] = j.values ?? []
    return vals.slice(1).map((r, i) => ({ row: i + 2, lead: fromRow(r, this.s.header) })).filter((x) => x.lead.id)
  }

  async list(): Promise<Lead[]> {
    return (await this.rows()).map((x) => x.lead).sort((a, b) => b.createdAt - a.createdAt)
  }

  private async append(leads: Lead[]) {
    if (!leads.length) return
    const values = leads.map((l) => toRow(l, this.s.header, this.profile))
    await gfetch(`${SHEETS}/${this.s.id}/values/Leads!A1:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { method: 'POST', body: JSON.stringify({ values }) })
  }

  private async write(row: number, l: Lead) {
    await this.put(this.s.id, `Leads!A${row}`, [toRow(l, this.s.header, this.profile)])
  }

  private async deleteRow(row: number) {
    await gfetch(`${SHEETS}/${this.s.id}:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({ requests: [{ deleteDimension: { range: { sheetId: this.s.leadsTab, dimension: 'ROWS', startIndex: row - 1, endIndex: row } } }] }),
    })
  }

  /**
   * Save the leads from one scan. Safe to call again with the same scan id (returns what is saved).
   * Duplicates (same email or phone) are merged into the existing row.
   */
  async saveScan(scanId: string, leads: Lead[]): Promise<{ leads: Lead[]; repeated: boolean }> {
    let rows = await this.rows()
    const mine = (x: Row) => x.lead.id === scanId || x.lead.id.startsWith(scanId + '-')
    const done = rows.filter((x) => mine(x) && x.lead.temp !== 'Needs review')
    if (done.length) return { leads: done.map((x) => x.lead), repeated: true }
    const review = rows.find((x) => mine(x) && x.lead.temp === 'Needs review')
    if (review) {
      if (leads.every((l) => l.temp === 'Needs review')) return { leads: [review.lead], repeated: true }
      await this.deleteRow(review.row)
      rows = await this.rows()
    }
    const out: Lead[] = []
    const fresh: Lead[] = []
    for (const l of leads) {
      const dup = l.temp === 'Needs review' ? undefined : rows.find((x) => isDuplicate(l, x.lead))
      if (dup) {
        const m = merge(dup.lead, l, fmtDate(Date.now()))
        await this.write(dup.row, m)
        dup.lead = m
        out.push(m)
      } else {
        fresh.push(l)
        out.push(l)
      }
    }
    await this.append(fresh)
    return { leads: out, repeated: false }
  }

  /** Update an existing lead, or add it if it is new (typed in by hand). */
  async saveLead(l: Lead): Promise<Lead> {
    const found = (await this.rows()).find((x) => x.lead.id === l.id)
    if (found) await this.write(found.row, l)
    else await this.append([l])
    return l
  }

  async deleteLead(id: string) {
    const found = (await this.rows()).find((x) => x.lead.id === id)
    if (found) await this.deleteRow(found.row)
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

function safeJSON(s: unknown) { try { return JSON.parse(String(s)) } catch { return null } }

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

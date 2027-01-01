import script from './connector.gs?raw'
import { eventsOf, tabTitle } from './events'
import { TryLater } from './later'
import type { Lead } from './lead'
import type { Profile } from './profile'
import { HEADERS, RowStore, fromRow, parseProfile, toRow, type Row, type Sender } from './store'

/** A Google Sheet reached through a small script the user adds to it. No Google client ID or sign-in. */

export const connectorScript = (key: string) => script.replace('__KEY__', key)

export const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('')

/** Check a pasted link. A teammate's link already carries the key; a fresh deployment uses the key made on this device. */
export function parseLink(text: string, ownKey: string): { link: string } | { error: string } {
  let u: URL
  try { u = new URL(text.trim()) } catch { return { error: 'Paste the full link, starting with https://' } }
  if (/(^|\.)docs\.google\.com$/.test(u.hostname)) return { error: "That is the sheet's own address, and Google does not let apps write to it. Follow the steps above and paste the Web app link, which ends in /exec." }
  if (/^postgres|^mysql|^mongodb/.test(u.protocol)) return { error: 'Browsers cannot connect to a database directly. Use a Google Sheet, or save on this device.' }
  // Only Google's own script host, so leads and the key cannot be sent anywhere else by mistake.
  if (u.protocol !== 'https:' || u.hostname !== 'script.google.com' || !/^\/(a\/)?macros\/.+\/exec$/.test(u.pathname)) return { error: 'This is not a Web app link. It starts with https://script.google.com/ and ends in /exec.' }
  return { link: `${u.origin}${u.pathname}#${u.hash.slice(1) || ownKey}` }
}

/** An invite is the app's own address with the sheet link after #join=, which browsers never send to the host. */
export const inviteUrl = (app: string, link: string) => `${app}#join=${encodeURIComponent(link)}`
export function readInvite(hash: string): string {
  if (!hash.startsWith('#join=')) return ''
  try {
    const r = parseLink(decodeURIComponent(hash.slice(6)), '')
    return 'link' in r && !r.link.endsWith('#') ? r.link : ''
  } catch { return '' }
}

export class LinkStore extends RowStore {
  url = ''
  private header: string[] = []
  /** False when the script is from before events had their own tabs. */
  eventTabs = false
  private mail: boolean | undefined // undefined: the script is from before automatic emails
  private endpoint: string
  private key: string
  constructor(link: string) {
    super()
    const [endpoint, key = ''] = link.split('#')
    this.endpoint = endpoint
    this.key = key
  }

  private async call<T>(op: string, body: object = {}): Promise<T> {
    let r: { ok: boolean; data: T; error?: string }
    try {
      // A plain text body keeps this a simple request, because Apps Script cannot answer a CORS preflight.
      const res = await fetch(this.endpoint, { method: 'POST', body: JSON.stringify({ ...body, op, key: this.key }), signal: AbortSignal.timeout(60_000) })
      r = await res.json()
    } catch {
      throw new TryLater(navigator.onLine === false
        ? 'You are offline. Try again when you have a connection.'
        : 'Your sheet did not answer. Check that the script is deployed as a Web app and that “Who has access” is plain “Anyone”, not “Anyone with a Google account”.')
    }
    if (r.ok) return r.data
    if (r.error === 'WRONG_KEY') throw new Error('The key does not match. Copy the script again, paste it over the old one, and deploy a new version.')
    if (r.error === 'LEAD_NOT_FOUND') throw new Error('This lead is no longer in the sheet. Refresh your leads.')
    throw new Error(`Your sheet reported a problem: ${r.error}`)
  }

  async open() {
    const r = await this.call<{ url: string; header: string[]; profile: string; mail?: boolean; views?: boolean }>('open', { header: HEADERS })
    this.url = /^https:\/\/docs\.google\.com\//.test(r.url) ? r.url : ''
    this.header = r.header
    this.profile = parseProfile(r.profile)
    this.eventTabs = !!r.views
    this.mail = typeof r.mail === 'boolean' ? r.mail : undefined
  }
  sender(): Sender { return this.mail === undefined ? 'script-old' : this.mail ? 'script' : 'script-auth' }
  /** The script for this sheet, with its own key, to paste over an older one. */
  get script() { return connectorScript(this.key) }
  async saveProfile(p: Profile) {
    await this.call('profile', { value: JSON.stringify(p) })
    this.profile = p
  }
  async readProfile() { return parseProfile((await this.call<{ profile: string }>('open', { header: HEADERS })).profile) }
  protected async rows(): Promise<Row[]> {
    const vals = await this.call<unknown[][]>('rows')
    return vals.map((r, i) => ({ row: i + 2, lead: fromRow(r, this.header) })).filter((x) => x.lead.id)
  }
  private row(l: Lead) { return toRow(l, this.header, this.profile) }
  /** The events whose tabs the script should make if they are missing. An older script ignores this. */
  private views(leads: Lead[]) { return [...new Set(leads.flatMap((l) => eventsOf(l.event)))].map((name) => ({ name, title: tabTitle(name) })) }
  protected async append(leads: Lead[]) { await this.call('append', { values: leads.map((l) => this.row(l)), views: this.views(leads) }) }
  // By lead ID, not row number: a teammate may have added or deleted rows since we read them.
  protected async write({ lead }: Row, l: Lead) { await this.call('write', { id: lead.id, values: this.row(l), views: this.views([l]) }) }
  protected async remove({ lead }: Row) { await this.call('remove', { id: lead.id }) }
  async savePhoto(scanId: string, blob: Blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let bin = ''
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return this.call<string>('photo', { name: `${scanId}.jpg`, mime: blob.type || 'image/jpeg', b64: btoa(bin) })
  }
}

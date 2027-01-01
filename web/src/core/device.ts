import { emptyLead, type Lead } from './lead'
import { Profile } from './profile'
import { RowStore, type Row } from './store'

/** Leads, photos and the company profile in this browser (IndexedDB). Needs no account or setup. */

const ok = <T>(r: IDBRequest<T>) => new Promise<T>((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error) })

let db: Promise<IDBDatabase> | null = null
function open(): Promise<IDBDatabase> {
  const r = indexedDB.open('leadlens', 1)
  r.onupgradeneeded = () => {
    r.result.createObjectStore('leads', { keyPath: 'id' })
    r.result.createObjectStore('photos')
    r.result.createObjectStore('kv')
  }
  return ok(r)
}

/** Run one transaction; resolves only when the data is really written. */
export async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  db ??= open().catch((e) => { db = null; throw e })
  const t = (await db).transaction(store, mode)
  const req = fn(t.objectStore(store))
  await new Promise<void>((yes, no) => {
    t.oncomplete = () => yes()
    t.onabort = () => no(new Error(t.error?.name === 'QuotaExceededError' ? 'This device is out of space. Export your leads, then free some space.' : 'Could not save on this device.'))
  })
  return req?.result
}

const PREFIX = 'device:'

export class DeviceStore extends RowStore {
  readonly url = ''

  async open() {
    void navigator.storage?.persist?.() // ask the browser not to clear the data when space runs low
    this.profile = await this.readProfile()
  }
  async readProfile() {
    const p = Profile.safeParse(await tx('kv', 'readonly', (s) => s.get('profile')))
    return p.success ? p.data : null
  }
  async saveProfile(p: Profile) {
    await tx('kv', 'readwrite', (s) => s.put(p, 'profile'))
    this.profile = p
  }
  protected async rows(): Promise<Row[]> {
    return ((await tx<Lead[]>('leads', 'readonly', (s) => s.getAll())) ?? []).map((l, row) => ({ row, lead: { ...emptyLead(), ...l } })) // older leads miss newer fields
  }
  protected async append(leads: Lead[]) { await tx('leads', 'readwrite', (s) => { for (const l of leads) s.put(l) }) }
  protected async write(_: Row, l: Lead) { await this.append([l]) }
  protected async remove({ lead }: Row) {
    await tx('leads', 'readwrite', (s) => { s.delete(lead.id) })
    if (lead.photo.startsWith(PREFIX)) await tx('photos', 'readwrite', (s) => { s.delete(lead.photo.slice(PREFIX.length)) })
  }
  async savePhoto(scanId: string, blob: Blob) {
    await tx('photos', 'readwrite', (s) => { s.put(blob, scanId) })
    return PREFIX + scanId
  }
}

export const onDevice = (photo: string) => photo.startsWith(PREFIX)
export const devicePhoto = (photo: string) => tx<Blob | undefined>('photos', 'readonly', (s) => s.get(photo.slice(PREFIX.length)))

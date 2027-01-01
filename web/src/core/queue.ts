import { tx } from './device'
import type { Lead, Source } from './lead'

/** A photo waiting to be read and saved. It stays in this browser until its lead is stored. */
export interface Queued {
  id: string
  blob: Blob
  source: Source
  by: string
  at: number
  event?: string
  qr?: string // missing = not looked for yet
  leads?: Lead[] // already read: only saving is left, so the AI is not paid twice
}

// Lives beside the profile in 'kv', so older databases need no upgrade.
const P = 'scan:'
export const put = (q: Queued) => tx('kv', 'readwrite', (s) => { s.put(q, P + q.id) })
export const get = (id: string) => tx<Queued | undefined>('kv', 'readonly', (s) => s.get(P + id))
export const remove = (id: string) => tx('kv', 'readwrite', (s) => { s.delete(P + id) })
export const all = async () => ((await tx<Queued[]>('kv', 'readonly', (s) => s.getAll(IDBKeyRange.bound(P, P + '￿')))) ?? []).sort((a, b) => a.at - b.at)

import { z } from 'zod'
import { DeviceStore, devicePhoto, onDevice } from './device'
import { LinkStore } from './link'
import { GoogleStore, type LeadStore } from './store'

/** Where this browser keeps its leads. The sheet link holds a key, so it stays on the device. */
export const StorageChoice = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('device') }),
  z.object({ kind: z.literal('link'), link: z.string() }),
  z.object({ kind: z.literal('google'), clientId: z.string() }),
])
export type StorageChoice = z.infer<typeof StorageChoice>

const KEY = 'leadlens.storage'
export function loadChoice(): StorageChoice | null {
  try { return StorageChoice.parse(JSON.parse(localStorage.getItem(KEY) ?? 'null')) } catch { return null }
}
export function rememberChoice(c: StorageChoice) {
  try { localStorage.setItem(KEY, JSON.stringify(c)) } catch { /* private mode */ }
}

export function forgetChoice() {
  try { localStorage.removeItem(KEY) } catch { /* private mode */ }
}

export function makeStore(c: StorageChoice): LeadStore {
  return c.kind === 'device' ? new DeviceStore() : c.kind === 'link' ? new LinkStore(c.link) : new GoogleStore()
}

/** Copy leads and their photos from this device into a sheet. The originals stay on the device. */
export async function copyLeads(from: LeadStore, to: LeadStore): Promise<{ added: number; photosLeft: number }> {
  const have = new Set((await to.list()).map((l) => l.id))
  const leads = (await from.list()).filter((l) => !have.has(l.id)).reverse()
  let photosLeft = 0
  const ready = []
  for (const l of leads) {
    let photo = l.photo
    if (onDevice(photo)) {
      try {
        const blob = await devicePhoto(photo)
        photo = blob ? await to.savePhoto(photo.slice('device:'.length), blob) : ''
      } catch { photo = ''; photosLeft++ }
    }
    ready.push({ ...l, photo })
  }
  return { added: await to.addMissing(ready), photosLeft }
}

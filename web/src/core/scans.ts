import type { Dispatch, SetStateAction } from 'react'
import type { Job, JobStatus } from '../app/ctx'
import { preparePhoto, readQr, readText, toBase64 } from '../lib/image'
import { AiError, aiErrorText, type AiSettings } from './ai'
import { queueFor } from './automail'
import { demoScan } from './demo'
import { SignInNeeded, signedIn } from './google'
import { isTemporary } from './later'
import { emptyLead, newId, type Lead } from './lead'
import { readAndScore } from './pipeline'
import type { Profile } from './profile'
import { qrContact } from './qr'
import * as queue from './queue'
import { canQueue, type LeadStore } from './store'

export interface Env {
  store: LeadStore; google: boolean; demo: boolean; by: string; profile: Profile; ai: AiSettings; event: string
  setAi(a: AiSettings): void; refresh(): Promise<void>; openLead(id: string): void
}

const AT_ONCE = 3 // sending a whole day's photos together would hit the provider's rate limit

/** Only one tab may send a scan, or the same person could be saved twice. */
const withLock = (id: string, fn: (mine: boolean) => Promise<void>): Promise<void> =>
  navigator.locks ? navigator.locks.request('leadlens-scan-' + id, { ifAvailable: true }, (l) => fn(!!l)) : fn(true)

/**
 * Every photo is stored on the device first, then read and saved. It is deleted from the device only once its lead is stored.
 * 'waiting' scans are sent again by themselves; 'failed' ones need the user, and are tried again when the app opens.
 */
export function createScans(env: { current: Env }, setJobs: Dispatch<SetStateAction<Job[]>>) {
  const status = new Map<string, JobStatus>()
  const recs = new Map<string, queue.Queued>()
  const loose = new Set<string>() // could not be stored on the device
  const line: { id: string; byHand: boolean }[] = []
  let running = 0
  let paused = false
  let intake: Promise<void> = Promise.resolve()

  function update(id: string, patch: Partial<Job>) {
    if (patch.status) status.set(id, patch.status)
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...patch } : j)))
  }
  function add(job: Job) {
    status.set(job.id, job.status)
    setJobs((js) => [job, ...js.filter((j) => j.id !== job.id)])
  }
  function drop(id: string) {
    status.delete(id); recs.delete(id); loose.delete(id)
    setJobs((js) => js.filter((j) => j.id !== id))
  }

  async function keep(rec: queue.Queued) {
    recs.set(rec.id, rec)
    if (env.current.demo || loose.has(rec.id)) return
    try { await queue.put(rec) } catch { loose.add(rec.id); update(rec.id, { loose: true }) }
  }

  function enqueue(id: string, byHand = false) {
    update(id, { status: 'queued', error: undefined })
    line.push({ id, byHand })
    pump()
  }
  function pump() {
    while (!paused && running < AT_ONCE && line.length) {
      const { id, byHand } = line.shift()!
      running++
      void withLock(id, (mine) => send(id, byHand, mine))
        .catch((e) => update(id, { status: 'failed', error: e instanceof Error ? e.message : 'Could not save this scan.' }))
        .finally(() => { running--; pump() })
    }
  }

  async function take(id: string, file: File, by: string, at: number, event: string) {
    try {
      const rec: queue.Queued = { id, blob: await preparePhoto(file), source: 'photo', by, at, event }
      await keep(rec)
      if (!env.current.demo) await keep({ ...rec, qr: await readQr(file) }) // the full-size photo reads small codes best
      enqueue(id)
    } catch (e) {
      update(id, { status: 'failed', broken: true, error: e instanceof Error ? e.message : 'This photo could not be opened.' })
    }
  }

  async function read(rec: queue.Queued): Promise<Lead[]> {
    const { ai } = env.current
    const profile = { ...env.current.profile, event: rec.event ?? '' }
    const input = { id: rec.id, by: rec.by, at: rec.at, source: rec.source, photo: '', qr: rec.qr ?? (await readQr(rec.blob)) }
    const scoring = () => update(rec.id, { status: 'scoring' })
    const fromText = async () => readAndScore(profile, ai, { ...input, ocr: (await readText(rec.blob)) || '(no text found)' }, undefined, scoring)
    if (!ai.vision) return fromText()
    try {
      return await readAndScore(profile, ai, { ...input, image: { b64: await toBase64(rec.blob), mime: 'image/jpeg' } }, undefined, scoring)
    } catch (e) {
      if (!(e instanceof AiError) || e.code !== 'NO_VISION') throw e
      const leads = await fromText()
      // Text worked where the photo did not, so go straight to text next time.
      if (leads.some((l) => l.temp !== 'Needs review') && env.current.ai === ai) env.current.setAi({ ...ai, vision: false })
      return leads
    }
  }

  async function send(id: string, byHand: boolean, mine: boolean) {
    const { store, google, demo } = env.current
    if (!mine) return update(id, { status: 'waiting', error: 'Being sent in another tab.' })
    const rec = demo || loose.has(id) ? recs.get(id) : await queue.get(id)
    if (!rec) { drop(id); return env.current.refresh() } // another tab finished it
    try {
      update(id, { status: 'saving' })
      if (google && !signedIn()) throw new SignInNeeded()
      let photo = ''
      let photoError: unknown
      try { photo = await store.savePhoto(id, rec.blob) } catch (e) {
        if (isTemporary(e)) throw e
        photoError = e
      }
      let leads = rec.leads
      if (byHand) leads = [emptyLead({ ...qrContact(rec.qr), id, by: rec.by, createdAt: rec.at, source: rec.source, temp: 'Needs review', why: 'Not read by the AI. Type the details from the photo.' })]
      else if (!leads) {
        update(id, { status: 'reading' })
        if (demo) leads = await demoScan({ id, by: rec.by, source: rec.source, photo }, () => update(id, { status: 'scoring' }))
        else await keep({ ...rec, leads: (leads = await read(rec)) })
      }
      // Without its photo an unread lead is empty, so keep the scan instead.
      if (photoError && leads.some((l) => l.temp === 'Needs review')) throw photoError
      update(id, { status: 'filing' })
      // The follow-up email is written now and goes out by itself later, unless the user stops it. Repeat scans of someone keep their first one.
      const me = rec.by === 'You' ? '' : rec.by
      const mail = !demo && canQueue(store.sender())
      const saved = await store.saveScan(id, leads.map((x) => ({ ...x, photo, event: rec.event ?? '' })).map((l) => ({ ...l, auto_mail: mail ? queueFor(l, env.current.profile, me) : '' })))
      if (!demo && !loose.has(id)) await queue.remove(id)
      recs.delete(id); loose.delete(id)
      update(id, { status: 'done', leads: saved.leads, loose: false })
      await env.current.refresh()
      if (byHand) env.current.openLead(saved.leads[0].id)
    } catch (e) {
      const why = e instanceof AiError ? aiErrorText(e) : e instanceof Error ? e.message : 'Could not save this scan.'
      if (!isTemporary(e)) return update(id, { status: 'failed', error: why })
      update(id, { status: 'waiting', error: e instanceof SignInNeeded ? 'Continue with Google to send it.' : navigator.onLine === false ? 'Sends when you are back online.' : `${why} Trying again soon.` })
    }
  }

  return {
    scan(file: File) {
      const id = newId(), at = Date.now(), { by, event } = env.current
      add({ id, source: 'photo', status: 'saving', thumb: URL.createObjectURL(file), startedAt: at })
      intake = intake.then(() => take(id, file, by, at, event))
    },
    retry: (id: string) => enqueue(id),
    typeIn: (id: string) => enqueue(id, true),
    async dismiss(id: string) {
      if (recs.has(id) && !loose.has(id) && !env.current.demo) await queue.remove(id)
      drop(id)
    },
    /** Send what is waiting. With `failed`, also what needed the user, because something they changed may have fixed it. */
    resume(failed = false) {
      if (paused || navigator.onLine === false || (env.current.google && !signedIn())) return
      for (const [id, s] of status) if (recs.has(id) && (s === 'waiting' || (failed && s === 'failed'))) enqueue(id)
    },
    /** Bring back scans left from last time. */
    async start() {
      paused = false
      if (env.current.demo) return
      for (const rec of await queue.all().catch(() => [])) {
        if (status.has(rec.id)) continue
        recs.set(rec.id, rec)
        add({ id: rec.id, source: rec.source, status: 'queued', thumb: URL.createObjectURL(rec.blob), startedAt: rec.at, resumed: true })
        line.push({ id: rec.id, byHand: false })
      }
      pump()
    },
    pause() { paused = true },
  }
}

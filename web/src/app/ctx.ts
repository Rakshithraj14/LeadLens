import { createContext, useContext } from 'react'
import type { AiSettings } from '../core/ai'
import type { LeadEvent, Pick as EventPick } from '../core/events'
import type { Lead, Source } from '../core/lead'
import { readInvite } from '../core/link'
import type { Channel } from '../core/mail'
import type { Profile, Template } from '../core/profile'
import type { StorageChoice } from '../core/storage'
import type { LeadStore, Sender } from '../core/store'

/** queued: next in line. waiting: on the device until the connection or sign-in is back. */
export type JobStatus = 'queued' | 'waiting' | 'saving' | 'reading' | 'scoring' | 'filing' | 'done' | 'failed'
export interface Job { id: string; thumb: string; source: Source; status: JobStatus; startedAt: number; leads?: Lead[]; error?: string
  resumed?: boolean // left from an earlier visit
  loose?: boolean // the browser could not store it, so closing the page loses it
  broken?: boolean // not a usable photo
}
/** Being worked on now, as opposed to finished or waiting. */
export const isActive = (j: Job) => j.status !== 'done' && j.status !== 'failed' && j.status !== 'waiting'
export interface User { name: string; email: string; picture: string }
export type Tab = 'scan' | 'leads' | 'settings'
export type Section = 'company' | 'scoring' | 'mail' | 'events' | 'ai' | 'storage' | 'account'

export interface App {
  demo: boolean
  user: User
  store: LeadStore
  profile: Profile
  /** Save everything but the events, which have their own way in. */
  saveProfile(p: Profile): Promise<void>
  /** Change the events as they are saved now, so a teammate's new event is kept. */
  saveEvents(fn: (events: LeadEvent[]) => LeadEvent[]): Promise<void>
  /** The event new scans belong to. */
  event: LeadEvent | undefined
  /** Scan asks for the event first: 'open' when none is known, 'change' when the user wants another. */
  asking: '' | 'open' | 'change'
  changeEvent(): void
  stopAsking(): void
  /** Use this event on this device, or none today with ''. */
  pickEvent(name: string): void
  ai: AiSettings
  setAi(a: AiSettings): void
  leads: Lead[]
  loading: boolean
  refresh(): Promise<void>
  jobs: Job[]
  scan(file: File): void
  retry(jobId: string): void
  /** Save the photo without reading it, and open it for typing. */
  typeIn(jobId: string): void
  dismiss(jobId: string): void
  open: string | null
  setOpen(id: string | null): void
  saveLead(l: Lead): Promise<void>
  deleteLead(id: string): Promise<void>
  rescore(l: Lead): Promise<Lead>
  personalise(l: Lead, draft: Template, channel: Channel): Promise<Template>
  /** The name to sign emails with, or '' when the user has not given one. */
  me: string
  tab: Tab
  setTab(t: Tab): void
  /** The open part of Settings. null: the menu on a phone, the first part on a wide screen. */
  section: Section | null
  openSettings(s: Section | null): void
  leaveDemo(): void
  rename(name: string): void
  choice: StorageChoice
  /** Switch where leads are saved. Resolves with a sentence to show the user. */
  connect(c: StorageChoice): Promise<string>
  /** Close the sheet on this device and go to the welcome screen. Refuses while a scan is not saved yet. */
  signOut(): Promise<void>
  /** What sends automatic emails here, and whether it is ready. */
  sender: Sender
  /** Google sign-in only: ask Google for permission to send email. Needs a click. */
  allowSending(): Promise<boolean>
  /** Stop a queued email. Resolves false when it had already gone. */
  cancelMail(id: string): Promise<boolean>
  /** Send a failed automatic email again. */
  retryMail(id: string): Promise<void>
}

export const AppCtx = createContext<App | null>(null)
export function useApp() {
  const a = useContext(AppCtx)
  if (!a) throw new Error('useApp outside provider')
  return a
}

const AI_KEY = 'leadlens.ai'
export function loadAi(): unknown {
  try { return JSON.parse(localStorage.getItem(AI_KEY) ?? 'null') } catch { return null }
}
export function storeAi(a: AiSettings) {
  try { localStorage.setItem(AI_KEY, JSON.stringify(a)) } catch { /* private mode: kept for this session only */ }
}

const NAME = 'leadlens.name'
export const savedName = () => { try { return localStorage.getItem(NAME) ?? '' } catch { return '' } }
export const saveName = (n: string) => { try { localStorage.setItem(NAME, n.trim()) } catch { /* ignore */ } }

const PICK = 'leadlens.event'
export function loadPick(): EventPick | null {
  try { const p = JSON.parse(localStorage.getItem(PICK) ?? 'null'); return typeof p?.name === 'string' && typeof p.day === 'string' ? p : null } catch { return null }
}
export function savePick(p: EventPick | null) {
  try { if (p) localStorage.setItem(PICK, JSON.stringify(p)); else localStorage.removeItem(PICK) } catch { /* kept for this session only */ }
}

/** Dark is the default, to match the logo. index.html applies the saved theme before first paint. */
export type Theme = 'system' | 'light' | 'dark'
export function applyTheme(t: Theme) {
  if (t === 'system') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = t
  // The phone's status bar takes the page colour too: --bg in index.css.
  const light = t === 'light' || (t === 'system' && matchMedia('(prefers-color-scheme: light)').matches)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#f3f6fc' : '#05080f')
  try { localStorage.setItem('leadlens.theme', t) } catch { /* ignore */ }
}
export function savedTheme(): Theme {
  try { return (localStorage.getItem('leadlens.theme') as Theme) || 'dark' } catch { return 'dark' }
}

/** The sheet someone invited this user to. It only fills in the form: the user decides whether to connect. */
export const invite = { link: readInvite(location.hash) }
if (location.hash.startsWith('#join=')) history.replaceState(null, '', location.pathname + location.search) // keep the key out of the address bar

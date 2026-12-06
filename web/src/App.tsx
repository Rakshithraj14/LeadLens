import { CameraIcon, GearSixIcon, ListBulletsIcon, TableIcon } from '@phosphor-icons/react'
import { MotionConfig, motion } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AppCtx, applyTheme, loadAi, savedTheme, storeAi, type App as AppT, type Job, type Tab, type User } from './app/ctx'
import { AiError, AiSettings, aiErrorText } from './core/ai'
import { DemoStore, demoScan } from './core/demo'
import * as google from './core/google'
import { emptyLead, newId, type Lead, type Source } from './core/lead'
import { readAndScore, rescore as rescoreLead } from './core/pipeline'
import type { Profile } from './core/profile'
import { Store, type LeadStore } from './core/store'
import { preparePhoto } from './lib/image'
import { Intro } from './ui/Intro'
import { Logo } from './ui/Logo'
import { LeadSheet } from './views/LeadSheet'
import { LeadsView } from './views/Leads'
import { Onboarding } from './views/Onboarding'
import { ScanView } from './views/Scan'
import { SettingsView } from './views/Settings'
import { Welcome } from './views/Welcome'

type Phase = 'boot' | 'welcome' | 'onboarding' | 'ready'
const REMEMBER = 'leadlens.google'
const remembered = () => { try { return localStorage.getItem(REMEMBER) === '1' } catch { return false } }
const remember = (on: boolean) => { try { if (on) localStorage.setItem(REMEMBER, '1'); else localStorage.removeItem(REMEMBER) } catch { /* ignore */ } }
const demoUser: User = { name: 'You', email: '', picture: '' }

export default function App() {
  const [phase, setPhase] = useState<Phase>('boot')
  const [store, setStore] = useState<LeadStore | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [user, setUser] = useState<User>(demoUser)
  const [demo, setDemo] = useState(false)
  const [ai, setAiState] = useState<AiSettings>(() => {
    const r = AiSettings.safeParse(loadAi())
    return r.success ? r.data : AiSettings.parse({})
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { applyTheme(savedTheme()) }, [])

  const setAi = useCallback((a: AiSettings) => { setAiState(a); storeAi(a) }, [])

  const enter = useCallback(async (s: LeadStore, isDemo: boolean) => {
    await s.open()
    setStore(s); setDemo(isDemo); setProfile(s.profile)
    setPhase(s.profile ? 'ready' : 'onboarding')
  }, [])

  const startDemo = useCallback(() => { setUser(demoUser); void enter(new DemoStore(), true) }, [enter])

  const startGoogle = useCallback(async (interactive: boolean) => {
    setBusy(true); setError('')
    try {
      await google.signIn(interactive)
      remember(true)
      const me = await google.me()
      setUser({ name: me.name, email: me.email, picture: me.picture })
      await enter(new Store(), false)
    } catch (e) {
      setError(interactive ? (e instanceof Error ? e.message : 'Google sign-in failed. Try again.') : '')
      setPhase('welcome')
    } finally { setBusy(false) }
  }, [enter])

  useEffect(() => {
    if (new URLSearchParams(location.search).has('demo')) startDemo()
    else if (google.googleConfigured() && remembered()) void startGoogle(false)
    else setPhase('welcome')
  }, [startDemo, startGoogle])

  const signOut = useCallback(() => {
    if (!demo) { google.signOut(); remember(false) }
    setStore(null); setProfile(null); setPhase('welcome')
    if (demo) history.replaceState(null, '', location.pathname)
  }, [demo])

  return (
    <MotionConfig reducedMotion="user">
      <Intro />
      {phase === 'boot' && <div className="grid min-h-dvh place-items-center"><Logo className="animate-pulse" /></div>}
      {phase === 'welcome' && <Welcome onGoogle={() => startGoogle(true)} onDemo={startDemo} busy={busy} error={error} googleReady={google.googleConfigured()} />}
      {phase === 'onboarding' && store && (
        <Onboarding initial={profile} ai={ai} setAi={setAi} userName={user.email || user.name}
          onDone={async (p) => { await store.saveProfile(p); setProfile(p); setPhase('ready') }} />
      )}
      {phase === 'ready' && store && profile && (
        <Ready store={store} profile={profile} setProfile={setProfile} ai={ai} setAi={setAi} user={user} demo={demo} signOut={signOut} />
      )}
    </MotionConfig>
  )
}

function Ready({ store, profile, setProfile, ai, setAi, user, demo, signOut }: {
  store: LeadStore; profile: Profile; setProfile: (p: Profile) => void; ai: AiSettings; setAi: (a: AiSettings) => void
  user: User; demo: boolean; signOut: () => void
}) {
  const [leads, setLeads] = useState<Lead[]>([])
  const [loading, setLoading] = useState(true)
  const [jobs, setJobs] = useState<Job[]>([])
  const [open, setOpen] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('scan')
  const files = useRef(new Map<string, { file: File; source: Source }>())
  const live = useRef({ profile, ai })
  useEffect(() => { live.current = { profile, ai } }, [profile, ai])

  const refresh = useCallback(async () => {
    try { setLeads(await store.list()) } finally { setLoading(false) }
  }, [store])
  useEffect(() => { void refresh() }, [refresh])

  const update = (id: string, patch: Partial<Job>) => setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...patch } : j)))

  const run = useCallback(async (id: string) => {
    const f = files.current.get(id)
    if (!f) return
    update(id, { status: 'saving', error: undefined })
    try {
      const photo = await preparePhoto(f.file)
      let photoUrl = ''
      try { photoUrl = await store.savePhoto(id, photo.blob) } catch (e) {
        if (!navigator.onLine) throw new Error('You are offline. Tap retry when you have a connection.')
        console.warn('Photo not saved', e)
      }
      update(id, { status: 'reading' })
      const { profile: p, ai: a } = live.current
      const input = { id, by: user.name, source: f.source, image: { b64: photo.b64, mime: photo.mime }, photo: photoUrl }
      let found: Lead[]
      if (demo) found = await demoScan(input, () => update(id, { status: 'scoring' }))
      else {
        try { found = await readAndScore(p, a, input, undefined, () => update(id, { status: 'scoring' })) }
        catch (e) {
          // Setup problems (key, model without vision) still keep the scan, so nothing is lost.
          if (e instanceof AiError && e.code === 'NO_VISION') setAi({ ...a, vision: false })
          found = [emptyLead({ id, by: user.name, source: f.source, photo: photoUrl, temp: 'Needs review', why: aiErrorText(e) })]
        }
      }
      update(id, { status: 'filing' })
      const saved = await store.saveScan(id, found)
      update(id, { status: 'done', leads: saved.leads })
      void refresh()
    } catch (e) {
      update(id, { status: 'failed', error: e instanceof Error ? e.message : 'Could not save this scan.' })
    }
  }, [store, demo, user.name, setAi, refresh])

  const app: AppT = useMemo(() => ({
    demo, user, store, profile, ai, setAi, leads, loading, refresh, jobs, open, setOpen, tab, setTab, signOut,
    saveProfile: async (p) => { await store.saveProfile(p); setProfile(p) },
    scan: (file, source) => {
      const id = newId()
      files.current.set(id, { file, source })
      setJobs((js) => [{ id, source, status: 'saving', thumb: URL.createObjectURL(file), startedAt: Date.now() }, ...js])
      void run(id)
    },
    retry: (id) => void run(id),
    dismiss: (id) => { files.current.delete(id); setJobs((js) => js.filter((j) => j.id !== id)) },
    saveLead: async (l) => {
      await store.saveLead(l)
      setLeads((ls) => ls.map((x) => (x.id === l.id ? l : x)))
      setJobs((js) => js.map((j) => ({ ...j, leads: j.leads?.map((x) => (x.id === l.id ? l : x)) })))
    },
    deleteLead: async (id) => {
      await store.deleteLead(id)
      setLeads((ls) => ls.filter((x) => x.id !== id))
      setJobs((js) => js.map((j) => ({ ...j, leads: j.leads?.filter((x) => x.id !== id) })))
    },
    rescore: (l) => (demo ? Promise.reject(new Error('Re-scoring is not available in the demo. Sign in and add your AI key to use it.')) : rescoreLead(profile, ai, l)),
  }), [demo, user, store, profile, ai, setAi, leads, loading, refresh, jobs, open, tab, signOut, setProfile, run])

  const active = jobs.filter((j) => j.status !== 'done' && j.status !== 'failed').length
  const nav: { id: Tab; label: string; icon: ReactNode; badge?: number }[] = [
    { id: 'scan', label: 'Scan', icon: <CameraIcon size={24} />, badge: active },
    { id: 'leads', label: 'Leads', icon: <ListBulletsIcon size={24} /> },
    { id: 'settings', label: 'Settings', icon: <GearSixIcon size={24} /> },
  ]

  return (
    <AppCtx.Provider value={app}>
      <div className="min-h-dvh lg:pl-64">
        <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-line bg-surface p-5 lg:flex">
          <Logo />
          <nav className="mt-10 grid gap-1" aria-label="Main">
            {nav.map((n) => (
              <button key={n.id} onClick={() => setTab(n.id)} aria-current={tab === n.id ? 'page' : undefined}
                className={`relative flex min-h-12 items-center gap-3 rounded-xl px-3 font-bold transition ${tab === n.id ? 'text-ink' : 'text-ink-3 hover:text-ink'}`}>
                {tab === n.id && <motion.span layoutId="rail" className="absolute inset-0 rounded-xl bg-sunken" />}
                <span className="relative flex items-center gap-3">{n.icon}{n.label}</span>
                {!!n.badge && <span className="tabular relative ml-auto rounded-full bg-accent px-2 text-sm text-accent-ink">{n.badge}</span>}
              </button>
            ))}
          </nav>
          <div className="mt-auto grid gap-3 text-sm">
            {store.url && <a href={store.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 font-bold text-ink-2 hover:text-ink"><TableIcon size={20} /> Open my sheet</a>}
            <p className="truncate text-ink-3">{demo ? 'Demo, sample data' : user.email}</p>
          </div>
        </aside>

        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-bg/85 px-4 py-3 backdrop-blur lg:hidden">
          <Logo />
          {store.url
            ? <a href={store.url} target="_blank" rel="noreferrer" aria-label="Open my leads sheet" className="grid size-11 place-items-center rounded-xl text-ink-2 hover:bg-sunken"><TableIcon size={24} /></a>
            : user.picture && <img src={user.picture} alt="" className="size-9 rounded-full" />}
        </header>

        {demo && (
          <div className="flex items-center justify-between gap-4 bg-brand px-4 py-1 text-sm text-brand-ink lg:px-10">
            <span>Demo: scans return made-up results and nothing is saved.</span>
            <button className="min-h-11 shrink-0 font-bold text-accent underline underline-offset-4" onClick={signOut}>Leave demo</button>
          </div>
        )}

        <main className="px-4 pb-32 pt-6 lg:px-10 lg:pb-12 lg:pt-10">
          {tab === 'scan' && <ScanView />}
          {tab === 'leads' && <LeadsView />}
          {tab === 'settings' && <SettingsView />}
        </main>

        <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-md">
            {nav.map((n) => (
              <button key={n.id} onClick={() => setTab(n.id)} aria-current={tab === n.id ? 'page' : undefined}
                className={`relative flex min-h-16 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-bold ${tab === n.id ? 'text-ink' : 'text-ink-3'}`}>
                {tab === n.id && <motion.span layoutId="tabbar" className="absolute top-0 h-1 w-10 rounded-b-full bg-accent" />}
                <span className="relative">{n.icon}{!!n.badge && <span className="tabular absolute -right-3 -top-1 min-w-5 rounded-full bg-accent px-1 text-[11px] text-accent-ink">{n.badge}</span>}</span>
                {n.label}
              </button>
            ))}
          </div>
        </nav>
        <LeadSheet />
      </div>
    </AppCtx.Provider>
  )
}

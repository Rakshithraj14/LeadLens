import { ApertureIcon, DeviceMobileIcon, GearSixIcon, GoogleLogoIcon, ListBulletsIcon, TableIcon, type Icon } from '@phosphor-icons/react'
import { MotionConfig, motion } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppCtx, invite, loadAi, loadPick, saveName, savePick, savedName, storeAi, type App as AppT, type Job, type Section, type Tab, type User } from './app/ctx'
import { AiSettings } from './core/ai'
import { cancel, rawMail, retry, revise, sendDue } from './core/automail'
import { DemoStore } from './core/demo'
import { DeviceStore } from './core/device'
import { currentEvent, dayOf, shouldAsk, type Pick } from './core/events'
import * as google from './core/google'
import type { Lead } from './core/lead'
import { personalise, rescore as rescoreLead } from './core/pipeline'
import type { Profile } from './core/profile'
import * as queue from './core/queue'
import { createScans, type Env } from './core/scans'
import { copyLeads, forgetChoice, loadChoice, makeStore, rememberChoice, type StorageChoice } from './core/storage'
import type { LeadStore, Sender } from './core/store'
import { Intro } from './ui/Intro'
import { Logo, Mark } from './ui/Logo'
import { Button, Notice } from './ui/kit'
import { EventAsk } from './views/Events'
import { LeadSheet } from './views/LeadSheet'
import { LeadsView } from './views/Leads'
import { Onboarding } from './views/Onboarding'
import { ScanView } from './views/Scan'
import { SettingsView } from './views/Settings'
import { Welcome } from './views/Welcome'

type Phase = 'boot' | 'welcome' | 'stuck' | 'onboarding' | 'ready'
const nobody = (): User => ({ name: savedName() || 'You', email: '', picture: '' })
const signature = (u: User) => (u.name === 'You' ? '' : u.name)

export default function App() {
  const [phase, setPhase] = useState<Phase>('boot')
  const [store, setStore] = useState<LeadStore | null>(null)
  const [choice, setChoice] = useState<StorageChoice>({ kind: 'device' })
  const [profile, setProfile] = useState<Profile | null>(null)
  const [user, setUser] = useState<User>(nobody)
  const [demo, setDemo] = useState(false)
  const [ai, setAiState] = useState<AiSettings>(() => {
    const r = AiSettings.safeParse(loadAi())
    return r.success ? r.data : AiSettings.parse({})
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [expired, setExpired] = useState(false)

  const setAi = useCallback((a: AiSettings) => { setAiState(a); storeAi(a) }, [])
  const rename = useCallback((name: string) => { saveName(name); setUser((u) => ({ ...u, name: name.trim() || 'You' })) }, [])

  /** Open a storage choice without switching to it yet, so a failure leaves everything as it was. */
  const openStore = useCallback(async (c: StorageChoice) => {
    let who = nobody()
    if (c.kind === 'google') {
      google.setClientId(c.clientId)
      if (!google.signedIn()) await google.signIn()
      who = await google.me()
    }
    const next = makeStore(c)
    await next.open()
    return { next, who }
  }, [])

  const enter = useCallback((c: StorageChoice, next: LeadStore, who: User) => {
    rememberChoice(c)
    if (c.kind === 'link' && c.link === invite.link) invite.link = '' // accepted
    setChoice(c); setStore(next); setUser(who); setDemo(false); setProfile(next.profile)
  }, [])

  /** Start from the welcome screen, or reopen what this browser used last time. */
  const start = useCallback(async (c: StorageChoice) => {
    setBusy(true); setError('')
    try {
      const { next, who } = await openStore(c)
      enter(c, next, who)
      setPhase(next.profile ? 'ready' : 'onboarding')
      return true
    } catch (e) {
      setExpired(e instanceof google.SignInNeeded)
      setError(e instanceof Error ? e.message : 'Could not open your leads. Try again.')
      return false
    } finally { setBusy(false) }
  }, [openStore, enter])

  /** Switch storage from Settings. Leads on this device are copied into the sheet. */
  const connect = useCallback(async (c: StorageChoice): Promise<string> => {
    if (demo) throw new Error('The demo saves nothing. Leave the demo to choose where leads are saved.')
    if (c.kind === 'google') google.forget() // let the user pick the account
    const { next, who } = await openStore(c)
    if (!next.profile && profile) await next.saveProfile(profile)
    let note = c.kind === 'device' ? 'New leads are saved on this device.' : 'Connected. New leads go to your sheet.'
    if (store instanceof DeviceStore && c.kind !== 'device') {
      const { added, photosLeft } = await copyLeads(store, next)
      if (added) note += ` ${added} ${added === 1 ? 'lead' : 'leads'} copied from this device.`
      if (photosLeft) note += ` ${photosLeft} ${photosLeft === 1 ? 'photo' : 'photos'} could not be copied and stayed on this device.`
    }
    if (choice.kind === 'google' && c.kind !== 'google') google.signOut()
    enter(c, next, who)
    return note
  }, [demo, openStore, enter, store, profile, choice])

  const signOut = useCallback(async () => {
    // Waiting scans would otherwise be saved to whichever sheet is opened next.
    const left = (await queue.all().catch(() => [])).length
    if (left) throw new Error(`${left === 1 ? 'A scan is' : `${left} scans are`} not saved yet. Wait for ${left === 1 ? 'it' : 'them'} to finish, or discard ${left === 1 ? 'it' : 'them'} in Scan, then sign out.`)
    if (choice.kind === 'google' || loadChoice()?.kind === 'google') google.signOut()
    forgetChoice(); savePick(null)
    setStore(null); setProfile(null); setUser(nobody()); setChoice({ kind: 'device' }); setError(''); setExpired(false); setPhase('welcome')
    scrollTo(0, 0)
  }, [choice])

  const startDemo = useCallback(() => {
    const s = new DemoStore()
    setStore(s); setDemo(true); setUser({ name: 'You', email: '', picture: '' }); setChoice({ kind: 'device' }); setProfile(s.profile); setPhase('ready')
  }, [])

  const boot = useCallback(() => {
    const saved = loadChoice()
    if (!saved) setPhase('welcome')
    else void start(saved).then((ok) => { if (!ok) setPhase('stuck') })
  }, [start])

  useEffect(() => {
    if (new URLSearchParams(location.search).has('demo')) startDemo()
    else boot()
  }, [startDemo, boot])

  const leaveDemo = useCallback(() => {
    history.replaceState(null, '', location.pathname)
    setStore(null); setProfile(null); setDemo(false); setPhase('boot')
    boot()
  }, [boot])

  return (
    <MotionConfig reducedMotion="user">
      <Intro />
      {phase === 'boot' && <div className="grid min-h-dvh place-items-center" role="status" aria-label="Opening your leads"><Mark size={64} className="animate-pulse" /></div>}
      {phase === 'welcome' && (
        <Welcome onStart={() => start({ kind: 'device' })} onConnect={start} onDemo={startDemo} busy={busy} error={error} clearError={() => setError('')} />
      )}
      {phase === 'stuck' && <Stuck error={error} expired={expired} busy={busy} retry={() => start(loadChoice() ?? { kind: 'device' })} useDevice={() => start({ kind: 'device' })}
        signOut={() => signOut().catch((e: Error) => { setExpired(false); setError(e.message) })} />}
      {phase === 'onboarding' && store && (
        <Onboarding initial={profile} ai={ai} setAi={setAi} userName={user.email} onLeave={signOut}
          onDone={async (p) => { await store.saveProfile(p); setProfile(p); setPhase('ready') }} />
      )}
      {phase === 'ready' && store && profile && (
        <Ready store={store} profile={profile} setProfile={setProfile} ai={ai} setAi={setAi} user={user} rename={rename} demo={demo} leaveDemo={leaveDemo} choice={choice} connect={connect} signOut={signOut} />
      )}
    </MotionConfig>
  )
}

/** The saved sheet did not open. Never fall back silently: new leads would land somewhere unexpected. */
function Stuck({ error, expired, busy, retry, useDevice, signOut }: { error: string; expired: boolean; busy: boolean; retry: () => void; useDevice: () => void; signOut: () => void }) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center gap-6 px-6">
      <Logo />
      <h1 className="font-display text-3xl font-extrabold tracking-[-0.02em]">{expired ? 'Welcome back' : 'Your sheet did not open'}</h1>
      {expired ? <p className="text-ink-2">Google access lasts about an hour. Continue to open your sheet again. Your leads are safe in it.</p> : <Notice tone="error">{error}</Notice>}
      <div className="flex flex-wrap gap-3">
        <Button onClick={retry} busy={busy} icon={expired ? <GoogleLogoIcon size={20} weight="bold" /> : undefined}>{expired ? 'Continue with Google' : 'Try again'}</Button>
        <Button variant="ghost" onClick={useDevice} disabled={busy}>Save on this device</Button>
        <Button variant="quiet" onClick={signOut} disabled={busy}>Sign out</Button>
      </div>
    </main>
  )
}

function Ready({ store, profile, setProfile, ai, setAi, user, rename, demo, leaveDemo, choice, connect, signOut }: {
  store: LeadStore; profile: Profile; setProfile: (p: Profile) => void; ai: AiSettings; setAi: (a: AiSettings) => void
  user: User; rename: (n: string) => void; demo: boolean; leaveDemo: () => void; choice: StorageChoice; connect: (c: StorageChoice) => Promise<string>; signOut: () => Promise<void>
}) {
  const [leads, setLeads] = useState<Lead[]>([])
  const [loading, setLoading] = useState(true)
  const [jobs, setJobs] = useState<Job[]>([])
  const [open, setOpen] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>(invite.link ? 'settings' : 'scan')
  const [visited, setVisited] = useState(false) // Settings has been opened
  if (tab === 'settings' && !visited) setVisited(true)
  const [section, setSection] = useState<Section | null>(invite.link ? 'storage' : null)

  const [listError, setListError] = useState('')
  const refresh = useCallback(async () => {
    try { setLeads(await store.list()); setListError('') }
    catch (e) { setListError(e instanceof Error ? e.message : 'Could not load your leads.') }
    finally { setLoading(false) }
  }, [store])
  useEffect(() => { void refresh() }, [refresh])

  // Ask to renew Google access as soon as it runs out, not when a scan fails.
  const [expired, setExpired] = useState(false)
  const [renewError, setRenewError] = useState('')
  useEffect(() => {
    if (choice.kind !== 'google') return
    const t = setInterval(() => setExpired(!google.signedIn()), 5000)
    return () => { clearInterval(t); setExpired(false) }
  }, [choice])

  // The event decides itself by date. The day can change while the app stays open on a phone.
  const [today, setToday] = useState(() => dayOf())
  useEffect(() => {
    const look = () => setToday(dayOf())
    const t = setInterval(look, 60_000)
    document.addEventListener('visibilitychange', look)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', look) }
  }, [])
  const [pick, setPick] = useState<Pick | null>(() => (demo ? null : loadPick()))
  const [changing, setChanging] = useState(false)
  const event = currentEvent(profile.events, today, pick)
  const asking = changing ? 'change' : shouldAsk(profile.events, today, pick) ? 'open' : ''

  const env = useRef<Env>(null!)
  env.current ??= { store, google: choice.kind === 'google', demo, by: user.name, profile, ai, event: event?.name ?? '', setAi, refresh, openLead: setOpen }
  useEffect(() => { env.current = { store, google: choice.kind === 'google', demo, by: user.name, profile, ai, event: event?.name ?? '', setAi, refresh, openLead: setOpen } })
  const [scans] = useState(() => createScans(env, setJobs))
  useEffect(() => {
    void scans.start()
    const again = () => scans.resume()
    const t = setInterval(again, 30_000)
    window.addEventListener('online', again)
    return () => { scans.pause(); clearInterval(t); window.removeEventListener('online', again) }
  }, [scans])

  // A new key or model may fix scans the AI refused. Settings saves as you type, so wait until the user leaves it.
  const triedWith = useRef(ai)
  useEffect(() => {
    if (tab === 'settings' || triedWith.current === ai) return
    triedWith.current = ai
    scans.resume(true)
  }, [tab, ai, scans])

  const atRisk = jobs.some((j) => j.loose && j.status !== 'done')
  useEffect(() => {
    if (!atRisk) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [atRisk])

  // Google sign-in has no script of its own, so this browser sends the automatic emails that are due, while LeadLens is open.
  const [, recheck] = useState(0) // the store answers from what it knows; this re-asks after the user allows sending
  const sender: Sender = store.sender()
  useEffect(() => {
    if (demo || sender !== 'gmail' || !profile.mail.auto.on) return
    const go = async () => {
      const r = await sendDue(store, profile, (m) => google.gmailSend(rawMail(m, google.account())))
      if (r.sent || r.failed) await refresh()
    }
    const run = () => {
      if (!google.signedIn() || navigator.onLine === false) return // waits for the user to continue with Google
      // One tab sends, so two open tabs cannot send the same email.
      const once = navigator.locks ? navigator.locks.request('leadlens-mail', { ifAvailable: true }, (l) => (l ? go() : undefined)) : go()
      void Promise.resolve(once).catch(() => {}) // tried again next minute
    }
    run()
    const t = setInterval(run, 60_000)
    return () => clearInterval(t)
  }, [demo, sender, profile, store, refresh])

  const renew = () => google.signIn().then(() => { setExpired(false); setRenewError(''); scans.resume(); return refresh() }, (e) => setRenewError(e instanceof Error ? e.message : 'Could not sign in. Try again.'))

  const app: AppT = useMemo(() => ({
    demo, user, store, profile, ai, setAi, leads, loading, refresh, jobs, open, setOpen, tab, setTab, section, openSettings: (s) => { setSection(s); setTab('settings'); scrollTo(0, 0) }, leaveDemo, rename, choice,
    connect: async (c) => {
      scans.pause() // nothing may be saved to the old place while its leads are copied
      try { return await connect(c) } finally { setTimeout(() => scans.start().then(() => scans.resume())) }
    },
    signOut: async () => {
      if (atRisk) throw new Error('A scan is not saved yet. Wait for it to finish, or discard it in Scan, then sign out.')
      await signOut()
    },
    saveProfile: async (p) => {
      const now = (await store.readProfile()) ?? profile
      const next = { ...p, events: now.events, event: now.event }
      await store.saveProfile(next); setProfile(next)
    },
    saveEvents: async (fn) => {
      const now = (await store.readProfile()) ?? profile
      const next = { ...now, events: fn(now.events), event: '' }
      await store.saveProfile(next); setProfile(next)
    },
    event, asking, changeEvent: () => { setChanging(true); scrollTo(0, 0) }, stopAsking: () => setChanging(false),
    pickEvent: (name) => {
      const p = { name, day: dayOf() }
      setPick(p); setChanging(false); scrollTo(0, 0)
      if (!demo) savePick(p)
    },
    scan: scans.scan, retry: scans.retry, typeIn: scans.typeIn, dismiss: (id) => void scans.dismiss(id),
    sender,
    allowSending: async () => { const ok = await google.allowSending(); recheck((n) => n + 1); return ok },
    cancelMail: async (id) => { const stopped = await cancel(store, id); await refresh(); return stopped },
    retryMail: async (id) => { await retry(store, id); await refresh() },
    saveLead: async (input) => {
      let l = await store.saveLead(input) // keeps the automatic email as saved
      if (revise(l, profile)) l = (await store.update(l.id, (s) => revise(s, profile))) ?? l
      setLeads((ls) => ls.map((x) => (x.id === l.id ? l : x)))
      setJobs((js) => js.map((j) => ({ ...j, leads: j.leads?.map((x) => (x.id === l.id ? l : x)) })))
    },
    deleteLead: async (id) => {
      await store.deleteLead(id)
      setLeads((ls) => ls.filter((x) => x.id !== id))
      setJobs((js) => js.map((j) => ({ ...j, leads: j.leads?.filter((x) => x.id !== id) })))
    },
    rescore: (l) => (demo ? Promise.reject(new Error('Re-scoring is not available in the demo. Leave the demo and add your AI key to use it.')) : rescoreLead(profile, ai, l)),
    me: signature(user),
    personalise: (l, draft, channel) => (demo ? Promise.reject(new Error('The AI is not available in the demo. Leave the demo and add your AI key to use it.')) : personalise(profile, ai, l, draft, signature(user), channel)),
  }), [demo, user, store, profile, ai, setAi, leads, loading, refresh, jobs, open, tab, section, leaveDemo, rename, choice, connect, signOut, atRisk, setProfile, scans, sender, event, asking])

  const active = jobs.filter((j) => j.status !== 'done' && j.status !== 'failed').length
  const nav: { id: Tab; label: string; Icon: Icon }[] = [
    { id: 'leads', label: 'Leads', Icon: ListBulletsIcon },
    { id: 'scan', label: 'Scan', Icon: ApertureIcon },
    { id: 'settings', label: 'Settings', Icon: GearSixIcon },
  ]
  const go = (t: Tab) => { if (t === 'settings' && tab === t) setSection(null); setTab(t); setChanging(false); scrollTo(0, 0) }

  return (
    <AppCtx.Provider value={app}>
      <div id="shell" className="min-h-dvh">
        <header className="sticky top-0 z-30 border-b border-line bg-bg">
          <div className="mx-auto grid h-16 max-w-6xl grid-cols-[1fr_auto] items-center gap-4 px-4 md:grid-cols-[1fr_auto_1fr] md:px-8">
            <Logo />
            <nav aria-label="Main" className="hidden gap-1 md:flex">
              {nav.map(({ id, label, Icon }) => (
                <button key={id} onClick={() => go(id)} aria-current={tab === id ? 'page' : undefined}
                  className={`relative flex min-h-11 items-center gap-2 rounded-xl px-4 font-bold transition-colors ${tab === id ? 'text-ink' : 'text-ink-3 hover:text-ink'}`}>
                  {tab === id && <motion.span layoutId="topnav" className="absolute inset-0 rounded-xl bg-sunken" transition={{ type: 'spring', bounce: 0.15, duration: 0.4 }} />}
                  <Icon size={20} weight={tab === id ? 'fill' : 'regular'} className={`relative ${tab === id ? 'text-accent' : ''}`} />
                  <span className="relative">{label}</span>
                  {id === 'scan' && !!active && <span className="tabular relative rounded-full bg-accent px-1.5 text-xs text-accent-ink">{active}</span>}
                </button>
              ))}
            </nav>
            <div className="-mr-3 justify-self-end text-sm font-bold text-ink-2">
              {store.url
                ? <a href={store.url} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-2 rounded-xl px-3 hover:bg-sunken hover:text-ink"><TableIcon size={20} /> Open sheet</a>
                : demo
                  ? <button onClick={leaveDemo} className="min-h-11 rounded-xl px-3 hover:bg-sunken hover:text-ink">Leave demo</button>
                  : <button onClick={() => app.openSettings('storage')} className="flex min-h-11 items-center gap-2 rounded-xl px-3 hover:bg-sunken hover:text-ink"><DeviceMobileIcon size={20} /> On this device</button>}
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 pb-32 pt-6 md:px-8 md:pb-16 md:pt-10">
          {/* As wide as the page below it. */}
          <div className={tab === 'leads' ? 'mx-auto max-w-3xl' : ''}>
          {demo && <p className="mb-5 text-sm text-ink-3">Demo: scans return made-up results and nothing is saved.</p>}
          {expired && <div className="mb-5"><Notice action={<button className="shrink-0 font-bold text-ink underline underline-offset-4" onClick={() => void renew()}>Continue with Google</button>}>{renewError || 'Your Google access ran out.'}</Notice></div>}
          {listError && !expired && <div className="mb-5"><Notice tone="error" action={<button className="font-bold underline underline-offset-4" onClick={() => void refresh()}>Try again</button>}>{listError}</Notice></div>}
          </div>
          {tab === 'scan' && (asking ? <EventAsk key={asking} /> : <ScanView />)}
          {tab === 'leads' && <LeadsView />}
          {/* Stays open behind the other tabs, so changes that are not saved yet are still there on return. */}
          {(tab === 'settings' || visited) && <div hidden={tab !== 'settings'}><SettingsView /></div>}
        </main>

        <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
          <div className="mx-auto grid h-16 max-w-md grid-cols-3">
            {nav.map(({ id, label, Icon }) => (
              <button key={id} onClick={() => go(id)} aria-current={tab === id ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-end gap-0.5 pb-2 text-xs font-bold ${tab === id ? 'text-ink' : 'text-ink-3'}`}>
                {id === 'scan' ? (
                  <span className={`absolute -top-5 grid size-14 place-items-center rounded-full ring-[6px] ring-bg transition-colors ${tab === id ? 'bg-accent text-accent-ink' : 'bg-sunken text-ink'}`}>
                    <Icon size={30} weight="fill" />
                    {!!active && <span className="tabular absolute -right-1 -top-1 min-w-5 rounded-full bg-ink px-1 text-[11px] text-bg">{active}</span>}
                  </span>
                ) : <Icon size={24} weight={tab === id ? 'fill' : 'regular'} className={tab === id ? 'text-accent' : ''} />}
                {label}
              </button>
            ))}
          </div>
        </nav>
      </div>
      <LeadSheet />
    </AppCtx.Provider>
  )
}

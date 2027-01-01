import { ArrowLeftIcon, BuildingsIcon, CalendarDotsIcon, CaretRightIcon, ChatTextIcon, DesktopIcon, DownloadSimpleIcon, GaugeIcon, KeyIcon, MoonIcon, SignOutIcon, SunIcon, TableIcon, UserCircleIcon, type Icon } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { applyTheme, isActive, savedTheme, useApp, type Section, type Theme } from '../app/ctx'
import { aiReady, presetOf } from '../core/ai'
import { mailError } from '../core/mail'
import { isDescribed } from '../core/profile'
import { GoogleStore, toCsv } from '../core/store'
import { Button, Notice, Panel, PanelBody, Row, Segmented } from '../ui/kit'
import { useClose } from '../ui/useClose'
import { AiForm, CompanyForm, CriteriaEditor, NO_COMPANY, buildProfile, companyDraft } from './forms'
import { MyCard } from './Card'
import { EventList } from './Events'
import { Messages } from './Messages'
import { StorageForm } from './StorageForm'

interface Item { id: Section; label: string; Icon: Icon; title: string; body: string }
/** The menu, in groups: what you tell LeadLens, what it connects to, and you. */
const GROUPS: Item[][] = [
  [
    { id: 'company', label: 'Company', Icon: BuildingsIcon, title: 'Your company', body: 'Who you are, what you sell and who you want to meet.' },
    { id: 'scoring', label: 'Scoring', Icon: GaugeIcon, title: 'What makes a good lead', body: 'Each lead gets a score out of 100 from these criteria.' },
    { id: 'mail', label: 'Messages', Icon: ChatTextIcon, title: 'Follow-up messages', body: 'What your leads receive, and when.' },
    { id: 'events', label: 'Events', Icon: CalendarDotsIcon, title: 'Events', body: 'New scans are saved under the event that is on.' },
  ],
  [
    { id: 'ai', label: 'AI provider', Icon: KeyIcon, title: 'Your AI provider', body: 'It reads your cards and scores the leads. Changes are saved as you type, on this device only.' },
    { id: 'storage', label: 'Storage', Icon: TableIcon, title: 'Where leads are saved', body: 'On this device or in your own Google Sheet.' },
  ],
  [{ id: 'account', label: 'Account', Icon: UserCircleIcon, title: 'Account', body: 'Your visiting card and how the app looks.' }],
]
const ITEMS = GROUPS.flat()

/** Each part's current state, shown in the menu. `todo` marks what still needs the user. */
function useStates(): Record<Section, { text: string; todo?: boolean }> {
  const { profile, ai, demo, event, choice, user, me, sender } = useApp()
  const { on, wait } = profile.mail.auto
  return {
    company: isDescribed(profile) ? { text: profile.company || 'Described' } : { text: 'Not described yet', todo: true },
    scoring: { text: `${profile.criteria.length} criteria` },
    mail: !on ? { text: 'You send them yourself' }
      : !demo && sender !== 'gmail' && sender !== 'script' ? { text: 'Cannot send yet', todo: true }
      : { text: `Emails go after ${wait % 60 ? `${wait} min` : wait === 60 ? '1 hour' : `${wait / 60} hours`}` },
    events: { text: event?.name ?? 'None today' },
    ai: demo || aiReady(ai) ? { text: presetOf(ai.preset).label } : { text: ai.apiKey ? 'Choose a model' : 'Not connected yet', todo: true },
    storage: { text: demo ? 'Demo, nothing is saved' : choice.kind === 'device' ? 'This device' : choice.kind === 'link' ? 'Google Sheet, by link' : 'Your Google Sheet' },
    account: { text: choice.kind === 'google' ? user.email : me || 'Add your name' },
  }
}

function Storage({ google }: { google: boolean }) {
  const { choice, connect, demo, leaveDemo, jobs, leads, profile, user, me, store } = useApp()
  const scanning = jobs.some(isActive)

  function exportCsv() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([toCsv(leads, profile)], { type: 'text/csv' }))
    a.download = `leadlens-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  return (
    <div className="grid grid-cols-1 gap-8">
      <Panel><PanelBody>
        {demo
          ? <Notice action={<button className="font-bold underline underline-offset-4" onClick={leaveDemo}>Leave demo</button>}>The demo saves nothing. Leave it to choose where your leads go.</Notice>
          : <StorageForm current={choice} start={google ? 'google' : undefined} onConnect={connect} team={{ company: profile.company, me, email: user.email, sheetUrl: store.url, google: store instanceof GoogleStore ? store : undefined }} locked={scanning ? 'A scan is still being saved. You can switch when it finishes.' : undefined} />}
      </PanelBody></Panel>
      <Panel>
        <Row title="Export your leads" hint={`${leads.length} ${leads.length === 1 ? 'lead' : 'leads'} as a spreadsheet file, without photos.`}>
          <Button variant="ghost" icon={<DownloadSimpleIcon size={20} />} onClick={exportCsv} disabled={!leads.length}>Download CSV</Button>
        </Row>
      </Panel>
    </div>
  )
}

function Account() {
  const { choice, profile, user, signOut, openSettings } = useApp()
  const [theme, setTheme] = useState<Theme>(savedTheme)
  const [sure, setSure] = useState(false)
  const [stay, setStay] = useState('') // why signing out has to wait

  return (
    <Panel>
      {choice.kind === 'google' && <Row title={user.name} hint={`Signed in as ${user.email}`}>{user.picture && <img src={user.picture} alt="" referrerPolicy="no-referrer" className="size-12 rounded-full" />}</Row>}
      <Row title="Theme">
        <div className="sm:w-80"><Segmented label="Theme" value={theme} onChange={(t) => { setTheme(t); applyTheme(t) }} options={[
          { value: 'dark', label: 'Dark', icon: <MoonIcon size={18} /> },
          { value: 'light', label: 'Light', icon: <SunIcon size={18} /> },
          { value: 'system', label: 'System', icon: <DesktopIcon size={18} /> },
        ]} /></div>
      </Row>
      {choice.kind !== 'device' && (sure ? (
        <PanelBody className="justify-items-start gap-3">
          <p className="text-left text-ink-2">Your leads stay in the sheet. {choice.kind === 'link' ? <>You need the sheet link to open it here again, so <button className="font-bold text-ink underline underline-offset-4" onClick={() => openSettings('storage')}>copy it</button> first.</> : profile.mail.auto.on ? 'Automatic emails stop until you sign in again.' : ''} Your AI key stays on this device.</p>
          <div className="flex flex-wrap gap-3">
            <Button autoFocus onClick={() => void signOut().catch((e: Error) => { setSure(false); setStay(e.message) })}>Sign out</Button>
            <Button variant="quiet" onClick={() => setSure(false)}>Cancel</Button>
          </div>
        </PanelBody>
      ) : (
        <Row title="Sign out" hint="Closes the sheet on this device.">
          <Button variant="ghost" icon={<SignOutIcon size={20} />} onClick={() => { setStay(''); setSure(true) }}>Sign out</Button>
        </Row>
      ))}
      {stay && <PanelBody><Notice tone="error">{stay}</Notice></PanelBody>}
    </Panel>
  )
}

export function SettingsView() {
  const { profile, saveProfile, ai, setAi, demo, section, openSettings, tab } = useApp()
  const states = useStates()
  const at = section ?? 'company'
  const [toGoogle, setToGoogle] = useState(false) // sent here to sign in
  const [draft, setDraft] = useState(() => companyDraft(profile))
  const [criteria, setCriteria] = useState(profile.criteria)
  const [types, setTypes] = useState(profile.leadTypes)
  const [mail, setMail] = useState(profile.mail)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  const reset = () => { setDraft(companyDraft(profile)); setCriteria(profile.criteria); setTypes(profile.leadTypes); setMail(profile.mail) }
  const saved = JSON.stringify({ ...profile, events: [], event: '' }) // events are saved on their own, which must not undo what is typed here
  useEffect(reset, [saved]) // saved, or a connected sheet brought its own profile
  const dirty = JSON.stringify([draft, criteria, types, mail]) !== JSON.stringify([companyDraft(profile), profile.criteria, profile.leadTypes, profile.mail])
  const item = ITEMS.find((s) => s.id === at)!
  const show = (s: Section | null) => { openSettings(s); setMsg(null); setToGoogle(false) }

  useClose(tab === 'settings' && !!section && matchMedia('(max-width: 767px)').matches, () => show(null)) // back to the menu on a phone
  useEffect(() => {
    if (!dirty) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [dirty])

  async function save(startSending = false) {
    setMsg(null)
    const r = buildProfile(draft, criteria, types, startSending ? { ...mail, auto: { ...mail.auto, on: true } } : mail)
    if (!r.profile) {
      openSettings(r.error === NO_COMPANY ? 'company' : r.error === mailError(mail) ? 'mail' : 'scoring')
      setMsg({ tone: 'error', text: r.error ?? '' })
      return false
    }
    setBusy(true)
    try { await saveProfile(r.profile); setMsg({ tone: 'ok', text: startSending ? 'Automatic emails are on.' : at === 'mail' ? 'Saved.' : 'Saved. New scans use this. Tap Re-score on older leads to update them.' }); return true }
    catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Could not save. Try again.' }); return false }
    finally { setBusy(false) }
  }

  return (
    <div className="md:grid md:grid-cols-[15rem_minmax(0,1fr)] md:gap-10 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-14">
      <div className={section ? 'max-md:hidden' : ''}>
        <div className="md:sticky md:top-26">
          <h1 className="font-display text-3xl font-extrabold tracking-[-0.02em]">Settings</h1>
          <nav aria-label="Settings" className="mt-5 grid gap-5 md:-ml-3">
            {GROUPS.map((group) => (
              <ul key={group[0].id} className="max-md:divide-y max-md:divide-line max-md:rounded-2xl max-md:border max-md:border-line max-md:bg-surface md:grid md:gap-1 md:[&:not(:first-child)]:border-t md:[&:not(:first-child)]:border-line md:[&:not(:first-child)]:pt-5">
                {group.map(({ id, label, Icon }) => {
                  const { text, todo } = states[id]
                  return (
                    <li key={id}>
                      <button onClick={() => show(id)} aria-current={at === id ? 'true' : undefined}
                        className={`flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left transition-colors md:min-h-14 md:rounded-xl md:px-3 ${at === id ? 'md:bg-sunken' : 'md:hover:bg-surface'}`}>
                        <Icon size={22} weight={at === id && (section || matchMedia('(min-width: 768px)').matches) ? 'fill' : 'regular'} className={`shrink-0 text-ink-2 ${at === id ? 'md:text-accent' : ''}`} />
                        <span className="min-w-0 flex-1">
                          <span className="block font-bold">{label}</span>
                          <span className={`block truncate text-sm ${todo ? 'font-bold text-warm' : 'text-ink-2'}`}>{text}</span>
                        </span>
                        <CaretRightIcon size={16} weight="bold" className="shrink-0 text-ink-3 md:hidden" />
                      </button>
                    </li>
                  )
                })}
              </ul>
            ))}
          </nav>
        </div>
      </div>

      <div className="min-w-0">
        <section aria-labelledby="settings-title" className={section ? '' : 'max-md:hidden'}>
          <button onClick={() => show(null)} className="-ml-2 mb-2 flex min-h-11 items-center gap-2 rounded-xl px-2 font-bold text-ink-2 md:hidden"><ArrowLeftIcon size={18} weight="bold" /> Settings</button>
          <h2 id="settings-title" className="font-display text-2xl font-extrabold tracking-[-0.01em] md:text-3xl">{item.title}</h2>
          <p className="mb-6 mt-1 text-left text-ink-2">{item.body}</p>
          {at === 'company' && !isDescribed(draft) && <div className="mb-6"><Notice>Leads are saved without a score until you fill in what you sell and who you want to meet.</Notice></div>}
          {at === 'company' && <CompanyForm d={draft} set={setDraft} ai={!demo && aiReady(ai) ? ai : undefined} />}
          {at === 'scoring' && <CriteriaEditor criteria={criteria} set={setCriteria} leadTypes={types} setLeadTypes={setTypes} ai={isDescribed(draft) ? ai : undefined} draft={draft} />}
          {at === 'mail' && <Messages m={mail} set={setMail} dirty={dirty} turnOn={() => save(true)} toGoogle={() => { show('storage'); setToGoogle(true) }} />}
          {at === 'events' && <EventList />}
          {at === 'ai' && <AiForm ai={ai} set={setAi} />}
          {at === 'storage' && <Storage google={toGoogle} />}
          {at === 'account' && <div className="grid grid-cols-1 gap-8"><MyCard /><Account /></div>}
        </section>

      {(dirty || msg) && (
        <div className="sticky bottom-24 z-20 mt-8 grid gap-3 rounded-2xl bg-surface p-3 shadow-xl shadow-black/25 md:bottom-6">
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          {dirty && (
            <div className="flex items-center gap-3">
              <span className="flex-1 pl-2 text-sm font-bold text-ink-2">Unsaved changes</span>
              <Button variant="quiet" onClick={() => { reset(); setMsg(null) }} disabled={busy}>Undo</Button>
              <Button onClick={() => void save()} busy={busy}>Save</Button>
            </div>
          )}
        </div>
      )}
      </div>
    </div>
  )
}

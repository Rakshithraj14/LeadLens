import { BuildingsIcon, DesktopIcon, DownloadSimpleIcon, ChatTextIcon, GaugeIcon, KeyIcon, MoonIcon, SignOutIcon, SlidersHorizontalIcon, SunIcon, type Icon } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import { applyTheme, invite, isActive, savedName, savedTheme, useApp, type Theme } from '../app/ctx'
import { aiReady } from '../core/ai'
import { mailError } from '../core/mail'
import { isDescribed } from '../core/profile'
import { GoogleStore, toCsv } from '../core/store'
import { Button, Field, Notice, Segmented } from '../ui/kit'
import { AiForm, CompanyForm, CriteriaEditor, NO_COMPANY, buildProfile, companyDraft } from './forms'
import { EventList } from './Events'
import { Messages } from './Messages'
import { StorageForm } from './StorageForm'

type Section = 'company' | 'scoring' | 'key' | 'mail' | 'general'
const SECTIONS: { id: Section; label: string; Icon: Icon; title: string; body: string }[] = [
  { id: 'company', label: 'Company', Icon: BuildingsIcon, title: 'About your company', body: 'Every lead is scored against this description, so be specific.' },
  { id: 'scoring', label: 'Scoring', Icon: GaugeIcon, title: 'What makes a good lead', body: 'Each lead gets a score out of 100 from these criteria.' },
  { id: 'key', label: 'API key', Icon: KeyIcon, title: 'Your AI provider', body: 'Use a key from any provider. Changes here are saved as you type, on this device only.' },
  { id: 'mail', label: 'Messages', Icon: ChatTextIcon, title: 'Follow-up messages', body: 'Hot, warm and cold leads each get their own message.' },
  { id: 'general', label: 'General', Icon: SlidersHorizontalIcon, title: 'General', body: 'Your account, your events, where leads are saved, and how the app looks.' },
]

const Block = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="grid grid-cols-1 gap-4"><h3 className="font-display text-lg font-extrabold">{title}</h3>{children}</section>
)

function General({ google }: { google: boolean }) {
  const { choice, connect, demo, leaveDemo, jobs, leads, profile, user, rename, me, store, signOut } = useApp()
  const [theme, setTheme] = useState<Theme>(savedTheme)
  const [name, setName] = useState(savedName)
  const [sure, setSure] = useState(false)
  const [stay, setStay] = useState('') // why signing out has to wait
  const scanning = jobs.some(isActive)

  function exportCsv() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([toCsv(leads, profile)], { type: 'text/csv' }))
    a.download = `leadlens-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  return (
    <div className="grid grid-cols-1 gap-12">
      <Block title="You">
        {choice.kind === 'google'
          ? <p className="text-ink-2 wrap-anywhere">Signed in as {user.email}.</p>
          : <Field label="Your name" autoComplete="name" hint="Shown as “Scanned by” on each lead, and used to sign your messages." value={name} onChange={(e) => { setName(e.target.value); rename(e.target.value) }} />}
        {choice.kind !== 'device' && (sure ? (
          <div className="grid justify-items-start gap-3" role="group" aria-label="Sign out?">
            <p className="text-ink-2">Your leads stay in the sheet. {choice.kind === 'link' ? 'You need the sheet link to open it here again, so copy it below first.' : profile.mail.auto.on ? 'Automatic emails stop until you sign in again.' : ''} Your AI key stays on this device.</p>
            <div className="flex flex-wrap gap-3">
              <Button autoFocus onClick={() => void signOut().catch((e: Error) => { setSure(false); setStay(e.message) })}>Sign out</Button>
              <Button variant="quiet" onClick={() => setSure(false)}>Cancel</Button>
            </div>
          </div>
        ) : <div><Button variant="ghost" icon={<SignOutIcon size={20} />} onClick={() => { setStay(''); setSure(true) }}>Sign out</Button></div>)}
        {stay && <Notice tone="error">{stay}</Notice>}
      </Block>
      <Block title="Events"><EventList /></Block>
      <Block title="Where leads are saved">
        {demo
          ? <Notice action={<button className="font-bold underline underline-offset-4" onClick={leaveDemo}>Leave demo</button>}>The demo saves nothing. Leave it to choose where your leads go.</Notice>
          : <StorageForm current={choice} start={google ? 'google' : undefined} onConnect={connect} team={{ company: profile.company, me, email: user.email, sheetUrl: store.url, google: store instanceof GoogleStore ? store : undefined }} locked={scanning ? 'A scan is still being saved. You can switch when it finishes.' : undefined} />}
      </Block>
      <Block title="Export">
        <div className="flex flex-wrap items-center gap-4">
          <Button variant="ghost" icon={<DownloadSimpleIcon size={20} />} onClick={exportCsv} disabled={!leads.length}>Download CSV</Button>
          <span className="text-sm text-ink-3">{leads.length} {leads.length === 1 ? 'lead' : 'leads'}, without photos</span>
        </div>
      </Block>
      <Block title="Theme">
        <Segmented label="Theme" value={theme} onChange={(t) => { setTheme(t); applyTheme(t) }} options={[
          { value: 'dark', label: 'Dark', icon: <MoonIcon size={18} /> },
          { value: 'light', label: 'Light', icon: <SunIcon size={18} /> },
          { value: 'system', label: 'System', icon: <DesktopIcon size={18} /> },
        ]} />
      </Block>
    </div>
  )
}

export function SettingsView() {
  const { profile, saveProfile, ai, setAi, demo } = useApp()
  const [at, setAt] = useState<Section>(invite.link ? 'general' : 'company')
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
  const section = SECTIONS.find((s) => s.id === at)!

  async function save(startSending = false) {
    setMsg(null)
    const r = buildProfile(draft, criteria, types, startSending ? { ...mail, auto: { ...mail.auto, on: true } } : mail)
    if (!r.profile) {
      setAt(r.error === NO_COMPANY ? 'company' : r.error === mailError(mail) ? 'mail' : 'scoring')
      setMsg({ tone: 'error', text: r.error ?? '' })
      return false
    }
    setBusy(true)
    try { await saveProfile(r.profile); setMsg({ tone: 'ok', text: startSending ? 'Automatic emails are on.' : at === 'mail' ? 'Saved.' : 'Saved. New scans use this. Tap Re-score on older leads to update them.' }); return true }
    catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Could not save. Try again.' }); return false }
    finally { setBusy(false) }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-display text-3xl font-extrabold tracking-[-0.02em]">Settings</h1>
      <nav aria-label="Settings sections" className="mt-5 grid grid-cols-5 border-b border-line">
        {SECTIONS.map(({ id, label, Icon }) => (
          <button key={id} onClick={() => { setAt(id); setMsg(null); setToGoogle(false) }} aria-current={at === id ? 'true' : undefined}
            className={`relative flex min-h-14 flex-col items-center justify-center gap-1 text-sm font-bold transition-colors sm:flex-row sm:gap-2 sm:text-base ${at === id ? 'text-ink' : 'text-ink-3 hover:text-ink'}`}>
            <Icon size={20} weight={at === id ? 'fill' : 'regular'} className={at === id ? 'text-accent' : ''} /> {label}
            {at === id && <motion.span layoutId="settings-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent" transition={{ type: 'spring', bounce: 0.15, duration: 0.4 }} />}
          </button>
        ))}
      </nav>

      <h2 className="mt-8 font-display text-2xl font-extrabold tracking-[-0.01em]">{section.title}</h2>
      <p className="mb-7 mt-1 text-ink-2">{section.body}</p>
      {at === 'company' && !isDescribed(draft) && <div className="mb-6"><Notice>Leads are saved without a score until you fill in what you sell and who you want to meet.</Notice></div>}
      {at === 'company' && <CompanyForm d={draft} set={setDraft} ai={!demo && aiReady(ai) ? ai : undefined} />}
      {at === 'scoring' && <CriteriaEditor criteria={criteria} set={setCriteria} leadTypes={types} setLeadTypes={setTypes} ai={isDescribed(draft) ? ai : undefined} draft={draft} />}
      {at === 'key' && <AiForm ai={ai} set={setAi} />}
      {at === 'mail' && <Messages m={mail} set={setMail} dirty={dirty} turnOn={() => save(true)} toGoogle={() => { setToGoogle(true); setAt('general'); setMsg(null); scrollTo(0, 0) }} />}
      {at === 'general' && <General google={toGoogle} />}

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
  )
}

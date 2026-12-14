import { GoogleLogoIcon, BuildingsIcon, DesktopIcon, DownloadSimpleIcon, ChatTextIcon, GaugeIcon, KeyIcon, MoonIcon, SlidersHorizontalIcon, SunIcon, type Icon } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import { applyTheme, invite, isActive, savedName, savedTheme, useApp, type Theme } from '../app/ctx'
import { HOST_CLIENT_ID, enableUrl } from '../core/google'
import { LinkStore } from '../core/link'
import { mailError } from '../core/mail'
import { GoogleStore, toCsv } from '../core/store'
import { Button, Field, Notice, Segmented } from '../ui/kit'
import { AiForm, CompanyForm, CriteriaEditor, MailForm, buildProfile, companyDraft, companyErrors } from './forms'
import { Copy, StorageForm } from './StorageForm'

type Section = 'company' | 'scoring' | 'key' | 'mail' | 'general'
const SECTIONS: { id: Section; label: string; Icon: Icon; title: string; body: string }[] = [
  { id: 'company', label: 'Company', Icon: BuildingsIcon, title: 'About your company', body: 'Every lead is scored against this description, so be specific.' },
  { id: 'scoring', label: 'Scoring', Icon: GaugeIcon, title: 'What makes a good lead', body: 'Each lead gets a score out of 100 from these criteria.' },
  { id: 'key', label: 'API key', Icon: KeyIcon, title: 'Your AI provider', body: 'Use a key from any provider. Changes here are saved as you type, on this device only.' },
  { id: 'mail', label: 'Messages', Icon: ChatTextIcon, title: 'Follow-up messages', body: 'LeadLens picks one of these by score. Send them yourself from a lead, or let emails go out by themselves.' },
  { id: 'general', label: 'General', Icon: SlidersHorizontalIcon, title: 'General', body: 'Where leads are saved, your name, and how the app looks.' },
]

const Block = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="grid grid-cols-1 gap-4"><h3 className="font-display text-lg font-extrabold">{title}</h3>{children}</section>
)

function General() {
  const { choice, connect, demo, leaveDemo, jobs, leads, profile, user, rename, me, store } = useApp()
  const [theme, setTheme] = useState<Theme>(savedTheme)
  const [name, setName] = useState(savedName)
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
      <Block title="Where leads are saved">
        {demo
          ? <Notice action={<button className="font-bold underline underline-offset-4" onClick={leaveDemo}>Leave demo</button>}>The demo saves nothing. Leave it to choose where your leads go.</Notice>
          : <StorageForm current={choice} onConnect={connect} team={{ company: profile.company, me, email: user.email, sheetUrl: store.url, google: store instanceof GoogleStore ? store : undefined }} locked={scanning ? 'A scan is still being saved. You can switch when it finishes.' : undefined} />}
      </Block>
      <Block title="Export">
        <div className="flex flex-wrap items-center gap-4">
          <Button variant="ghost" icon={<DownloadSimpleIcon size={20} />} onClick={exportCsv} disabled={!leads.length}>Download CSV</Button>
          <span className="text-sm text-ink-3">{leads.length} {leads.length === 1 ? 'lead' : 'leads'}, without photos</span>
        </div>
      </Block>
      <Block title="You">
        {choice.kind === 'google'
          ? <p className="text-ink-2">Signed in as {user.email}.</p>
          : <Field label="Your name" autoComplete="name" hint="Shown as “Scanned by” on each lead, and used to sign your messages." value={name} onChange={(e) => { setName(e.target.value); rename(e.target.value) }} />}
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

const quiet = 'font-bold underline underline-offset-4'

/** Whether automatic emails can go out from where the leads are saved, and what to do if not. */
function AutoStatus({ toGeneral }: { toGeneral: () => void }) {
  const { sender, allowSending, demo, user, store, choice, connect } = useApp()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const checkAgain = async () => {
    setBusy(true); setNote('')
    try { await connect(choice) } catch (e) { setNote(e instanceof Error ? e.message : 'Your sheet did not answer. Try again.') } finally { setBusy(false) }
  }
  const again = <button className={quiet} onClick={checkAgain} disabled={busy}>{busy ? 'Checking' : 'Check again'}</button>

  if (demo) return <Notice>The demo never sends email.</Notice>
  if (sender === 'none') return <Notice action={<button className={quiet} onClick={toGeneral}>Connect a sheet</button>}>Automatic emails need your leads in a Google Sheet, so they can go out while your phone is in your pocket. Leads saved only on this device cannot send them.</Notice>
  if (sender === 'script') return <Notice tone="ok">Ready. Your sheet sends them from the Google account that owns it, every 5 minutes, even when LeadLens is closed. Google allows about 100 emails a day from a gmail.com account and 1,500 from Google Workspace.</Notice>
  if (sender === 'gmail') return <Notice tone="ok">Ready. Emails go from {user.email} while LeadLens is open on one of your devices. Any that come due while it is closed go the next time you open it.</Notice>
  if (sender === 'gmail-allow') {
    const ask = async () => {
      setBusy(true); setNote('')
      try { if (!(await allowSending())) setNote('Google did not give permission to send email. Try again, and tick the Gmail box when Google asks.') }
      catch (e) { setNote(e instanceof Error ? e.message : 'Could not ask Google. Try again.') }
      finally { setBusy(false) }
    }
    return (
      <div className="grid justify-items-start gap-3 rounded-xl border border-line bg-surface p-4">
        <p className="text-ink-2">LeadLens needs your permission to send email from {user.email || 'your Google account'}. It can only send, not read your mail.</p>
        {!HOST_CLIENT_ID && choice.kind === 'google' && <p className="text-sm text-ink-3">If Google says the Gmail API is off, <a className={quiet} href={enableUrl('gmail', choice.clientId)} target="_blank" rel="noreferrer">turn it on in your Google project</a> first.</p>}
        <Button onClick={ask} busy={busy} icon={<GoogleLogoIcon size={20} weight="bold" />}>Allow sending email</Button>
        {note && <Notice tone="error">{note}</Notice>}
      </div>
    )
  }
  // The sheet's own script sends, and it needs updating or permission once, on a computer.
  return (
    <div className="grid gap-3 rounded-xl border border-line bg-surface p-4">
      <p className="text-ink-2">{sender === 'script-old' ? 'Your sheet\u2019s script is from before automatic emails. Update it once, on a computer:' : 'Your sheet\u2019s script is not allowed to send email yet. On a computer:'}</p>
      <ol className="prose-text grid list-decimal gap-3 pl-6 text-ink-2 marker:font-bold marker:text-ink">
        {sender === 'script-old' && (
          <li><span className="mb-2 block">Copy the new script. It keeps your sheet's key, so the link stays the same.</span>{store instanceof LinkStore && <Copy text={store.script} label="Copy the new script" />}</li>
        )}
        {sender === 'script-old' && <li>Open the sheet, choose <b className="text-ink">Extensions</b>, then <b className="text-ink">Apps Script</b>. Replace everything with the new script and save.</li>}
        <li>Choose <b className="text-ink">authorize</b> next to <b className="text-ink">Debug</b>, press <b className="text-ink">Run</b>, and allow access, including sending email as you.</li>
        <li>Choose <b className="text-ink">Deploy</b>, <b className="text-ink">Manage deployments</b>, the pencil, then <b className="text-ink">Version: New version</b> and <b className="text-ink">Deploy</b>.</li>
      </ol>
      <p className="text-sm text-ink-3">Emails go from the Google account that owns the sheet. {again}</p>
      {note && <Notice tone="error">{note}</Notice>}
    </div>
  )
}

export function SettingsView() {
  const { profile, saveProfile, ai, setAi } = useApp()
  const [at, setAt] = useState<Section>(invite.link ? 'general' : 'company')
  const [draft, setDraft] = useState(() => companyDraft(profile))
  const [criteria, setCriteria] = useState(profile.criteria)
  const [types, setTypes] = useState(profile.leadTypes)
  const [mail, setMail] = useState(profile.mail)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  const reset = () => { setDraft(companyDraft(profile)); setCriteria(profile.criteria); setTypes(profile.leadTypes); setMail(profile.mail) }
  useEffect(reset, [profile]) // saved, or a connected sheet brought its own profile
  const dirty = JSON.stringify([draft, criteria, types, mail]) !== JSON.stringify([companyDraft(profile), profile.criteria, profile.leadTypes, profile.mail])
  const section = SECTIONS.find((s) => s.id === at)!

  async function save() {
    setMsg(null)
    const r = buildProfile(draft, criteria, types, mail)
    if (!r.profile) {
      setAt(Object.values(companyErrors(draft)).some(Boolean) ? 'company' : r.error === mailError(mail) ? 'mail' : 'scoring')
      setMsg({ tone: 'error', text: r.error ?? '' })
      return
    }
    setBusy(true)
    try { await saveProfile(r.profile); setMsg({ tone: 'ok', text: at === 'mail' ? 'Saved.' : 'Saved. New scans use this. Tap Re-score on older leads to update them.' }) }
    catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Could not save. Try again.' }) }
    finally { setBusy(false) }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-display text-3xl font-extrabold tracking-[-0.02em]">Settings</h1>
      <nav aria-label="Settings sections" className="mt-5 grid grid-cols-5 border-b border-line">
        {SECTIONS.map(({ id, label, Icon }) => (
          <button key={id} onClick={() => { setAt(id); setMsg(null) }} aria-current={at === id ? 'true' : undefined}
            className={`relative flex min-h-14 flex-col items-center justify-center gap-1 text-sm font-bold transition-colors sm:flex-row sm:gap-2 sm:text-base ${at === id ? 'text-ink' : 'text-ink-3 hover:text-ink'}`}>
            <Icon size={20} weight={at === id ? 'fill' : 'regular'} className={at === id ? 'text-accent' : ''} /> {label}
            {at === id && <motion.span layoutId="settings-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent" transition={{ type: 'spring', bounce: 0.15, duration: 0.4 }} />}
          </button>
        ))}
      </nav>

      <h2 className="mt-8 font-display text-2xl font-extrabold tracking-[-0.01em]">{section.title}</h2>
      <p className="mb-7 mt-1 text-ink-2">{section.body}</p>
      {at === 'company' && <CompanyForm d={draft} set={setDraft} showErrors />}
      {at === 'scoring' && <CriteriaEditor criteria={criteria} set={setCriteria} leadTypes={types} setLeadTypes={setTypes} ai={ai} draft={draft} />}
      {at === 'key' && <AiForm ai={ai} set={setAi} />}
      {at === 'mail' && <MailForm m={mail} set={setMail} status={<AutoStatus toGeneral={() => { setAt('general'); setMsg(null) }} />} />}
      {at === 'general' && <General />}

      {(dirty || msg) && (
        <div className="sticky bottom-24 z-20 mt-8 grid gap-3 rounded-2xl bg-surface p-3 shadow-xl shadow-black/25 md:bottom-6">
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          {dirty && (
            <div className="flex items-center gap-3">
              <span className="flex-1 pl-2 text-sm font-bold text-ink-2">Unsaved changes</span>
              <Button variant="quiet" onClick={() => { reset(); setMsg(null) }} disabled={busy}>Undo</Button>
              <Button onClick={save} busy={busy}>Save</Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

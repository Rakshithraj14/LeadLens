import { DesktopIcon, MoonIcon, SignOutIcon, SunIcon, TableIcon } from '@phosphor-icons/react'
import { useState, type ReactNode } from 'react'
import { applyTheme, savedTheme, useApp, type Theme } from '../app/ctx'
import { Button, Notice, Segmented } from '../ui/kit'
import { AiForm, CompanyForm, CriteriaEditor, buildProfile, companyDraft } from './forms'

function Section({ title, body, children }: { title: string; body?: string; children: ReactNode }) {
  return (
    <section className="border-t border-line py-8 first:border-t-0 first:pt-0">
      <h2 className="font-display text-xl font-extrabold">{title}</h2>
      {body && <p className="mb-5 mt-1 max-w-[60ch] text-ink-2">{body}</p>}
      {!body && <div className="mb-5" />}
      {children}
    </section>
  )
}

export function SettingsView() {
  const { profile, saveProfile, ai, setAi, store, user, signOut, demo } = useApp()
  const [draft, setDraft] = useState(() => companyDraft(profile))
  const [criteria, setCriteria] = useState(profile.criteria)
  const [types, setTypes] = useState(profile.leadTypes)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [theme, setTheme] = useState<Theme>(savedTheme)

  async function save() {
    setMsg(null)
    const r = buildProfile(draft, criteria, types)
    if (!r.profile) { setMsg({ tone: 'error', text: r.error ?? '' }); return }
    setBusy(true)
    try { await saveProfile(r.profile); setMsg({ tone: 'ok', text: 'Saved. New scans use these settings; tap Re-score on older leads to update them.' }) }
    catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Could not save. Try again.' }) }
    finally { setBusy(false) }
  }

  return (
    <div className="mx-auto max-w-3xl pb-28">
      <h1 className="mb-8 font-display text-3xl font-extrabold tracking-[-0.02em]">Settings</h1>
      <Section title="Your company" body="Every lead is scored against this description.">
        <CompanyForm d={draft} set={setDraft} showErrors />
      </Section>
      <Section title="Scoring" body="What makes a good lead for you. Weights must add up to 100.">
        <CriteriaEditor criteria={criteria} set={setCriteria} leadTypes={types} setLeadTypes={setTypes} ai={ai} draft={draft} />
      </Section>
      <div className="sticky bottom-24 z-10 grid gap-3 lg:bottom-4">
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        <Button onClick={save} busy={busy} className="shadow-lg">Save company and scoring</Button>
      </div>
      <Section title="AI provider" body="Saved on this device as you type. Other team members add their own key on their phones.">
        <AiForm ai={ai} set={setAi} />
      </Section>
      <Section title="Appearance">
        <Segmented label="Theme" value={theme} onChange={(t) => { setTheme(t); applyTheme(t) }} options={[
          { value: 'system', label: 'System', icon: <DesktopIcon size={18} /> },
          { value: 'light', label: 'Light', icon: <SunIcon size={18} /> },
          { value: 'dark', label: 'Dark', icon: <MoonIcon size={18} /> },
        ]} />
      </Section>
      <Section title="Account" body={demo ? 'You are in the demo. Nothing is saved when you close this tab.' : `Signed in as ${user.email}.`}>
        <div className="flex flex-wrap gap-3">
          {store.url && <a href={store.url} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-line bg-surface px-5 font-bold hover:bg-sunken"><TableIcon size={20} /> Open my leads sheet</a>}
          <Button variant="ghost" icon={<SignOutIcon size={20} />} onClick={signOut}>{demo ? 'Leave the demo' : 'Sign out'}</Button>
        </div>
      </Section>
    </div>
  )
}

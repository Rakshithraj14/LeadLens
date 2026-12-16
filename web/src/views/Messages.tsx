import { EnvelopeSimpleIcon, GoogleLogoIcon, PencilSimpleIcon, WhatsappLogoIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { useApp } from '../app/ctx'
import { HOST_CLIENT_ID, alsoSend, enableUrl } from '../core/google'
import { LinkStore } from '../core/link'
import { KINDS, TAGS, fillMail, mailError, templates, type MailKind } from '../core/mail'
import type { MailSettings, Template } from '../core/profile'
import { Button, Field, Notice, Panel, PanelBody, Row, Segmented } from '../ui/kit'
import { Copy } from './StorageForm'

const quiet = 'min-h-11 font-bold text-ink underline underline-offset-4'
const SAMPLE = { name: 'Mira Haddad', company: 'Saltline Logistics' }
const DAY = 1440 // minutes; the longest wait

/** Minutes after the scan, typed as minutes or whole hours. */
function Wait({ value, set }: { value: number; set: (n: number) => void }) {
  const [hours, setHours] = useState(value % 60 === 0)
  const [text, setText] = useState<string | null>(null) // what is being typed, which can be empty for a moment
  const step = hours && value % 60 === 0 ? 60 : 1 // 90 minutes is not a whole number of hours
  const limit = (n: number) => Math.min(DAY / step, Math.max(1, Math.round(n)))
  const box = 'min-h-12 rounded-xl border border-line bg-surface px-4 text-ink outline-none focus:border-accent'
  return (
    <Row title="Send after the scan" hint="From 1 minute to 24 hours.">
      <div className="flex gap-2">
        <input type="number" inputMode="numeric" min={1} max={DAY / step} aria-label="Send after the scan" className={`${box} tabular w-24`} value={text ?? value / step}
          onChange={(e) => { setText(e.target.value); if (Number(e.target.value) > 0) set(limit(Number(e.target.value)) * step) }} onBlur={() => setText(null)} />
        <select aria-label="Minutes or hours" className={`${box} pr-8`} value={step === 60 ? 'h' : 'm'}
          onChange={(e) => { const h = e.target.value === 'h'; setHours(h); set(Math.min(DAY, (value / step) * (h ? 60 : 1))) }}>
          <option value="m">minutes</option><option value="h">hours</option>
        </select>
      </div>
    </Row>
  )
}

/** Steps to let the sheet's own script send. Done once, on a computer. */
export function ScriptSteps({ old, why }: { old: boolean; why?: string }) {
  const { store, choice, connect } = useApp()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const checkAgain = async () => {
    setBusy(true); setNote('')
    try { await connect(choice) } catch (e) { setNote(e instanceof Error ? e.message : 'Your sheet did not answer. Try again.') } finally { setBusy(false) }
  }
  return (
    <div className="grid gap-3 rounded-xl border border-line bg-surface p-4">
      <p className="text-ink-2">{why ?? (old ? 'Your sheet’s script is from before automatic emails. Update it once, on a computer:' : 'Your sheet’s script is not allowed to send email yet. On a computer:')}</p>
      <ol className="prose-text grid list-decimal gap-3 pl-6 text-ink-2 marker:font-bold marker:text-ink">
        {old && <li><span className="mb-2 block">Copy the new script. It keeps your sheet's key, so the link stays the same.</span>{store instanceof LinkStore && <Copy text={store.script} label="Copy the new script" />}</li>}
        {old && <li>Open the sheet, choose <b className="text-ink">Extensions</b>, then <b className="text-ink">Apps Script</b>. Replace everything with the new script and save.</li>}
        <li>Choose <b className="text-ink">authorize</b> next to <b className="text-ink">Debug</b>, press <b className="text-ink">Run</b>, and allow access, including sending email as you.</li>
        <li>Choose <b className="text-ink">Deploy</b>, <b className="text-ink">Manage deployments</b>, the pencil, then <b className="text-ink">Version: New version</b> and <b className="text-ink">Deploy</b>.</li>
      </ol>
      <p className="text-sm text-ink-3">Emails go from the Google account that owns the sheet. <button className={quiet} onClick={checkAgain} disabled={busy}>{busy ? 'Checking' : 'Check again'}</button></p>
      {note && <Notice tone="error">{note}</Notice>}
    </div>
  )
}

/**
 * The follow-up messages, one at a time, and whether the emails go out by themselves.
 * Sending starts only after the user has stepped through every email that can go.
 * `turnOn` saves all settings with automatic emails on; `dirty` means there are unsaved changes, which signing in would lose.
 */
export function Messages({ m, set, dirty, turnOn, toGoogle }: { m: MailSettings; set: (m: MailSettings) => void; dirty: boolean; turnOn: () => Promise<boolean>; toGoogle: () => void }) {
  const { sender, demo, user, me, profile, choice, connect, allowSending, event } = useApp()
  const [kind, setKind] = useState<MailKind>('strong')
  const [chat, setChat] = useState(false)
  const [editing, setEditing] = useState(false)
  const [checking, setChecking] = useState(false) // switched on, and looking through the emails
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const a = m.auto
  const upd = (patch: Partial<MailSettings['auto']>) => set({ ...m, auto: { ...a, ...patch } })
  const t = templates(m, chat ? 'chat' : 'mail')
  const edit = (patch: Partial<Template>) => {
    const next = { ...t, [kind]: { ...t[kind], ...patch } }
    set(chat ? { ...m, chat: next } : { ...m, strong: next.strong, warm: next.warm, thanks: next.thanks })
  }
  const shown = fillMail(t[kind], { ...SAMPLE, event: event?.name ?? profile.events.at(-1)?.name ?? '' }, profile, me)
  const at = KINDS.find((k) => k.kind === kind)!
  const next = a.who === 'all' ? KINDS[KINDS.indexOf(at) + 1] : undefined
  const needsGoogle = !demo && sender === 'none'
  const needsScript = !demo && (sender === 'script-old' || sender === 'script-auth')
  const problem = mailError(m)

  async function act(fn: () => Promise<string | void>) {
    setBusy(true); setNote('')
    try { setNote((await fn()) ?? '') }
    catch (e) { setNote(e instanceof Error ? e.message : 'That did not work. Try again.') }
    finally { setBusy(false) }
  }
  const allow = async () => ((await allowSending()) ? '' : 'Google did not give permission to send email. Try again, and tick the Gmail box when Google asks.')
  const signIn = () => act(async () => { alsoSend(); await connect({ kind: 'google', clientId: HOST_CLIENT_ID }) })
  const start = () => act(async () => {
    const no = sender === 'gmail-allow' && (await allow())
    if (no) return no
    if (await turnOn()) setChecking(false)
  })
  function toggle() {
    setNote('')
    if (a.on || checking) { setChecking(false); if (a.on) upd({ on: false }) }
    else if (profile.mail.auto.on) upd({ on: true }) // already checked: undoes an unsaved Off
    else { setChecking(true); setChat(false); setEditing(false); setKind('strong') }
  }
  const on = a.on || checking
  const google = <GoogleLogoIcon size={20} weight="bold" />

  return (
    <div className="grid grid-cols-1 gap-8">
      <Panel>
        <button role="switch" aria-checked={on} onClick={toggle} disabled={busy} className="flex w-full items-center justify-between gap-6 p-4 text-left sm:p-5">
          <span>
            <span className="block font-bold">Send emails automatically</span>
            <span className="block text-sm text-ink-2">{on ? 'Each new lead gets its email by itself.' : 'Off. You send each one yourself from the lead.'}</span>
          </span>
          <span aria-hidden className={`flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition-colors ${on ? 'justify-end bg-accent' : 'justify-start bg-ink-3'}`}><span className="size-6 rounded-full bg-white" /></span>
        </button>
        {on && <Wait value={a.wait} set={(wait) => upd({ wait })} />}
        {on && (
          <Row title="Who gets one" hint="Unclear cards, leads that are not relevant and your own colleagues are skipped.">
            <div className="sm:w-64"><Segmented label="Who gets one" value={a.who} onChange={(who) => { upd({ who }); setKind('strong') }}
              options={[{ value: 'all', label: 'Everyone' }, { value: 'strong', label: 'Hot leads only' }]} /></div>
          </Row>
        )}
        {(note || (on && (needsGoogle || needsScript)) || (a.on && (demo || sender === 'gmail' || sender === 'script' || sender === 'gmail-allow'))) && <PanelBody className="gap-3">
        {on && needsGoogle && (
          <div className="grid justify-items-start gap-3">
            <p className="text-left text-ink-2">Emails go from your own Gmail, so sign in first. Your leads are copied to a Google Sheet, and new ones are saved there.</p>
            <Button onClick={HOST_CLIENT_ID ? signIn : toGoogle} busy={busy} disabled={dirty} icon={google}>Sign in with Google</Button>
            {dirty && <p className="text-sm text-ink-3">Save your changes first.</p>}
          </div>
        )}
        {on && needsScript && <ScriptSteps old={sender === 'script-old'} />}
        {a.on && sender === 'gmail-allow' && <div><Button onClick={() => act(allow)} busy={busy} icon={google}>Allow sending email</Button></div>}
        {a.on && demo && <p className="text-left text-sm text-ink-3">The demo never sends email.</p>}
        {a.on && sender === 'gmail' && <p className="text-left text-sm text-ink-3">Sent from {user.email} while LeadLens is open. About once an hour you need to continue with Google.</p>}
        {a.on && sender === 'script' && <p className="text-left text-sm text-ink-3">Sent by your Google Sheet, even when LeadLens is closed. It checks every 5 minutes, so an email can go up to 5 minutes later.</p>}
        {note && <Notice tone="error">{note}</Notice>}
        </PanelBody>}
      </Panel>

      <Panel title={checking ? 'Check each email once' : 'What they say'} hint="Hot, warm and cold leads each get their own message."><PanelBody className="gap-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <Segmented label="Kind of lead" value={kind} onChange={setKind} options={KINDS.map((k) => ({ value: k.kind, label: k.temp }))} />
          {!checking && <Segmented label="Channel" value={chat ? 'chat' : 'mail'} onChange={(c) => setChat(c === 'chat')} options={[{ value: 'mail', label: 'Email', icon: <EnvelopeSimpleIcon size={18} /> }, { value: 'chat', label: 'WhatsApp', icon: <WhatsappLogoIcon size={18} /> }]} />}
        </div>
        {editing ? (
          <div className="grid gap-4">
            {!chat && <Field label="Subject" value={t[kind].subject} onChange={(e) => edit({ subject: e.target.value })} />}
            <Field label={chat ? 'WhatsApp message' : 'Message'} multiline rows={chat ? 6 : 12} value={t[kind].body} onChange={(e) => edit({ body: e.target.value })} hint={`Filled in for each lead: ${TAGS.join(', ')}`} />
          </div>
        ) : (
          <div className="rounded-xl border border-line bg-surface p-5">
            {!chat && <h3 className="mb-3 text-left font-bold wrap-anywhere">{shown.subject || 'No subject'}</h3>}
            <p className="whitespace-pre-line text-left text-ink-2 wrap-anywhere">{shown.body || 'No message'}</p>
          </div>
        )}
        <p className="text-left text-sm text-ink-3">Score: {at.scores}. {editing ? '' : `Example for ${SAMPLE.name}.`}{!me && !editing ? ' Add your name in Account to sign it.' : ''}</p>
        <div className="flex flex-wrap items-center gap-2">
          {checking && !needsGoogle && !needsScript && (next
            ? <Button onClick={() => { setEditing(false); setKind(next.kind) }}>Next: {next.temp}</Button>
            : <Button onClick={start} busy={busy} disabled={!!problem} icon={sender === 'gmail-allow' ? google : undefined}>{sender === 'gmail-allow' ? 'Allow and start sending' : 'Start sending'}</Button>)}
          <Button variant="ghost" onClick={() => setEditing(!editing)} icon={editing ? undefined : <PencilSimpleIcon size={18} />}>{editing ? 'See preview' : 'Edit'}</Button>
        </div>
        {checking && problem && <Notice tone="error">{problem}</Notice>}
        {checking && !next && !needsGoogle && !needsScript && <p className="text-left text-sm text-ink-3">Starts with your next scan. Leads you already have are not emailed.{!HOST_CLIENT_ID && sender === 'gmail-allow' && choice.kind === 'google' && <> Needs the <a className="font-bold underline underline-offset-4" href={enableUrl('gmail', choice.clientId)} target="_blank" rel="noreferrer">Gmail API</a> turned on.</>}</p>}
      </PanelBody></Panel>
    </div>
  )
}

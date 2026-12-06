import { ArrowSquareOutIcon, CheckIcon, CopyIcon, DeviceMobileIcon, GoogleLogoIcon, TableIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { HOST_CLIENT_ID } from '../core/google'
import { connectorScript, newKey, parseLink } from '../core/link'
import type { StorageChoice } from '../core/storage'
import { Button, Field, Notice, Segmented } from '../ui/kit'

type Kind = StorageChoice['kind']

/** The key made for this device's own script. Kept until used, so leaving to deploy the script does not change it. */
function ownKey() {
  const K = 'leadlens.connectorKey'
  try {
    const k = localStorage.getItem(K) ?? newKey()
    localStorage.setItem(K, k)
    return k
  } catch { return newKey() }
}

function Copy({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle')
  return (
    <Button variant="ghost" icon={state === 'done' ? <CheckIcon size={18} /> : <CopyIcon size={18} />}
      onClick={() => navigator.clipboard.writeText(text).then(() => setState('done'), () => setState('failed'))}>
      {state === 'done' ? 'Copied' : state === 'failed' ? 'Copy was blocked' : label}
    </Button>
  )
}

const Out = ({ href, children }: { href: string; children: string }) => (
  <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-bold text-ink underline decoration-accent underline-offset-4">{children} <ArrowSquareOutIcon size={14} /></a>
)

/** Choose where leads are saved. `current` is missing on the welcome screen, where only sheets are offered. */
export function StorageForm({ current, onConnect, locked }: { current?: StorageChoice; onConnect: (c: StorageChoice) => Promise<string>; locked?: string }) {
  const [kind, setKind] = useState<Kind>(current?.kind ?? 'link')
  const [key] = useState(ownKey)
  const [link, setLink] = useState(current?.kind === 'link' ? current.link : '')
  const [clientId, setClientId] = useState((current?.kind === 'google' && current.clientId) || HOST_CLIENT_ID)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  async function connect(c: StorageChoice) {
    setBusy(true); setMsg(null)
    try { setMsg({ tone: 'ok', text: await onConnect(c) }) }
    catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Could not connect. Try again.' }) }
    finally { setBusy(false) }
  }
  function connectLink() {
    const r = parseLink(link, key)
    if ('error' in r) setMsg({ tone: 'error', text: r.error })
    else { setLink(r.link); void connect({ kind: 'link', link: r.link }) }
  }

  const options: { value: Kind; label: string; icon: React.ReactNode }[] = [
    { value: 'device', label: 'This device', icon: <DeviceMobileIcon size={18} /> },
    { value: 'link', label: 'Sheet link', icon: <TableIcon size={18} /> },
    { value: 'google', label: 'Google', icon: <GoogleLogoIcon size={18} /> },
  ]
  const off = busy || !!locked

  return (
    <div className="grid gap-5">
      <Segmented label="Where leads are saved" value={kind} onChange={(k) => { setKind(k); setMsg(null) }} options={options.filter((o) => current || o.value !== 'device')} />

      {kind === 'device' && (
        <div className="grid justify-items-start gap-4">
          <p className="max-w-[62ch] text-ink-2">Leads and photos stay in this browser. No account or setup. They do not sync, and clearing your browser data deletes them, so export or connect a sheet after an event.</p>
          {current?.kind === 'device' ? <p className="flex items-center gap-2 font-bold text-ok"><CheckIcon size={18} weight="bold" /> In use now</p>
            : <Button onClick={() => connect({ kind: 'device' })} busy={busy} disabled={off}>Save on this device</Button>}
        </div>
      )}

      {kind === 'link' && (
        <div className="grid gap-5">
          <p className="max-w-[62ch] text-ink-2">Saves to any Google Sheet you own, with photos in your Drive. You add a small script to the sheet once. Teammates only need to paste the link.</p>
          {current?.kind === 'link' && (
            <div className="flex flex-wrap items-center gap-3">
              <p className="flex items-center gap-2 font-bold text-ok"><CheckIcon size={18} weight="bold" /> Connected</p>
              <Copy text={current.link} label="Copy link for a teammate" />
              <p className="w-full text-sm text-ink-3">Anyone with this link can read and change your leads. Share it only with your team.</p>
            </div>
          )}
          <details className="group rounded-xl border border-line bg-surface" open={current?.kind !== 'link' && !!current}>
            <summary className="min-h-12 cursor-pointer px-4 py-3 font-bold">Set up a new sheet, about 2 minutes</summary>
            <ol className="grid list-decimal gap-4 border-t border-line py-4 pl-9 pr-4 text-ink-2 marker:font-bold marker:text-ink">
              <li>Open <Out href="https://sheets.new">a new sheet</Out> or one you already use. Choose <b className="text-ink">Extensions</b>, then <b className="text-ink">Apps Script</b>.</li>
              <li><span className="mb-3 block">Delete what is there and paste this script. Save it.</span><Copy text={connectorScript(key)} label="Copy the script" /></li>
              <li>Choose <b className="text-ink">Deploy</b>, <b className="text-ink">New deployment</b>, type <b className="text-ink">Web app</b>. Set "Execute as" to <b className="text-ink">Me</b> and "Who has access" to <b className="text-ink">Anyone</b>. Allow access when Google asks.</li>
              <li>Copy the Web app link and paste it below.</li>
            </ol>
          </details>
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); connectLink() }}>
            <Field label="Web app link" inputMode="url" autoComplete="off" spellCheck={false} placeholder="https://script.google.com/macros/s/.../exec" value={link}
              onChange={(e) => { setLink(e.target.value); setMsg(null) }} hint="Kept only on this device." />
            <div><Button type="submit" busy={busy} disabled={off || !link.trim()}>Connect sheet</Button></div>
          </form>
        </div>
      )}

      {kind === 'google' && (
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void connect({ kind: 'google', clientId: clientId.trim() }) }}>
          <p className="max-w-[62ch] text-ink-2">Sign in and LeadLens creates the sheet and photo folder for you. It can only see files it creates.</p>
          {!HOST_CLIENT_ID && (
            <div>
              <Field label="Google client ID" autoComplete="off" spellCheck={false} placeholder="1234-abc.apps.googleusercontent.com" value={clientId} onChange={(e) => setClientId(e.target.value)}
                hint={`Create a Web application client and add ${location.origin} as an authorised JavaScript origin. It is not a secret.`} />
              <p className="mt-2 text-sm"><Out href="https://console.cloud.google.com/apis/credentials">Google Cloud credentials</Out></p>
            </div>
          )}
          {current?.kind === 'google' ? <p className="flex items-center gap-2 font-bold text-ok"><CheckIcon size={18} weight="bold" /> Signed in</p>
            : <div><Button type="submit" busy={busy} disabled={off || !/\.apps\.googleusercontent\.com$/.test(clientId.trim())} icon={<GoogleLogoIcon size={20} weight="bold" />}>Sign in with Google</Button></div>}
        </form>
      )}

      {locked && <Notice>{locked}</Notice>}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
    </div>
  )
}

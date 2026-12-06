import { ArrowSquareOutIcon, CheckIcon, CopyIcon, DeviceMobileIcon, EnvelopeSimpleIcon, GoogleLogoIcon, TableIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { invite } from '../app/ctx'
import { HOST_CLIENT_ID } from '../core/google'
import { connectorScript, inviteUrl, newKey, parseLink } from '../core/link'
import { gmailLink, inviteMail, mailTo, mailtoLink } from '../core/mail'
import type { StorageChoice } from '../core/storage'
import { Button, Field, LinkButton, Notice, Segmented } from '../ui/kit'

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

interface Team { company: string; me: string; sheetUrl: string }

/** Write the invite for the user to send from their own email. */
function Invite({ link, team }: { link: string; team: Team }) {
  const [email, setEmail] = useState('')
  const mail = inviteMail(team.company, team.me, inviteUrl(location.origin + location.pathname, link))
  const ready = !!mailTo(email)
  const local = /^(localhost|127\.|\[::1\])/.test(location.hostname)
  return (
    <section className="grid gap-4 rounded-xl border border-line bg-surface p-4" aria-labelledby="invite-title">
      <div>
        <h4 id="invite-title" className="font-bold">Invite a teammate</h4>
        <p className="text-sm text-ink-2">They get a link that opens LeadLens with this sheet filled in. You send it from your own email.</p>
      </div>
      {local && <Notice>This copy runs only on your computer, so the invite will not open for anyone else. Publish LeadLens online first.</Notice>}
      <Field label="Their email" type="email" autoComplete="off" placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
      <div className={`flex flex-wrap gap-2 ${ready ? '' : 'opacity-50'}`} inert={!ready}>
        <LinkButton href={gmailLink(email, mail)} icon={<GoogleLogoIcon size={20} weight="bold" />}>Open in Gmail</LinkButton>
        <LinkButton variant="ghost" href={mailtoLink(email, mail)} icon={<EnvelopeSimpleIcon size={20} />}>Mail app</LinkButton>
      </div>
      <p className="text-sm text-ink-3">Anyone with this link can read and change your leads. Invite only people you trust.</p>
    </section>
  )
}

/** Choose where leads are saved. `current` is missing on the welcome screen, where only sheets are offered. */
export function StorageForm({ current, onConnect, team, locked }: { current?: StorageChoice; team?: Team; onConnect: (c: StorageChoice) => Promise<string>; locked?: string }) {
  const [kind, setKind] = useState<Kind>(invite.link ? 'link' : current?.kind ?? 'link')
  const [key] = useState(ownKey)
  const [link, setLink] = useState(invite.link || (current?.kind === 'link' ? current.link : ''))
  const [invited, setInvited] = useState(!!invite.link)
  const [clientId, setClientId] = useState((current?.kind === 'google' && current.clientId) || HOST_CLIENT_ID)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  async function connect(c: StorageChoice) {
    setBusy(true); setMsg(null)
    try { const text = await onConnect(c); invite.link = ''; setInvited(false); setMsg({ tone: 'ok', text }) }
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
          <p className="text-ink-2">Leads and photos stay in this browser. No account or setup. They do not sync, and clearing your browser data deletes them, so export or connect a sheet after an event.</p>
          {current?.kind === 'device' ? <p className="flex items-center gap-2 font-bold text-ok"><CheckIcon size={18} weight="bold" /> In use now</p>
            : <Button onClick={() => connect({ kind: 'device' })} busy={busy} disabled={off}>Save on this device</Button>}
        </div>
      )}

      {kind === 'link' && (
        <div className="grid gap-5">
          {invited && <Notice>You were invited to a shared sheet, and its link is filled in below. Connect only if you know who sent it. {current?.kind === 'device' ? 'Leads on this device are copied to it.' : 'New leads will go there.'}</Notice>}
          {!invited && <p className="text-ink-2">Saves to any Google Sheet you own, with photos in your Drive. You add a small script to the sheet once. Teammates only need to paste the link.</p>}
          {current?.kind === 'link' && (
            <div className="flex flex-wrap items-center gap-3">
              <p className="flex items-center gap-2 font-bold text-ok"><CheckIcon size={18} weight="bold" /> Connected</p>
              <Copy text={current.link} label="Copy link for a teammate" />
            </div>
          )}
          {current?.kind === 'link' && team && !invited && <Invite link={current.link} team={team} />}
          {!invited && <details className="group rounded-xl border border-line bg-surface" open={current?.kind !== 'link' && !!current}>
            <summary className="min-h-12 cursor-pointer px-4 py-3 font-bold">Set up a new sheet, about 2 minutes</summary>
            <ol className="prose-text grid list-decimal gap-4 border-t border-line py-4 pl-9 pr-4 text-ink-2 marker:font-bold marker:text-ink">
              <li>Open <Out href="https://sheets.new">a new sheet</Out> or one you already use. Choose <b className="text-ink">Extensions</b>, then <b className="text-ink">Apps Script</b>.</li>
              <li><span className="mb-3 block">Delete what is there and paste this script. Save it.</span><Copy text={connectorScript(key)} label="Copy the script" /></li>
              <li>Choose <b className="text-ink">Deploy</b>, <b className="text-ink">New deployment</b>, type <b className="text-ink">Web app</b>. Set "Execute as" to <b className="text-ink">Me</b> and "Who has access" to <b className="text-ink">Anyone</b>. Allow access when Google asks.</li>
              <li>Copy the Web app link and paste it below.</li>
            </ol>
          </details>}
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); connectLink() }}>
            <Field label="Web app link" inputMode="url" autoComplete="off" spellCheck={false} placeholder="https://script.google.com/macros/s/.../exec" value={link}
              onChange={(e) => { setLink(e.target.value); setMsg(null) }} hint="Kept only on this device." />
            <div><Button type="submit" busy={busy} disabled={off || !link.trim()}>Connect sheet</Button></div>
          </form>
        </div>
      )}

      {kind === 'google' && (
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void connect({ kind: 'google', clientId: clientId.trim() }) }}>
          <p className="text-ink-2">Sign in and LeadLens creates the sheet and photo folder for you. It can only see files it creates.</p>
          {!HOST_CLIENT_ID && (
            <div>
              <Field label="Google client ID" autoComplete="off" spellCheck={false} placeholder="1234-abc.apps.googleusercontent.com" value={clientId} onChange={(e) => setClientId(e.target.value)}
                hint={`Create a Web application client and add ${location.origin} as an authorised JavaScript origin. It is not a secret.`} />
              <p className="mt-2 text-sm"><Out href="https://console.cloud.google.com/apis/credentials">Google Cloud credentials</Out></p>
            </div>
          )}
          {current?.kind === 'google' ? <p className="flex items-center gap-2 font-bold text-ok"><CheckIcon size={18} weight="bold" /> Signed in</p>
            : <div><Button type="submit" busy={busy} disabled={off || !/\.apps\.googleusercontent\.com$/.test(clientId.trim())} icon={<GoogleLogoIcon size={20} weight="bold" />}>Sign in with Google</Button></div>}
          {current?.kind === 'google' && team?.sheetUrl && (
            <section className="grid gap-2 rounded-xl border border-line bg-surface p-4" aria-labelledby="share-title">
              <h4 id="share-title" className="font-bold">Invite a teammate</h4>
              <p className="text-sm text-ink-2">Open the sheet, press Share and enter their email. They can then see and edit the leads in Google Sheets. To let them scan into the same list from LeadLens, use Sheet link instead.</p>
              <p className="text-sm"><Out href={team.sheetUrl}>Open the sheet</Out></p>
            </section>
          )}
        </form>
      )}

      {locked && <Notice>{locked}</Notice>}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
    </div>
  )
}

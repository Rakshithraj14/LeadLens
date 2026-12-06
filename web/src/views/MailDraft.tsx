import { ArrowLeftIcon, CheckIcon, CopyIcon, EnvelopeSimpleIcon, GoogleLogoIcon, SparkleIcon, WhatsappLogoIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { aiErrorText } from '../core/ai'
import { waLink } from '../core/lead'
import { chatLink, gmailLink, mailTo, mailtoLink, type Channel, type MailKind } from '../core/mail'
import type { Template } from '../core/profile'
import { Button, Field, LinkButton, Notice, Segmented, since } from '../ui/kit'

/** Write, edit and hand over one email or WhatsApp message. LeadLens never sends it: the user presses Send in their own app. */
export function MailDraft({ channel, sentOn, onNotSent, kind, setKind, from, to, setTo, draft, setDraft, personalise, onBack, onCopied, onHandedOver }: {
  channel: Channel; sentOn: string; onNotSent: () => void
  kind: MailKind; setKind: (k: MailKind) => void; from: number; to: string; setTo: (v: string) => void
  draft: Template; setDraft: (t: Template) => void; personalise: (t: Template) => Promise<Template>; onBack: () => void; onCopied: () => void; onHandedOver: () => void
}) {
  const chat = channel === 'chat'
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [before, setBefore] = useState<{ kind: MailKind; draft: Template } | null>(null)
  const [copied, setCopied] = useState(false)

  async function write() {
    setBusy(true); setError('')
    try { const next = await personalise(draft); setBefore({ kind, draft }); setDraft(next) }
    catch (e) { setError(aiErrorText(e)) }
    finally { setBusy(false) }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(chat ? draft.body : `${draft.subject}\n\n${draft.body}`); setCopied(true); onCopied(); setTimeout(() => setCopied(false), 2000) }
    catch { setError('Could not copy. Select the text and copy it yourself.') }
  }

  return (
    <section className="grid gap-4" aria-labelledby="mail-title">
      <div className="flex flex-wrap items-center gap-1">
        <button onClick={onBack} disabled={busy} aria-label="Back to the lead" className="-ml-3 grid size-11 place-items-center rounded-xl text-ink-2 hover:bg-sunken hover:text-ink"><ArrowLeftIcon size={20} /></button>
        <h3 id="mail-title" className="font-display text-lg font-extrabold">{chat ? 'WhatsApp' : 'Email'}</h3>
        <span className="ml-auto flex flex-wrap justify-end gap-1">
          {before?.kind === kind && !busy && <Button variant="quiet" onClick={() => { setDraft(before.draft); setBefore(null) }}>Undo</Button>}
          <Button variant="ghost" onClick={write} busy={busy} icon={<SparkleIcon size={18} />}>{busy ? 'Writing' : 'Personalise with AI'}</Button>
        </span>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {sentOn && (
        <Notice tone="ok" action={<button className="font-bold underline underline-offset-4" onClick={onNotSent}>I did not send it</button>}>
          {chat ? 'Messaged' : 'Emailed'} {since(sentOn)}.
        </Notice>
      )}
      <fieldset disabled={busy} className="grid min-w-0 gap-4">
        <Segmented label="Message version" value={kind} onChange={setKind} options={[{ value: 'thanks', label: 'Thank you' }, { value: 'strong', label: `Strong fit, ${from}+` }]} />
        {chat
          ? <Field label="To" type="tel" value={to} onChange={(e) => setTo(e.target.value)} hint="Include the country code, like +971." error={to && !waLink(to) ? 'This number is too short for WhatsApp.' : undefined} />
          : <Field label="To" type="email" value={to} onChange={(e) => setTo(e.target.value)} error={to && !mailTo(to) ? 'This does not look like an email address.' : undefined} />}
        {!chat && <Field label="Subject" value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} />}
        <Field label="Message" multiline rows={chat ? 7 : 10} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
      </fieldset>
      <div className="flex justify-end">
        <Button variant="quiet" onClick={copy} disabled={busy} icon={copied ? <CheckIcon size={18} /> : <CopyIcon size={18} />}>{copied ? 'Copied' : 'Copy'}</Button>
      </div>
      <div className={`sticky bottom-0 md:-bottom-8 flex flex-wrap gap-2 border-t border-line bg-bg py-4 ${busy ? 'pointer-events-none opacity-50' : ''}`} inert={busy}>
        <p className="w-full text-sm text-ink-3">Nothing is sent until you press Send in {chat ? 'WhatsApp' : 'your email'}.</p>
        {chat
          ? <LinkButton className="flex-1" href={chatLink(to, draft)} onClick={onHandedOver} icon={<WhatsappLogoIcon size={20} weight="bold" />}>Open in WhatsApp</LinkButton>
          : <>
              <LinkButton className="flex-1" variant="ghost" href={mailtoLink(to, draft)} onClick={onHandedOver} icon={<EnvelopeSimpleIcon size={20} />}>Mail app</LinkButton>
              <LinkButton className="flex-1" href={gmailLink(to, draft)} onClick={onHandedOver} icon={<GoogleLogoIcon size={20} weight="bold" />}>Open in Gmail</LinkButton>
            </>}
      </div>
    </section>
  )
}

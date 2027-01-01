import { ArrowLeftIcon, ArrowRightIcon, GoogleLogoIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { invite } from '../app/ctx'
import { HOST_CLIENT_ID } from '../core/google'
import type { StorageChoice } from '../core/storage'
import { Logo } from '../ui/Logo'
import { Button, Notice } from '../ui/kit'
import { StorageForm } from './StorageForm'

/** Always dark: the hero is the logo's own artwork, which is drawn on black. */
export function Welcome({ onStart, onConnect, onDemo, busy, error, clearError }: {
  onStart: () => void; onConnect: (c: StorageChoice) => Promise<boolean>; onDemo: () => void; busy: boolean; error: string; clearError: () => void
}) {
  const [joining, setJoining] = useState(!!invite.link)
  const [google, setGoogle] = useState(false) // no client ID built in, so the form asks for one
  const open = (withGoogle: boolean) => { clearError(); setGoogle(withGoogle); setJoining(true) }
  return (
    <div className="on-dark relative min-h-dvh overflow-hidden bg-viewfinder text-ink">
      <header className="relative z-10 mx-auto flex h-20 max-w-7xl items-center justify-between px-5 sm:px-8">
        <Logo />
        {!joining && <Button variant="quiet" className="-mr-5" onClick={() => open(false)}>Connect a sheet</Button>}
      </header>
      {joining ? (
        <main className="mx-auto max-w-2xl px-5 pb-20 pt-6 sm:px-8">
          <button onClick={() => { clearError(); setJoining(false) }} className="mb-4 flex min-h-11 items-center gap-2 font-bold text-ink-2 hover:text-ink"><ArrowLeftIcon size={18} /> Back</button>
          <h1 className="mb-2 font-display text-4xl font-extrabold tracking-[-0.02em]">{google ? 'Sign in with Google' : 'Connect a sheet'}</h1>
          <p className="mb-8 text-ink-2">{google ? 'This copy of LeadLens needs a Google client ID first. You add it once.' : 'Joining a team, or using a second phone? Paste the link from LeadLens on the first one.'}</p>
          <StorageForm start={google ? 'google' : undefined} onConnect={async (c) => { if (!(await onConnect(c))) throw new Error('This sheet did not open.'); return 'Connected.' }} />
          {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}
        </main>
      ) : (
        <main className="relative mx-auto grid max-w-7xl items-center gap-6 px-5 pb-14 sm:px-8 lg:min-h-[calc(100dvh-5rem)] lg:grid-cols-[1fr_1.15fr] lg:pb-20">
          <img src="/logo/hero.webp" width={1420} height={688} fetchPriority="high" alt="A person scans a business card with a phone, and the contact appears with a fit score"
            className="-mx-5 w-[calc(100%+2.5rem)] max-w-none mix-blend-lighten [mask-image:linear-gradient(#000_78%,transparent)] lg:order-2 lg:mx-0 lg:w-[118%]" />
          <div className="relative max-w-xl">
            <h1 className="font-display text-[clamp(2.5rem,5.2vw,4.25rem)] font-extrabold leading-[0.98] tracking-[-0.03em] text-balance">Know who to follow up with first.</h1>
            <p className="mt-5 max-w-[46ch] text-lg text-ink-2">Photograph a card, badge or QR code. LeadLens reads it, scores the person for your business, and saves the lead.</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Button onClick={onStart} busy={busy} className="min-h-14 px-7 text-lg sm:px-5 sm:text-base">Get started <ArrowRightIcon size={20} weight="bold" /></Button>
              <Button variant="ghost" disabled={busy} onClick={() => (HOST_CLIENT_ID ? void onConnect({ kind: 'google', clientId: HOST_CLIENT_ID }) : open(true))} icon={<GoogleLogoIcon size={22} weight="bold" />} className="min-h-14 px-7 text-lg sm:px-5 sm:text-base">Sign in with Google</Button>
              <Button variant="quiet" onClick={onDemo} className="min-h-14 px-7 text-lg sm:px-5 sm:text-base">Try the demo</Button>
            </div>
            {error && <div className="mt-5"><Notice tone="error">{error}</Notice></div>}
          </div>
        </main>
      )}
    </div>
  )
}

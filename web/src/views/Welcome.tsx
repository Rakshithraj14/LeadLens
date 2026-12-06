import { GoogleLogoIcon } from '@phosphor-icons/react'
import { motion, useReducedMotion } from 'motion/react'
import { Logo } from '../ui/Logo'
import { Button, FitRing, Notice } from '../ui/kit'

/** The hero: a card under the viewfinder, read by the sweep line, with its score landing beside it. */
function Viewfinder() {
  const reduce = useReducedMotion()
  return (
    <div className="relative mx-auto aspect-[4/3] w-full max-w-md overflow-hidden rounded-[28px] bg-viewfinder p-8 shadow-2xl shadow-black/20">
      <div className="absolute inset-0 opacity-30" style={{ background: 'radial-gradient(120% 80% at 30% 20%, #2a5a63 0%, transparent 60%)' }} />
      {(['left-5 top-5 border-l-4 border-t-4 rounded-tl-2xl', 'right-5 top-5 border-r-4 border-t-4 rounded-tr-2xl', 'right-5 bottom-5 border-r-4 border-b-4 rounded-br-2xl', 'left-5 bottom-5 border-l-4 border-b-4 rounded-bl-2xl'] as const)
        .map((c) => <span key={c} className={`absolute size-9 border-accent ${c}`} />)}
      <div className="relative mx-auto mt-3 aspect-[1.75] w-[82%] -rotate-3 rounded-lg bg-[#fbfbf8] p-[6%] text-[#1d2b2e] shadow-xl">
        <div className="flex items-start justify-between">
          <div>
            <p className="font-display text-[clamp(0.9rem,3.6vw,1.25rem)] font-extrabold leading-tight">Mira Haddad</p>
            <p className="text-[clamp(0.55rem,2.2vw,0.75rem)] text-[#4f6164]">Chief Technology Officer</p>
          </div>
          <span className="size-[18%] rounded-md bg-[#12343b]" style={{ aspectRatio: 1 }} />
        </div>
        <div className="mt-[10%] space-y-0.5 text-[clamp(0.5rem,2vw,0.7rem)] text-[#4f6164]">
          <p className="font-bold text-[#1d2b2e]">Saltline Logistics</p>
          <p>+971 50 418 2290</p>
          <p>mira@saltline.example</p>
        </div>
        {!reduce && (
          <motion.span className="absolute inset-x-0 h-0.5 bg-accent shadow-[0_0_18px_4px_var(--accent)]"
            initial={{ top: '6%' }} animate={{ top: ['6%', '94%', '6%'] }} transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }} />
        )}
      </div>
      <motion.div
        className="absolute bottom-9 right-9 flex items-center gap-3 rounded-2xl bg-surface py-2 pl-2 pr-4 text-ink shadow-lg"
        initial={reduce ? false : { opacity: 0, y: 16, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ delay: 1.2, type: 'spring', bounce: 0.35 }}
      >
        <FitRing fit={87} temp="Hot" size={44} />
        <span className="leading-tight">
          <span className="block font-bold">Hot lead</span>
          <span className="block text-sm text-ink-2">Follow up today</span>
        </span>
      </motion.div>
    </div>
  )
}

export function Welcome({ onGoogle, onDemo, busy, error, googleReady }: {
  onGoogle: () => void; onDemo: () => void; busy: boolean; error: string; googleReady: boolean
}) {
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-6xl items-center px-4 py-5 sm:px-8">
        <Logo />
      </header>
      <main className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-4 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:pt-12">
        <div className="max-w-xl">
          <h1 className="font-display text-[clamp(2.4rem,7vw,4.25rem)] font-extrabold leading-[0.98] tracking-[-0.03em] text-balance">
            Know who to follow up with before you leave the booth.
          </h1>
          <p className="mt-6 max-w-[54ch] text-lg text-ink-2">
            Photograph a business card or badge. LeadLens reads it, scores the person against what your company sells, and saves the lead to your own Google Sheet.
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Button onClick={onGoogle} busy={busy} disabled={!googleReady} icon={<GoogleLogoIcon weight="bold" size={20} />} className="min-h-14 px-7 text-lg">
              Continue with Google
            </Button>
            <Button variant="ghost" onClick={onDemo} className="min-h-14 px-7 text-lg">Try the demo</Button>
          </div>
          <p className="mt-5 max-w-[52ch] text-sm text-ink-3">
            LeadLens has no server. Leads and photos go to a sheet and folder in your Google Drive, and it can only see the files it creates.
          </p>
          <div className="mt-5 grid gap-3">
            {!googleReady && <Notice>Google sign-in is not set up on this copy of LeadLens. Add VITE_GOOGLE_CLIENT_ID to enable it, or try the demo.</Notice>}
            {error && <Notice tone="error">{error}</Notice>}
          </div>
        </div>
        <Viewfinder />
      </main>
    </div>
  )
}

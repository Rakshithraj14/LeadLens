import { ArrowLeftIcon, ArrowRightIcon } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import type { AiSettings } from '../core/ai'
import { DEFAULT_CRITERIA, DEFAULT_LEAD_TYPES, type Criterion, type Profile } from '../core/profile'
import { Logo } from '../ui/Logo'
import { Button, Notice } from '../ui/kit'
import { AiForm, CompanyForm, CriteriaEditor, buildProfile, companyDraft, companyErrors } from './forms'

const STEPS = [
  { title: 'Tell us about your company', body: 'LeadLens scores every contact against this, so be specific about what you sell and who buys it.' },
  { title: 'Connect your AI', body: 'Use a key from any provider. LeadLens sends card photos to it to read the details and judge the fit.' },
  { title: 'Decide what makes a good lead', body: 'Each lead gets a score out of 100 from these criteria. Adjust them any time in Settings.' },
]

export function Onboarding({ initial, ai, setAi, onDone, userName }: {
  initial: Profile | null; ai: AiSettings; setAi: (a: AiSettings) => void; onDone: (p: Profile) => Promise<void>; userName: string
}) {
  const [step, setStep] = useState(0)
  const [draft, setDraft] = useState(() => companyDraft(initial))
  const [criteria, setCriteria] = useState<Criterion[]>(initial?.criteria ?? DEFAULT_CRITERIA)
  const [types, setTypes] = useState<string[]>(initial?.leadTypes ?? DEFAULT_LEAD_TYPES)
  const [showErrors, setShowErrors] = useState(false)
  const [aiOk, setAiOk] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { scrollTo(0, 0) }, [step])

  async function next() {
    setError('')
    if (step === 0) {
      if (Object.values(companyErrors(draft)).some(Boolean)) { setShowErrors(true); return }
      setStep(1)
    } else if (step === 1) {
      setStep(2)
    } else {
      const r = buildProfile(draft, criteria, types, initial?.mail)
      if (!r.profile) { setError(r.error ?? ''); return }
      setSaving(true)
      try { await onDone(r.profile) } catch (e) { setError(e instanceof Error ? e.message : 'Could not save. Try again.') } finally { setSaving(false) }
    }
  }

  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-4 py-5 sm:px-8">
        <Logo />
        <span className="text-sm text-ink-3">{userName}</span>
      </header>
      <main className="mx-auto max-w-3xl px-4 pb-32 sm:px-8">
        <ol className="mb-8 flex gap-2" aria-label="Setup progress">
          {STEPS.map((s, i) => (
            <li key={s.title} className="h-1.5 flex-1 overflow-hidden rounded-full bg-line" aria-current={i === step ? 'step' : undefined}>
              <motion.span className="block h-full bg-accent" initial={false} animate={{ width: i <= step ? '100%' : '0%' }} transition={{ duration: 0.4 }} />
              <span className="sr-only">Step {i + 1}: {s.title}</span>
            </li>
          ))}
        </ol>
        <AnimatePresence mode="wait">
          <motion.section key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.25 }}>
            <p className="text-sm font-bold text-ink-3">Step {step + 1} of 3</p>
            <h1 className="mt-1 font-display text-[clamp(1.9rem,5vw,2.75rem)] font-extrabold leading-[1.05] tracking-[-0.02em]">{STEPS[step].title}</h1>
            <p className="mb-8 mt-3 text-ink-2">{STEPS[step].body}</p>
            {step === 0 && <CompanyForm d={draft} set={setDraft} showErrors={showErrors} />}
            {step === 1 && <AiForm ai={ai} set={setAi} onChecked={setAiOk} />}
            {step === 2 && <CriteriaEditor criteria={criteria} set={setCriteria} leadTypes={types} setLeadTypes={setTypes} ai={aiOk ? ai : undefined} draft={draft} autoSuggest={aiOk && !initial} />}
          </motion.section>
        </AnimatePresence>
        {error && <div className="mt-6"><Notice tone="error">{error}</Notice></div>}
      </main>
      <footer className="fixed inset-x-0 bottom-0 border-t border-line bg-bg/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <Button variant="quiet" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0} icon={<ArrowLeftIcon size={18} />}>Back</Button>
          <Button onClick={next} busy={saving}>
            {step === 0 ? 'Continue' : step === 1 ? (aiOk ? 'Continue' : 'Skip for now') : 'Start scanning'}
            {step < 2 && <ArrowRightIcon size={18} />}
          </Button>
        </div>
      </footer>
    </div>
  )
}

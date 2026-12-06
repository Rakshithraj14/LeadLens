import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'

const KEY = 'leadlens.intro'
const seen = () => { try { return sessionStorage.getItem(KEY) === '1' } catch { return true } }

/** Brand intro, once per session: viewfinder corners close in on a card, the lead dot lands, the name appears. */
export function Intro() {
  const reduce = useReducedMotion()
  const [show, setShow] = useState(() => !seen() && !reduce)
  useEffect(() => {
    if (!show) return
    try { sessionStorage.setItem(KEY, '1') } catch { /* private mode */ }
    const t = setTimeout(() => setShow(false), 1900)
    return () => clearTimeout(t)
  }, [show])

  const corner = (rot: number, x: number, y: number, i: number) => (
    <motion.path
      key={i}
      d="M0 14V4a4 4 0 0 1 4-4h10"
      stroke="var(--brand-ink)" strokeWidth="5" strokeLinecap="round" fill="none"
      initial={{ x: x * 4.2, y: y * 4.2, rotate: rot, opacity: 0 }}
      animate={{ x, y, rotate: rot, opacity: 1 }}
      transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1], delay: 0.05 * i }}
    />
  )

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="fixed inset-0 z-[100] grid place-items-center bg-brand"
          exit={{ opacity: 0 }} transition={{ duration: 0.35 }}
          onClick={() => setShow(false)}
          aria-hidden
        >
          <div className="flex flex-col items-center gap-6">
            <svg width="180" height="120" viewBox="-90 -60 180 120" overflow="visible">
              {corner(0, -80, -52, 0)}
              {corner(90, 66, -52, 1)}
              {corner(180, 66, 38, 2)}
              {corner(270, -80, 38, 3)}
              <motion.rect x="-56" y="-34" width="112" height="68" rx="8" stroke="var(--brand-ink)" strokeWidth="2.5" fill="none"
                initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 0.4, scale: 1 }} transition={{ delay: 0.55, duration: 0.4 }} />
              <motion.circle cx="22" cy="0" r="11" fill="var(--accent)"
                initial={{ scale: 0 }} animate={{ scale: [0, 1.35, 1] }} transition={{ delay: 0.85, duration: 0.45 }} />
            </svg>
            <motion.span
              className="font-display text-4xl font-extrabold tracking-[-0.02em] text-brand-ink"
              initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.05, duration: 0.4 }}
            >
              LeadLens
            </motion.span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

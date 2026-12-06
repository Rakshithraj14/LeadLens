import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'
import { Mark, Wordmark } from './Logo'
import { Corners } from './kit'

const KEY = 'leadlens.intro'
const seen = () => { try { return sessionStorage.getItem(KEY) === '1' } catch { return true } }
const ease = [0.16, 1, 0.3, 1] as const

/** Brand intro, once per session: the brackets lock on, the aperture turns open, the name wipes in. */
export function Intro() {
  const reduce = useReducedMotion()
  const [show, setShow] = useState(() => !seen() && !reduce)
  useEffect(() => {
    if (!show) return
    try { sessionStorage.setItem(KEY, '1') } catch { /* private mode */ }
    const t = setTimeout(() => setShow(false), 1600)
    return () => clearTimeout(t)
  }, [show])

  return (
    <AnimatePresence>
      {show && (
        <motion.div className="on-dark fixed inset-0 z-[100] grid place-items-center bg-viewfinder" exit={{ opacity: 0 }} transition={{ duration: 0.3 }} onClick={() => setShow(false)} aria-hidden>
          <div className="relative flex flex-col items-center gap-6 px-14 py-12">
            <motion.div className="absolute inset-0" initial={{ scale: 1.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.7, ease }}><Corners className="inset-0" /></motion.div>
            <motion.div initial={{ rotate: -140, scale: 0.4, opacity: 0 }} animate={{ rotate: 0, scale: 1, opacity: 1 }} transition={{ duration: 0.8, delay: 0.15, ease }}><Mark size={104} /></motion.div>
            <motion.div initial={{ clipPath: 'inset(0 100% 0 0)' }} animate={{ clipPath: 'inset(0 0% 0 0)' }} transition={{ duration: 0.55, delay: 0.6, ease }}><Wordmark height={32} /></motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

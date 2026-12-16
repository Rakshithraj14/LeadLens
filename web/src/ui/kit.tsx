import { CircleNotchIcon } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react'
import { useId } from 'react'
import type { Temp } from '../core/lead'

type Variant = 'primary' | 'ghost' | 'quiet' | 'danger'
const VARIANT: Record<Variant, string> = {
  primary: 'bg-accent text-accent-ink hover:brightness-110',
  ghost: 'border border-line bg-surface text-ink hover:bg-sunken',
  quiet: 'text-ink-2 hover:bg-sunken hover:text-ink',
  danger: 'border border-danger/40 text-danger hover:bg-danger/10',
}

export function Button({ variant = 'primary', busy, icon, children, className = '', ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean; icon?: ReactNode }) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || busy}
      aria-busy={busy || undefined}
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 font-bold whitespace-nowrap transition active:scale-[0.98] disabled:opacity-50 ${VARIANT[variant]} ${className}`}
    >
      {busy ? <CircleNotchIcon className="animate-spin" size={20} /> : icon}
      {children}
    </button>
  )
}

/** A link that looks like a button. Opens web pages in a new tab. */
export const LinkButton = ({ variant = 'primary', icon, children, className = '', ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: Variant; icon?: ReactNode }) => (
  <a {...rest} target={rest.href?.startsWith('http') ? '_blank' : undefined} rel="noreferrer"
    className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 font-bold whitespace-nowrap transition active:scale-[0.98] ${VARIANT[variant]} ${className}`}>{icon}{children}</a>
)

export function Field({ label, hint, error, multiline, className = '', ...rest }:
  { label: string; hint?: string; error?: string; multiline?: boolean } & InputHTMLAttributes<HTMLInputElement> & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId()
  const cls = `w-full rounded-xl border bg-surface px-4 py-3 text-ink placeholder:text-ink-3 outline-none transition focus:border-accent ${error ? 'border-danger' : 'border-line'}`
  return (
    <label htmlFor={id} className={`block ${className}`}>
      <span className="mb-1.5 block text-sm font-bold text-ink-2">{label}</span>
      {multiline
        ? <textarea id={id} rows={3} {...rest} className={cls + ' resize-y'} aria-invalid={!!error} aria-describedby={hint || error ? id + 'd' : undefined} />
        : <input id={id} {...rest} className={cls} aria-invalid={!!error} aria-describedby={hint || error ? id + 'd' : undefined} />}
      {(error || hint) && <span id={id + 'd'} className={`prose-text mt-1.5 block text-sm ${error ? 'text-danger' : 'text-ink-3'}`}>{error || hint}</span>}
    </label>
  )
}

/** The logo's corner brackets. They frame whatever is being captured. */
export const Corners = ({ className = 'inset-4' }: { className?: string }) => (
  <span aria-hidden className={`pointer-events-none absolute z-10 ${className}`}>
    {['left-0 top-0 border-l-4 border-t-4 rounded-tl-xl', 'right-0 top-0 border-r-4 border-t-4 rounded-tr-xl', 'right-0 bottom-0 border-r-4 border-b-4 rounded-br-xl', 'left-0 bottom-0 border-l-4 border-b-4 rounded-bl-xl']
      .map((c) => <span key={c} className={`absolute size-8 border-[#1da8f9] ${c}`} />)}
  </span>
)

export const TEMP_VAR: Record<Temp, string> = {
  Hot: 'var(--hot)', Warm: 'var(--warm)', Cold: 'var(--cold)', Unscored: 'var(--ink-3)', 'Needs review': 'var(--review)',
}

export function TempBadge({ temp }: { temp: Temp }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-bold"
      style={{ color: TEMP_VAR[temp], background: `color-mix(in oklab, ${TEMP_VAR[temp]} 14%, transparent)` }}>
      <span className="size-2 rounded-full" style={{ background: TEMP_VAR[temp] }} />
      {temp}
    </span>
  )
}

/** Fit score as a ring. Unscored and unreadable leads show a dashed ring with no number. */
export function FitRing({ fit, temp, size = 52 }: { fit: number; temp: Temp; size?: number }) {
  const r = 22
  const c = 2 * Math.PI * r
  const scored = temp !== 'Unscored' && temp !== 'Needs review'
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}
      role="img" aria-label={scored ? `Fit ${fit} out of 100` : temp}>
      <svg viewBox="0 0 52 52" width={size} height={size} className="-rotate-90">
        <circle cx="26" cy="26" r={r} stroke="var(--line)" strokeWidth="5" fill="none" strokeDasharray={scored ? undefined : '3 5'} />
        {scored && (
          <motion.circle cx="26" cy="26" r={r} stroke={TEMP_VAR[temp]} strokeWidth="5" fill="none" strokeLinecap="round"
            strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - fit / 100) }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }} />
        )}
      </svg>
      <span className="tabular absolute font-display font-extrabold" style={{ fontSize: size * 0.34, color: scored ? 'var(--ink)' : 'var(--ink-3)' }}>
        {scored ? fit : '?'}
      </span>
    </span>
  )
}

export function Segmented<T extends string>({ value, options, onChange, label }:
  { value: T; options: { value: T; label: string; icon?: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-2xl bg-sunken p-1">
      {options.map((o) => (
        <button key={o.value} role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={`relative flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-bold transition ${value === o.value ? 'text-ink' : 'text-ink-3 hover:text-ink-2'}`}>
          {value === o.value && <motion.span layoutId={'seg-' + label} className="absolute inset-0 rounded-xl bg-raised shadow-sm" transition={{ type: 'spring', bounce: 0.2, duration: 0.4 }} />}
          <span className="relative flex items-center gap-1.5">{o.icon}{o.label}</span>
        </button>
      ))}
    </div>
  )
}

/**
 * A titled group of settings. Its children are rows, divided by lines.
 * Inside it the surface colour is the page colour, so fields stand out from the panel they sit on.
 */
export function Panel({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) {
  return (
    <section className="min-w-0">
      {title && <h3 className="font-display text-lg font-extrabold">{title}</h3>}
      {hint && <p className="text-left text-sm text-ink-2">{hint}</p>}
      <div className={`rounded-2xl border border-line bg-surface ${title ? 'mt-3' : ''}`}>
        <div className="divide-y divide-line [--surface:var(--bg)] [&_.prose-text]:text-left [&_p]:text-left">{children}</div>
      </div>
    </section>
  )
}
export const PanelBody = ({ children, className = '' }: { children: ReactNode; className?: string }) => <div className={`grid min-w-0 grid-cols-1 gap-5 p-4 sm:p-5 ${className}`}>{children}</div>

/** One setting: what it is on the left, its control on the right. Stacked on a phone. */
export const Row = ({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) => (
  <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:p-5">
    <div className="min-w-0">
      <p className="text-left font-bold">{title}</p>
      {hint && <p className="text-left text-sm text-ink-2 wrap-anywhere">{hint}</p>}
    </div>
    <div className="shrink-0">{children}</div>
  </div>
)

export function Notice({ tone = 'info', children, action }: { tone?: 'info' | 'error' | 'ok'; children: ReactNode; action?: ReactNode }) {
  const color = tone === 'error' ? 'var(--danger)' : tone === 'ok' ? 'var(--ok)' : 'var(--ink-2)'
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className="flex items-start gap-3 rounded-xl border px-4 py-3 text-sm"
      style={{ borderColor: `color-mix(in oklab, ${color} 35%, transparent)`, background: `color-mix(in oklab, ${color} 8%, transparent)`, color }}>
      <div className="prose-text flex-1 font-medium">{children}</div>
      {action}
    </div>
  )
}

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
export function ago(ms: number, now = Date.now()) {
  const s = Math.round((ms - now) / 1000)
  if (Math.abs(s) < 45) return 'just now'
  const m = Math.round(s / 60)
  if (Math.abs(m) < 60) return rtf.format(m, 'minute')
  const h = Math.round(m / 60)
  if (Math.abs(h) < 24) return rtf.format(h, 'hour')
  return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}
/** The same for a date saved as text. Someone may have typed over it in the sheet, so show it as it is if it is not a date. */
export const since = (s: string) => { const t = Date.parse(s.replace(' ', 'T')); return Number.isNaN(t) ? s : ago(t) }

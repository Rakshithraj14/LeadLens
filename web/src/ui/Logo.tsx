/** LeadLens mark: viewfinder corners framing a card, with the lead as a saffron dot. */
export function Mark({ size = 28, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden className={className}>
      <path d="M3 10V6a3 3 0 0 1 3-3h4M22 3h4a3 3 0 0 1 3 3v4M29 22v4a3 3 0 0 1-3 3h-4M10 29H6a3 3 0 0 1-3-3v-4" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <rect x="8.5" y="11" width="15" height="10" rx="2" stroke="currentColor" strokeWidth="2" opacity=".45" />
      <circle cx="19.5" cy="16" r="3" fill="var(--accent)" />
    </svg>
  )
}

export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <Mark />
      <span className="font-display text-[1.35rem] font-extrabold tracking-[-0.02em]">LeadLens</span>
    </span>
  )
}

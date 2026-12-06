/** The aperture mark on its own dark tile, so it reads the same on light and dark. */
export const Mark = ({ size = 36, className = '' }: { size?: number; className?: string }) => (
  <img src="/logo/mark.webp" width={size} height={size} alt="" className={className} style={{ borderRadius: size * 0.24 }} />
)

/** The logo's lettering as a mask: "Lead" takes the text colour, "Lens" the accent. The split follows the slant of the letters. */
export const Wordmark = ({ height = 18, className = '' }: { height?: number; className?: string }) => (
  <span role="img" aria-label="LeadLens" className={`block ${className}`} style={{
    height, aspectRatio: '480 / 70',
    background: 'linear-gradient(103deg, var(--ink) 51.6%, var(--accent) 51.6%)',
    mask: 'url(/logo/wordmark.webp) center / 100% 100% no-repeat',
  }} />
)

export const Logo = ({ className = '' }: { className?: string }) => (
  <span className={`inline-flex items-center gap-2.5 ${className}`}><Mark /><Wordmark /></span>
)

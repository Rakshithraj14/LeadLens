import { z } from 'zod'

/** The user's own visiting card. Kept on this device, because each person on a team has their own. */
const text = z.string().default('')
export const Card = z.object({
  name: text, title: text, company: text, phone: text, email: text, website: text, linkedin: text, place: text,
  logo: text, // a small data URL
  plate: text, // the colour behind the logo, or '' when it brings its own background
  color: z.string().regex(/^#[0-9a-f]{6}$/i).catch('#1da8f9').default('#1da8f9'),
})
export type Card = z.infer<typeof Card>

const KEY = 'leadlens.card'
export function loadCard(): Card | null {
  try { const r = Card.safeParse(JSON.parse(localStorage.getItem(KEY) ?? 'null')); return r.success ? r.data : null } catch { return null }
}
/** False when the browser would not store it. */
export function storeCard(c: Card) {
  try { localStorage.setItem(KEY, JSON.stringify(c)); return true } catch { return false }
}

const url = (s: string) => (/^https?:\/\//i.test(s) ? s : 'https://' + s)
/** A website as people write it: gpu.net */
export const site = (s: string) => s.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/+$/, '')
/** A full LinkedIn address from a link, "in/surya" or just "surya". */
export const linkedinUrl = (s: string) => (/linkedin\.com/i.test(s) ? url(s.trim()) : 'https://www.linkedin.com/in/' + s.trim().replace(/^[/@]*(in\/)?/i, ''))

/** There is enough here for someone to save. */
export const canShare = (c: Card) => !!c.name.trim() && !!(c.phone.trim() || c.email.trim())

/** The contact itself, so a phone can save it with no internet and without LeadLens. */
export function vcard(c: Card): string {
  const e = (s: string) => s.trim().replace(/[\r\n]+/g, ' ').replace(/([\\,;])/g, '\\$1')
  const words = c.name.trim().split(/\s+/)
  const last = words.length > 1 ? words.pop()! : ''
  const comma = c.place.lastIndexOf(',')
  const [city, country] = comma < 0 ? [c.place, ''] : [c.place.slice(0, comma), c.place.slice(comma + 1)]
  return [
    'BEGIN:VCARD', 'VERSION:3.0',
    `N:${e(last)};${e(words.join(' '))};;;`, `FN:${e(c.name)}`,
    c.company.trim() && `ORG:${e(c.company)}`,
    c.title.trim() && `TITLE:${e(c.title)}`,
    c.phone.trim() && `TEL;TYPE=CELL:${e(c.phone)}`,
    c.email.trim() && `EMAIL:${e(c.email)}`,
    c.website.trim() && `URL:${url(c.website.trim())}`,
    c.linkedin.trim() && `URL:${linkedinUrl(c.linkedin)}`,
    c.place.trim() && `ADR:;;;${e(city)};;;${e(country)}`,
    'END:VCARD',
  ].filter(Boolean).join('\r\n')
}

/* ---------------------------------------------------------------- colours */

type Rgb = [number, number, number]
export const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb
export const hex = (c: number[]) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')

function toHsl([r, g, b]: Rgb): Rgb {
  const [R, G, B] = [r / 255, g / 255, b / 255]
  const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min, l = (max + min) / 2
  if (!d) return [0, 0, l]
  const h = max === R ? ((G - B) / d + 6) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l]
}
function fromHsl(h: number, s: number, l: number) {
  const L = Math.max(0, Math.min(1, l))
  const f = (n: number) => { const k = (n + (h + 360) / 30) % 12; return 255 * (L - s * Math.min(L, 1 - L) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) }
  return hex([f(0), f(8), f(4)])
}

function luminance(c: string) {
  const [r, g, b] = rgb(c).map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }

export const DARK = '#120e0b'

/** Everything the card paints, from one brand colour. Text stays readable and the QR code stays scannable whatever the colour. */
export function paint(color: string) {
  const [h, s, l] = toHsl(rgb(color))
  // A mid-tone is hard to read in both black and white, so move it until one of them works on the whole gradient.
  for (let step = 0; ; step += 0.02) {
    for (const way of luminance(color) > 0.16 ? [1, -1] : [-1, 1]) {
      const at = l + step * way
      const panel = [fromHsl(h, s, at), fromHsl(h + 12, Math.min(1, s * 1.15), at + 0.03), fromHsl(h - 10, s, at - 0.04)]
      const ink = [DARK, '#ffffff'].find((i) => panel.every((p) => contrast(p, i) >= 4.6))
      if (!ink) continue
      let q = Math.max(l, 0.5)
      while (contrast(fromHsl(h, s, q), DARK) < 6.5) q += 0.02
      return { panel, ink, chipText: fromHsl(h, s, q), qr: [0, 0.05, 0.1].map((up) => fromHsl(h + up * 120, s, Math.min(0.95, q + up))) }
    }
  }
}

/** The main colour of a logo and a plate it shows up on, from its pixels (RGBA). */
export function readLogo(px: ArrayLike<number>, width: number): { color: string | null; plate: string } {
  const bins = new Map<number, number[]>()
  let light = 0, seen = 0
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue
    const c: Rgb = [px[i], px[i + 1], px[i + 2]]
    const [h, s, l] = toHsl(c)
    light += l; seen++
    if (s < 0.25 || l < 0.12 || l > 0.92) continue
    const k = Math.round(h / 15) % 24
    const b = bins.get(k) ?? [0, 0, 0, 0]
    bins.set(k, [b[0] + c[0], b[1] + c[1], b[2] + c[2], b[3] + 1])
  }
  const top = [...bins.values()].sort((a, b) => b[3] - a[3])[0]
  const last = px.length - 4
  const corners = [0, (width - 1) * 4, last - (width - 1) * 4, last]
  const solid = corners.every((i) => px[i + 3] > 250)
  return {
    color: top && top[3] > seen * 0.01 ? hex(top.slice(0, 3).map((v) => v / top[3])) : null,
    plate: solid ? '' : seen && light / seen < 0.4 ? '#ffffff' : DARK,
  }
}

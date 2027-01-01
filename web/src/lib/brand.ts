import { isColourful, pickIcons, readLogo, websiteUrl } from '../core/card'

export interface Brand { logo: string; plate: string; color: string | null }

/** Shrink a logo to what the card needs, and read its colour. */
export async function openLogo(file: Blob, min = 1): Promise<Brand> {
  const img = new Image()
  const src = URL.createObjectURL(file)
  try {
    img.src = src
    await img.decode().catch(() => { throw new Error('That file could not be opened. Use a PNG, JPG or SVG logo.') })
    const [w, h] = [img.naturalWidth || 400, img.naturalHeight || 400] // some SVGs have no size of their own
    if (Math.max(w, h) < min && !file.type.includes('svg')) throw new Error('That logo is too small to look sharp.')
    const scale = 400 / Math.max(w, h)
    const k = document.createElement('canvas')
    k.width = Math.max(1, Math.round(w * scale)); k.height = Math.max(1, Math.round(h * scale))
    const g = k.getContext('2d')!
    g.drawImage(img, 0, 0, k.width, k.height)
    return { logo: k.toDataURL('image/png'), ...readLogo(g.getImageData(0, 0, k.width, k.height).data, k.width) }
  } finally { URL.revokeObjectURL(src) }
}

const SHARP = 96 // pixels; a smaller icon looks blurred on the card

/**
 * The logo and colour of a company, from its website. Null when there is no usable logo.
 * Most sites do not let a browser read them from another page. For those, two public services know logos by the website's name:
 * apistemic has proper logos and asks for a visible credit (in Card.tsx), icon.horse has the small icon of nearly every site.
 */
export async function fetchBrand(website: string): Promise<Brand | null> {
  const home = new URL(websiteUrl(website))
  const get = async (url: string) => {
    const r = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000) })
    if (!r.ok || r.headers.get('x-icon-fallback') === 'true') throw new Error('No icon')
    return r
  }
  const icon = async (url: string) => openLogo(await (await get(url)).blob(), SHARP)

  const bare = home.hostname.replace(/^www\./, '')
  // A redirect between the two forms is often blocked even when the page itself is open.
  const page = await Promise.any([`https://${bare}/`, `https://www.${bare}/`].map(async (u) => {
    const r = await get(u)
    return { url: r.url, doc: new DOMParser().parseFromString(await r.text(), 'text/html') }
  })).catch(() => null)
  if (page) {
    const links = [...page.doc.querySelectorAll('link[rel][href]')].map((l) => ({ rel: l.getAttribute('rel')!, href: l.getAttribute('href')!, sizes: l.getAttribute('sizes') ?? '', type: l.getAttribute('type') ?? '' }))
    const theme = page.doc.querySelector('meta[name="theme-color"]')?.getAttribute('content')?.trim() ?? ''
    for (const url of pickIcons(links, page.url)) {
      const found = await icon(url).catch(() => null)
      if (found) return { ...found, color: isColourful(theme) ? theme : found.color }
    }
  }
  for (const url of [`https://logos-api.apistemic.com/domain:${bare}?fallback=404`, `https://icon.horse/icon/${home.hostname}`]) {
    const found = await icon(url).catch(() => null)
    if (found) return found
  }
  return null
}

/** Addresses on cards go out of date, often only in the "www." part. */

export const siteUrl = (s: string) => (/^https?:\/\//i.test(s.trim()) ? s.trim() : 'https://' + s.trim())

/** The same address with "www." removed, or added. */
export function otherSite(url: string): string {
  const u = new URL(url)
  u.hostname = u.hostname.startsWith('www.') ? u.hostname.slice(4) : 'www.' + u.hostname
  return u.href
}

export const searchUrl = (company: string, website: string) => 'https://www.google.com/search?q=' + encodeURIComponent(company ? `${company} official website` : website)

/**
 * Which address to open. `unsure` means neither answered: usually dead, but a few sites refuse this check, so the user may still open it.
 * The whole check stays under 5 seconds, because browsers block a new tab opened later than that after a tap.
 */
export async function findSite(website: string, get: typeof fetch = fetch, ms = 4000): Promise<{ url: string; result: 'ok' | 'other' | 'unsure' }> {
  const url = siteUrl(website)
  let other: string
  try { other = otherSite(url) } catch { return { url, result: 'unsure' } }
  if (url.startsWith('http:')) return { url, result: 'ok' } // a secure page is not allowed to check these
  const signal = AbortSignal.timeout(ms)
  type Answer = 'yes' | 'no' | 'slow'
  const ask = (u: string): Promise<Answer> => get(u, { mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal }).then(() => 'yes', () => (signal.aborted ? 'slow' : 'no'))
  // Both at once: looking up an address that no longer exists can take longer than the time we have.
  const second = ask(other)
  const first = await ask(url)
  if (first === 'yes') return { url, result: 'ok' }
  const b = await second
  if (b === 'yes' || (b === 'slow' && first === 'no')) return { url: other, result: 'other' }
  return { url, result: first === 'slow' ? 'ok' : 'unsure' } // slow is not dead
}

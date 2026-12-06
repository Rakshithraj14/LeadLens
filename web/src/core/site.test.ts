import { expect, it } from 'vitest'
import { findSite } from './site'

const only = (...up: string[]) => (async (u: string) => { if (up.includes(new URL(u).hostname)) return new Response(); throw new TypeError('Failed to fetch') }) as typeof fetch

it('opens the printed address, or the one with or without www', async () => {
  expect(await findSite('www.a.com/x', only('www.a.com', 'a.com'))).toEqual({ url: 'https://www.a.com/x', result: 'ok' })
  expect(await findSite('www.services.global.ntt', only('services.global.ntt'))).toEqual({ url: 'https://services.global.ntt/', result: 'other' })
  expect(await findSite('a.com/x?y=1', only('www.a.com'))).toEqual({ url: 'https://www.a.com/x?y=1', result: 'other' })
})
it('says when it is unsure, and never turns card text into a script', async () => {
  expect((await findSite('www.gone.com', only())).result).toBe('unsure')
  expect((await findSite('not a site', only())).result).toBe('unsure')
  expect((await findSite('javascript:alert(1)', only())).url).toMatch(/^https:/)
})
it('treats a slow site as alive', async () => {
  const slow = (host: string) => ((u: string, o: RequestInit) => new Promise((_, no) => {
    if (new URL(u).hostname !== host) no(new TypeError('Failed to fetch'))
    else o.signal!.addEventListener('abort', () => no(o.signal!.reason))
  })) as unknown as typeof fetch
  expect(await findSite('www.a.com', slow('www.a.com'), 20)).toEqual({ url: 'https://www.a.com', result: 'ok' })
  expect(await findSite('www.a.com', slow('a.com'), 20)).toEqual({ url: 'https://a.com/', result: 'other' })
  // The dead address never answers in time, but the working one does.
  const mixed = ((u: string, o: RequestInit) => (new URL(u).hostname === 'a.com' ? Promise.resolve(new Response()) : slow('www.a.com')(u, o))) as typeof fetch
  expect(await findSite('www.a.com', mixed, 20)).toEqual({ url: 'https://a.com/', result: 'other' })
})

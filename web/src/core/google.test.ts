import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules() })

it('keeps the sign-in after a refresh and never opens a window without a click', async () => {
  const saved = new Map<string, string>()
  const ask = vi.fn()
  const load = async (isActive: boolean) => {
    vi.resetModules()
    vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v), removeItem: (k: string) => saved.delete(k) })
    vi.stubGlobal('navigator', { userActivation: { isActive } })
    vi.stubGlobal('window', { google: { accounts: { oauth2: { initTokenClient: () => {
      const c = { callback: (_: object) => {}, requestAccessToken: (o: object) => { ask(o); c.callback({ access_token: 't', expires_in: 3600, scope: 'x/drive.file' }) } }
      return c
    } } } } })
    const g = await import('./google')
    g.setClientId('id')
    return g
  }
  const first = await load(true)
  await Promise.all([first.signIn(), first.signIn()])
  expect(ask).toHaveBeenCalledTimes(1)

  const refreshed = await load(false)
  expect(refreshed.signedIn()).toBe(true)

  saved.set('leadlens.google', JSON.stringify({ clientId: 'id', token: 't', expires: 1, email: 'a@x.com' }))
  const later = await load(false)
  expect(later.signedIn()).toBe(false)
  await expect(later.signIn()).rejects.toBeInstanceOf(later.SignInNeeded)
  expect(ask).toHaveBeenCalledTimes(1)

  await (await load(true)).signIn()
  expect(ask).toHaveBeenLastCalledWith({ prompt: '', login_hint: 'a@x.com' })
})

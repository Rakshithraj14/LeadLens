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
  expect(ask).toHaveBeenLastCalledWith({ prompt: '', login_hint: 'a@x.com', scope: expect.not.stringContaining('gmail') })
})

it('asks for permission to send email only once automatic emails are allowed, and keeps it on renewal', async () => {
  const saved = new Map<string, string>()
  const ask = vi.fn()
  let give = 'x/drive.file'
  const load = async () => {
    vi.resetModules()
    vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v), removeItem: (k: string) => saved.delete(k) })
    vi.stubGlobal('navigator', { userActivation: { isActive: true } })
    vi.stubGlobal('window', { google: { accounts: { oauth2: { initTokenClient: () => {
      const c = { callback: (_: object) => {}, requestAccessToken: (o: object) => { ask(o); c.callback({ access_token: 't', expires_in: 3600, scope: give }) } }
      return c
    } } } } })
    const g = await import('./google')
    g.setClientId('id')
    return g
  }
  const g = await load()
  await g.signIn()
  expect(g.canSend()).toBe(false)
  expect(await g.allowSending()).toBe(false) // the user left the Gmail box unticked
  expect(ask).toHaveBeenLastCalledWith(expect.objectContaining({ scope: expect.stringContaining('gmail.send') }))
  give = 'x/drive.file https://www.googleapis.com/auth/gmail.send'
  expect(await g.allowSending()).toBe(true)
  const later = await load()
  expect(later.canSend()).toBe(true)
  await later.signIn()
  expect(ask).toHaveBeenLastCalledWith(expect.objectContaining({ scope: expect.stringContaining('gmail.send') }))
})

it('says which API is off and links to it in the right project', async () => {
  const { enableUrl, explain } = await import('./google')
  const body = (name: string) => JSON.stringify({ error: { code: 403, message: `Google ${name} API has not been used in project 123 before or it is disabled. Enable it by visiting https://x then retry.` } })
  expect(explain(403, body('Drive'))).toMatch(/^The Google Drive API is turned off/)
  expect(explain(403, body('Sheets'))).toMatch(/^The Google Sheets API is turned off/)
  expect(explain(403, JSON.stringify({ error: { message: 'Gmail API has not been used in project 123 before or it is disabled.' } }))).toMatch(/^The Gmail API is turned off/)
  expect(explain(404, '{"error":{"message":"File not found"}}')).toBe('Google 404: File not found')
  expect(explain(400, '<html>')).toBe('Google 400: <html>')
  expect(enableUrl('drive', ' 123-abc.apps.googleusercontent.com')).toMatch(/drive\.googleapis\.com\/overview\?project=123$/)
  expect(enableUrl('sheets', '')).toMatch(/sheets\.googleapis\.com\/overview$/)
})

/** Google sign-in (Identity Services token client) and an authorized fetch. Scope is drive.file only. */

const SCOPE = 'https://www.googleapis.com/auth/drive.file openid email profile'
/** Set by whoever hosts LeadLens. Optional: a user can enter their own in Settings instead. */
export const HOST_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? ''

interface TokenResponse { access_token?: string; expires_in?: number; error?: string }
interface TokenClient { requestAccessToken(o?: { prompt?: string }): void; callback: (r: TokenResponse) => void }
declare global {
  interface Window { google?: { accounts: { oauth2: { initTokenClient(o: object): TokenClient; revoke(t: string, cb?: () => void): void } } } }
}

let clientId = HOST_CLIENT_ID
let client: TokenClient | null = null
let failed: (e: Error) => void = () => {} // rejects the sign-in in progress
let token = ''
let expires = 0

function loadScript(): Promise<void> {
  if (window.google?.accounts) return Promise.resolve()
  return new Promise((ok, fail) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.onload = () => ok()
    s.onerror = () => fail(new Error('Could not load Google sign-in. Check your connection.'))
    document.head.appendChild(s)
  })
}

export function setClientId(id: string) {
  if (id === clientId) return
  clientId = id
  client = null
  token = ''
  expires = 0
}

/** Ask Google for a token. `interactive` shows the consent popup; otherwise it tries silently. */
export async function signIn(interactive = true): Promise<string> {
  if (!clientId) throw new Error('Add a Google client ID first.')
  await loadScript()
  return new Promise((ok, fail) => {
    client ??= window.google!.accounts.oauth2.initTokenClient({
      client_id: clientId, scope: SCOPE, callback: () => {},
      error_callback: () => failed(new Error('The Google window was closed or blocked. Try again.')),
    })
    failed = fail
    client.callback = (r) => {
      if (!r.access_token) return fail(new Error(r.error || 'Google sign-in was cancelled.'))
      token = r.access_token
      expires = Date.now() + (r.expires_in ?? 3600) * 1000 - 60_000
      ok(token)
    }
    client.requestAccessToken({ prompt: interactive ? 'consent' : '' })
  })
}

export function signOut() {
  if (token) window.google?.accounts.oauth2.revoke(token)
  token = ''
  expires = 0
}

export const signedIn = () => !!token && Date.now() < expires

/** fetch with the Google token; refreshes once on expiry or 401. */
export async function gfetch(url: string, init: RequestInit = {}): Promise<Response> {
  if (!signedIn()) await signIn(false)
  const go = () => {
    const headers = new Headers(init.headers)
    if (typeof init.body === 'string' && !headers.has('content-type')) headers.set('content-type', 'application/json')
    headers.set('authorization', 'Bearer ' + token)
    return fetch(url, { ...init, headers })
  }
  let res = await go()
  if (res.status === 401) {
    await signIn(false)
    res = await go()
  }
  if (!res.ok) throw new Error(`Google ${res.status}: ${(await res.text()).slice(0, 300)}`)
  return res
}

export async function me(): Promise<{ email: string; name: string; picture: string }> {
  return (await gfetch('https://www.googleapis.com/oauth2/v3/userinfo')).json()
}

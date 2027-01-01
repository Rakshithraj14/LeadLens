import { TryLater } from './later'

/**
 * Google sign-in (Identity Services token client) and an authorized fetch.
 * Scope is drive.file, plus gmail.send once the user allows automatic emails.
 */

const SCOPE = 'https://www.googleapis.com/auth/drive.file openid email profile'
const SEND = 'https://www.googleapis.com/auth/gmail.send'
/** Set by whoever hosts LeadLens. Optional: a user can enter their own in Settings instead. */
export const HOST_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? ''

interface TokenResponse { access_token?: string; expires_in?: number; scope?: string; error?: string }
interface TokenClient { requestAccessToken(o?: { prompt?: string; login_hint?: string; scope?: string }): void; callback: (r: TokenResponse) => void }
declare global {
  interface Window { google?: { accounts: { oauth2: { initTokenClient(o: object): TokenClient } } } }
}

/** Google access ran out and only a click can renew it: browsers block a window the user did not ask for. */
export class SignInNeeded extends TryLater {
  constructor() { super('Your Google sign-in has expired. Continue with Google to keep going.') }
}

let clientId = HOST_CLIENT_ID
let client: TokenClient | null = null
let pending: Promise<string> | null = null // one Google window at a time
let failed: (e: Error) => void = () => {} // rejects the sign-in in progress
let token = ''
let expires = 0
let email = '' // which account to renew, so Google does not ask again
let wantSend = false // the user turned on automatic emails, so keep asking for gmail.send
let granted = '' // the scopes Google gave last time

// The access lasts about an hour and covers only files LeadLens made. Saved so a refresh does not sign the user out.
const KEY = 'leadlens.google'
function remember() {
  try { localStorage.setItem(KEY, JSON.stringify({ clientId, token, expires, email, wantSend, granted })) } catch { /* private mode */ }
}
function restore() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (s?.clientId === clientId) {
      token = String(s.token ?? ''); expires = Number(s.expires) || 0; email = String(s.email ?? '')
      wantSend = !!s.wantSend; granted = String(s.granted ?? '')
    }
  } catch { /* nothing usable saved */ }
}
restore()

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
  token = email = granted = ''
  wantSend = false
  expires = 0
  restore()
}

/** Get a token from Google's window. It asks for permission only the first time, then closes by itself. */
export function signIn(): Promise<string> {
  return (pending ??= ask().finally(() => { pending = null }))
}

async function ask(): Promise<string> {
  if (!clientId) throw new Error('Add a Google client ID first.')
  if (navigator.userActivation?.isActive === false) {
    void loadScript().catch(() => {}) // ready for the click
    throw new SignInNeeded()
  }
  await loadScript()
  return new Promise((ok, fail) => {
    client ??= window.google!.accounts.oauth2.initTokenClient({
      client_id: clientId, scope: scopes(), callback: () => {},
      error_callback: () => failed(new Error('The Google window was closed or blocked. Try again.')),
    })
    failed = fail
    client.callback = (r) => {
      if (!r.access_token) return fail(new Error(r.error || 'Google sign-in was cancelled.'))
      if (r.scope && !r.scope.includes('drive.file')) return fail(new Error('LeadLens needs the Google Drive permission to save leads. Sign in again and tick its box.'))
      token = r.access_token
      granted = r.scope ?? granted
      expires = Date.now() + (r.expires_in ?? 3600) * 1000 - 60_000
      remember()
      ok(token)
    }
    client.requestAccessToken({ prompt: '', scope: scopes(), ...(email && { login_hint: email }) })
  })
}

const scopes = () => (wantSend ? `${SCOPE} ${SEND}` : SCOPE)

/** Whether Google let LeadLens send email for this user. */
export const canSend = () => wantSend && granted.includes(SEND)

/** Make the next sign-in also ask for permission to send email, so the user sees one Google window and not two. */
export function alsoSend() { wantSend = true }

/** Ask Google for permission to send email. Needs a click. Resolves with whether the user allowed it. */
export async function allowSending(): Promise<boolean> {
  wantSend = true
  remember()
  await signIn()
  return canSend()
}

/** Send one message, already in Gmail's raw format, from the signed-in account. */
export async function gmailSend(raw: string): Promise<void> {
  await gfetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', { method: 'POST', body: JSON.stringify({ raw }) })
}

/** The signed-in address, so a sent email can show the sender's name. */
export const account = () => email

/** Drop the saved sign-in without taking LeadLens's permission away. */
export function forget() {
  granted = ''
  token = email = ''
  expires = 0
  try { localStorage.removeItem(KEY) } catch { /* ignore */ }
}

/** Sign this browser out. LeadLens keeps its permission in the Google account, so other devices stay signed in. */
export function signOut() {
  wantSend = false // the next account decides for itself
  forget()
}

const valid = () => !!token && Date.now() < expires
export function signedIn() {
  if (!valid()) restore() // another tab may have renewed it
  return valid()
}

/** Where to turn on an API. A client ID starts with its project's number, so the page opens on the right project. */
export function enableUrl(api: 'drive' | 'sheets' | 'gmail', id: string) {
  const project = id.trim().match(/^(\d+)-/)?.[1]
  return `https://console.cloud.google.com/apis/api/${api}.googleapis.com/overview${project ? '?project=' + project : ''}`
}

/** Google's JSON error as a sentence. */
export function explain(status: number, body: string) {
  let text = body
  try { text = String(JSON.parse(body).error.message) } catch { /* not JSON */ }
  const off = text.match(/((?:Google \w+|Gmail) API) has not been used in project|((?:Google \w+|Gmail) API) .*is disabled/)
  if (off) return `The ${off[1] ?? off[2]} is turned off in your Google project. Turn it on, wait a minute, then try again.`
  return `Google ${status}: ${text.slice(0, 300)}`
}

/** fetch with the Google token; refreshes once on expiry or 401. */
export async function gfetch(url: string, init: RequestInit = {}): Promise<Response> {
  if (!signedIn()) await signIn()
  const go = () => {
    const headers = new Headers(init.headers)
    if (typeof init.body === 'string' && !headers.has('content-type')) headers.set('content-type', 'application/json')
    headers.set('authorization', 'Bearer ' + token)
    return fetch(url, { ...init, headers }).catch(() => { throw new TryLater('Could not reach Google. Check your connection.') })
  }
  let res = await go()
  if (res.status === 401) {
    expires = 0 // Google no longer accepts it
    remember()
    await signIn()
    res = await go()
  }
  if (res.status === 429 || res.status >= 500) throw new TryLater(`Google is busy (${res.status}). Try again in a minute.`)
  if (!res.ok) throw new Error(explain(res.status, await res.text()))
  return res
}

export async function me(): Promise<{ email: string; name: string; picture: string }> {
  const who = await (await gfetch('https://www.googleapis.com/oauth2/v3/userinfo')).json()
  email = who.email ?? ''
  remember()
  return who
}

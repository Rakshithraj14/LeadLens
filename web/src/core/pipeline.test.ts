import { afterEach, describe, expect, it, vi } from 'vitest'
import { AiSettings } from './ai'
import { readAndScore } from './pipeline'
import { DEFAULT_CRITERIA, DEFAULT_LEAD_TYPES, Profile } from './profile'

const profile = Profile.parse({ company: 'Acme', offer: 'x', idealCustomer: 'y', leadTypes: DEFAULT_LEAD_TYPES, criteria: DEFAULT_CRITERIA })
const ai = AiSettings.parse({ preset: 'openai', apiKey: 'k', model: 'm' })
const input = { id: 'S1', by: 'Sam', source: 'photo' as const, image: { b64: 'x', mime: 'image/jpeg' }, photo: 'drive://p' }

/** Fake provider: answers extract calls with `extract`, score calls with `score` (or a status code). */
function fake(extract: unknown, score: unknown | number) {
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
    const isScore = String(init.body).includes('You qualify sales leads')
    const out = isScore ? score : extract
    if (typeof out === 'number') return new Response('err', { status: out })
    return Response.json({ choices: [{ message: { content: JSON.stringify(out) } }] })
  }))
}
afterEach(() => vi.unstubAllGlobals())

describe('readAndScore', () => {
  it('scores every contact and gives each its own id', async () => {
    fake({ contacts: [{ name: 'Ana' }, { name: 'Bo' }] }, { scores: { need: 35, buying_power: 20, size_stage: 15, partner: 15, region: 10, strategic: 5 }, lead_type: 'Customer' })
    const out = await readAndScore(profile, ai, input)
    expect(out.map((l) => [l.id, l.name, l.fit, l.temp])).toEqual([['S1', 'Ana', 100, 'Hot'], ['S1-2', 'Bo', 100, 'Hot']])
    expect(out[0].photo).toBe('drive://p')
  })
  it('keeps an unreadable photo as Needs review', async () => {
    fake({ contacts: [] }, {})
    const [l] = await readAndScore(profile, ai, input)
    expect(l.temp).toBe('Needs review')
    expect(l.photo).toBe('drive://p')
  })
  it('marks failed scoring as Unscored, not Cold', async () => {
    fake({ contacts: [{ name: 'Ana' }] }, 500)
    const [l] = await readAndScore(profile, ai, input)
    expect(l.temp).toBe('Unscored')
    expect(l.name).toBe('Ana')
  })
  it('throws when the AI cannot be reached, so the photo is kept and sent later', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    await expect(readAndScore(profile, ai, input)).rejects.toThrow('NETWORK')
  })
  it('uses the QR code when the photo itself says nothing', async () => {
    fake({ contacts: [] }, { scores: { need: 35 }, lead_type: 'Customer' })
    const [l] = await readAndScore(profile, ai, { ...input, at: 5, qr: 'MECARD:N:Haddad,Mira;EMAIL:m@x.example;;' })
    expect(l).toMatchObject({ id: 'S1', name: 'Mira Haddad', email: 'm@x.example', createdAt: 5 })
    expect(l.temp).not.toBe('Needs review')
  })
  it('keeps a profile link from the QR code when nothing else can be read', async () => {
    fake({ contacts: [] }, {})
    const [l] = await readAndScore(profile, ai, { ...input, qr: 'https://www.linkedin.com/in/mira' })
    expect(l).toMatchObject({ temp: 'Needs review', linkedin: 'https://www.linkedin.com/in/mira' })
  })
  it('reads the card without scoring when the company setup was skipped', async () => {
    fake({ contacts: [{ name: 'Ana' }] }, { scores: { need: 35 } })
    const [l] = await readAndScore({ ...profile, company: '', offer: '', idealCustomer: '' }, ai, input)
    expect(l).toMatchObject({ name: 'Ana', temp: 'Unscored' })
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('throws NO_VISION so the caller can retry with OCR text', async () => {
    fake(400, {})
    await expect(readAndScore(profile, ai, input)).rejects.toThrow('NO_VISION')
  })
})

describe('providers', () => {
  it('uses each preset URL and the model fallback chain', async () => {
    const urls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      urls.push(url)
      return urls.length === 1 ? new Response('gone', { status: 404 }) : Response.json({ choices: [{ message: { content: 'hi' } }] })
    }))
    const { callAI } = await import('./ai')
    const out = await callAI(AiSettings.parse({ preset: 'gpunet', apiKey: 'k' }), 'score', 'p')
    expect(out).toBe('hi')
    expect(urls).toEqual(['https://ai.gpunet.dev/api/v1/chat/completions', 'https://ai.gpunet.dev/api/v1/chat/completions'])
  })
  it('lets Ollama run without a key but needs a model', async () => {
    const { callAI } = await import('./ai')
    await expect(callAI(AiSettings.parse({ preset: 'ollama' }), 'score', 'p')).rejects.toThrow('NO_MODEL')
  })
})

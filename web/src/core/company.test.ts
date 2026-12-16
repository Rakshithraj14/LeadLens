import { afterEach, expect, it, vi } from 'vitest'
import { AiSettings } from './ai'
import { factsFrom, lookUp } from './company'

afterEach(() => vi.unstubAllGlobals())
const facts = { known: true, website: 'https://saltline.example/', offer: 'Freight software.', idealCustomer: 'Shippers.', primary: ['UAE', 'India'], secondary: '' }
const saltline = { company: 'Saltline', website: '', offer: '' }

it('reads the answer, and says when the AI does not know the company', () => {
  expect(factsFrom('Here it is: ' + JSON.stringify(facts))).toEqual({ website: 'saltline.example', offer: 'Freight software.', idealCustomer: 'Shippers.', primary: 'UAE, India', secondary: '', sure: true })
  expect(factsFrom(JSON.stringify({ ...facts, website: 'javascript:alert(1)' }))?.website).toBe('')
  expect(factsFrom('{"known":false}')).toBeNull()
  // A guess is marked, and never brings a website or countries with it.
  expect(factsFrom(JSON.stringify({ ...facts, known: false }))).toEqual({ website: '', offer: 'Freight software.', idealCustomer: 'Shippers.', primary: '', secondary: '', sure: false })
  expect(() => factsFrom('sorry')).toThrow()
  expect(() => factsFrom('{"known":true}')).toThrow()
})

it('searches the web where it can, and asks without it when search is refused', async () => {
  const sent: Record<string, unknown>[] = []
  vi.stubGlobal('fetch', vi.fn(async (_: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)); sent.push(body)
    return body.tools ? new Response('web search is not enabled', { status: 400 }) : Response.json({ content: [{ type: 'text', text: JSON.stringify(facts) }] })
  }))
  const f = await lookUp(AiSettings.parse({ preset: 'anthropic', apiKey: 'k' }), saltline)
  expect(f?.offer).toBe('Freight software.')
  expect(sent.map((b) => !!b.tools)).toEqual([true, false])
})

it('asks providers without search only once', async () => {
  const fetch = vi.fn(async () => Response.json({ choices: [{ message: { content: '{"known":false}' } }] }))
  vi.stubGlobal('fetch', fetch)
  expect(await lookUp(AiSettings.parse({ preset: 'gpunet', apiKey: 'k' }), saltline)).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(1)
})

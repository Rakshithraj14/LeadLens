/// <reference types="node" />
/**
 * Live check against a real AI provider with real card photos.
 * Runs only with LIVE=1, a key in ../.env (API_KEY=...) and photos in ../sample/. Both are git-ignored.
 *   LIVE=1 PRESET=gpunet npx vitest run src/core/live.test.ts
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { AiSettings, callAI, checkAI, listModels } from './ai'
import { emptyLead } from './lead'
import { fillMail } from './mail'
import { personalise, readAndScore } from './pipeline'
import { DEFAULT_CRITERIA, DEFAULT_LEAD_TYPES, Profile } from './profile'

const env = existsSync('../.env') ? readFileSync('../.env', 'utf8') : ''
const key = env.match(/^API_KEY=["']?([^"'\r\n]+)/m)?.[1] ?? ''
const cards = existsSync('../sample') ? readdirSync('../sample').filter((f) => /\.(jpe?g|png)$/i.test(f)) : []
const run = process.env.LIVE === '1' && !!key

const profile = Profile.parse({
  company: 'GPU NET', website: 'gpu.net', event: 'GITEX 2026, Dubai',
  offer: 'On-demand GPU compute for AI training, inference, rendering and HPC at lower cost than big clouds.',
  idealCustomer: 'Companies that process data at scale: AI labs, telecom, fintech, government, research, media.',
  leadTypes: DEFAULT_LEAD_TYPES, criteria: DEFAULT_CRITERIA,
  regions: [{ label: 'UAE', points: 10, places: ['UAE', 'Dubai', '+971'] }, { label: 'GCC and India', points: 8, places: ['India', 'Saudi Arabia', '+91', '+966'] }],
})

describe.runIf(run)('live provider', () => {
  const base = AiSettings.parse({ preset: process.env.PRESET ?? 'gpunet', apiKey: key, model: process.env.MODEL ?? '', scoreModel: process.env.SCORE_MODEL ?? '' })

  it('lists models and reports which can see images', async () => {
    const models = await listModels(base)
    expect(models.length).toBeGreaterThan(0)
    const seen = await Promise.all(models.map(async (m) => {
      try { return [m, (await checkAI({ ...base, model: m, scoreModel: m })).vision ? 'vision' : 'text only'] }
      catch (e) { return [m, 'error: ' + String(e).slice(0, 80)] }
    }))
    console.table(seen)
  }, 180_000)

  it.each(cards)('reads and scores %s', async (file) => {
    const b64 = readFileSync('../sample/' + file).toString('base64')
    const t = Date.now()
    const leads = await readAndScore(profile, base, { id: 'T', by: 'test', source: 'card', image: { b64, mime: 'image/jpeg' }, photo: '' })
    console.log(file, `${((Date.now() - t) / 1000).toFixed(1)}s`, JSON.stringify(leads.map((l) => ({
      name: l.name, title: l.job_title, company: l.company, phone: l.phone, email: l.email, web: l.website, city: l.city_country,
      type: l.lead_type, fit: l.fit, temp: l.temp, scores: l.scores, why: l.why })), null, 1))
    expect(leads[0].temp).not.toBe('Needs review')
    expect(leads[0].name).toBeTruthy()
  }, 180_000)

  it('personalises an email from the notes', async () => {
    const lead = emptyLead({ name: 'Mira Haddad', job_title: 'CTO', company: 'Saltline Logistics', fit: 83, temp: 'Hot', works_on: 'Freight forwarding across the GCC.',
      notes: 'Training delivery-time models, GPU bill too high. Asked for H100 pricing.', pitch: 'Cheaper training than big clouds.' })
    const m = await personalise(profile, base, lead, fillMail(profile.mail.strong, lead, profile, 'Sam'), 'Sam', 'mail')
    const w = await personalise(profile, base, lead, fillMail(profile.mail.chat.strong, lead, profile, 'Sam'), 'Sam', 'chat')
    console.log(m.subject + '\n\n' + m.body + '\n\nWhatsApp: ' + w.body)
    expect(w.subject).toBe('')
    expect(w.body).toMatch(/Mira[^]*Sam/)
    expect(w.body.length).toBeLessThan(600)
    expect(m.body).toMatch(/Mira/)
    expect(m.body).toMatch(/Sam/)
    expect(m.subject + m.body).not.toMatch(/[{}]|\b83\b/)
  }, 120_000)

  it('answers a plain prompt', async () => {
    expect(await callAI(base, 'score', 'Reply with only this JSON: {"ok":true}')).toMatch(/ok/)
  }, 60_000)
})

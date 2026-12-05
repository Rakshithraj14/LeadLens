import { describe, expect, it } from 'vitest'
import { contactsFrom, emptyLead, isDuplicate, matchLeadType, merge, parseJSON, regionScore, safeCell, scoreFrom } from './lead'
import { DEFAULT_CRITERIA, DEFAULT_LEAD_TYPES, Profile } from './profile'
import { scorePrompt } from './prompts'

const profile = Profile.parse({
  company: 'Acme Compute', offer: 'GPU compute', idealCustomer: 'AI companies', leadTypes: DEFAULT_LEAD_TYPES,
  criteria: DEFAULT_CRITERIA,
  regions: [
    { label: 'UAE', points: 10, places: ['UAE', 'Dubai', 'Abu Dhabi', '+971'] },
    { label: 'GCC and India', points: 8, places: ['Saudi Arabia', 'India', '+966', '+91'] },
  ],
})

describe('profile', () => {
  it('rejects criteria that do not add up to 100', () => {
    expect(() => Profile.parse({ ...profile, criteria: DEFAULT_CRITERIA.slice(1) })).toThrow()
  })
})

describe('parseJSON', () => {
  it('handles fences, prose and think blocks', () => {
    expect(parseJSON('```json\n{"a":1}\n```')).toEqual({ a: 1 })
    expect(parseJSON('<think>{"no":1}</think>Sure: {"a":2} done')).toEqual({ a: 2 })
    expect(parseJSON('nope')).toBeNull()
  })
})

describe('contactsFrom', () => {
  it('keeps useful contacts, joins phone2, caps at 6', () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ name: 'P' + i }))
    expect(contactsFrom({ contacts: many })).toHaveLength(6)
    expect(contactsFrom({ contacts: [{ name: '' }, null] })).toEqual([])
    expect(contactsFrom({ name: 'Ana', phone: '+1 2', phone2: '+1 3' })[0].phone).toBe('+1 2 / +1 3')
  })
})

describe('regionScore', () => {
  it('matches text first, then phone code, else null', () => {
    expect(regionScore({ city_country: 'Dubai, UAE', phone: '' }, profile.regions, 2)).toBe(10)
    expect(regionScore({ city_country: '', phone: '+91 98765 43210' }, profile.regions, 2)).toBe(8)
    expect(regionScore({ city_country: '', phone: '+44 20 7946 0000' }, profile.regions, 2)).toBe(2)
    expect(regionScore({ city_country: 'Indiana, USA', phone: '' }, profile.regions, 2)).toBeNull()
    expect(regionScore({ city_country: '', phone: '050 123 4567' }, profile.regions, 2)).toBeNull()
  })
})

describe('scoreFrom', () => {
  it('clamps, sums, matches loose keys, and applies the region rule', () => {
    const s = scoreFrom(
      { scores: { Need: 99, 'buying power': '18/20', size_stage: { score: 12 }, partner: 3, region: 1, strategic: 2 }, lead_type: 'customer', next_step: 'Call' },
      { city_country: 'Abu Dhabi', phone: '' }, profile,
    )
    expect(s.scores).toEqual({ need: 35, buying_power: 18, size_stage: 12, partner: 3, region: 10, strategic: 2 })
    expect(s.fit).toBe(80)
    expect(s.temp).toBe('Hot')
    expect(s.lead_type).toBe('Customer')
    expect(s.pitch).toBe('Next: Call')
    expect(s.reasoning).toContain('Region scored by rule')
  })
  it('throws on unreadable replies', () => {
    expect(() => scoreFrom(null, { city_country: '', phone: '' }, profile)).toThrow('SCORE_UNREADABLE')
  })
})

describe('matchLeadType', () => {
  it('falls back to Not relevant', () => {
    expect(matchLeadType('a supplier', DEFAULT_LEAD_TYPES)).toBe('Supplier')
    expect(matchLeadType('alien', DEFAULT_LEAD_TYPES)).toBe('Not relevant')
  })
})

describe('duplicates and merge', () => {
  const old = emptyLead({ name: 'Ana', email: 'ana@x.com', phone: '+971 50 123 4567', fit: 80, temp: 'Hot', notes: 'met at booth' })
  it('detects by email or last 9 phone digits', () => {
    expect(isDuplicate(emptyLead({ email: 'ANA@x.com ' }), old)).toBe(true)
    expect(isDuplicate(emptyLead({ phone: '050 123 4567' }), old)).toBe(true)
    expect(isDuplicate(emptyLead({ phone: '123' }), old)).toBe(false)
  })
  it('takes the newest score, but not a failed one', () => {
    const lower = merge(old, emptyLead({ company: 'X', fit: 40, temp: 'Cold', by: 'Sam' }), '6 Dec')
    expect(lower.fit).toBe(40)
    expect(lower.company).toBe('X')
    expect(lower.notes).toBe('met at booth | Scanned again by Sam on 6 Dec')
    expect(merge(old, emptyLead({ temp: 'Unscored' }), '6 Dec').fit).toBe(80)
  })
})

describe('safeCell', () => {
  it('escapes formulas', () => {
    expect(safeCell('=HYPERLINK("x")')).toBe('\'=HYPERLINK("x")')
    expect(safeCell('+971 50')).toBe("'+971 50")
    expect(safeCell(5)).toBe(5)
  })
})

describe('scorePrompt', () => {
  it('lists every criterion and lead type', () => {
    const p = scorePrompt(profile, { name: 'Ana' })
    for (const c of profile.criteria) expect(p).toContain(`- ${c.key} (0-${c.max})`)
    expect(p).toContain('"Investor"')
  })
})

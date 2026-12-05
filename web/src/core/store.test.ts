import { describe, expect, it } from 'vitest'
import { emptyLead } from './lead'
import { DEFAULT_CRITERIA, DEFAULT_LEAD_TYPES, Profile } from './profile'
import { COLUMNS, fromRow, toRow } from './store'

const profile = Profile.parse({ company: 'A', offer: 'x', idealCustomer: 'y', leadTypes: DEFAULT_LEAD_TYPES, criteria: DEFAULT_CRITERIA })

describe('sheet rows', () => {
  it('round-trips a lead, even when the user reordered and added columns', () => {
    const header = [...COLUMNS.map((c) => c[1])].reverse()
    header.splice(3, 0, 'My own column')
    const l = emptyLead({ name: 'Ana', phone: '+971 50 123 4567', fit: 72, temp: 'Warm', scores: { need: 30, region: 10 }, createdAt: Date.parse('2026-12-06T14:05:00') })
    const row = toRow(l, header, profile)
    expect(row[header.indexOf('My own column')]).toBe('')
    expect(row[header.indexOf('WhatsApp')]).toBe('https://wa.me/971501234567')
    expect(row[header.indexOf('Score breakdown')]).toContain('Region 10/10')
    const back = fromRow(row, header)
    expect(back).toEqual(l)
  })
})

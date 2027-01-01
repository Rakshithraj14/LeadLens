import { expect, it } from 'vitest'
import { NO_EVENT, NO_FILTERS, inUse, matches, type Filters } from './filter'
import { emptyLead } from './lead'

const now = +new Date(2026, 11, 16, 9)
const at = (d: number, h = 12) => +new Date(2026, 11, d, h)
const leads = [
  emptyLead({ id: 'a', createdAt: at(16, 0), name: 'Mira Haddad', company: 'Saltline Logistics', email: 'mira@saltline.example', job_title: 'CTO', city_country: 'Dubai, UAE', event: 'GITEX; Summit', by: 'Asha', emailed: '2026-12-16 08:00' }),
  emptyLead({ id: 'b', createdAt: at(10), name: 'Rohan Mehta', company: 'Cobaltware', event: 'GITEX', by: 'Ravi' }),
  emptyLead({ id: 'c', createdAt: at(9, 23), name: 'Mira Sen', email: 'not an address', messaged: '2026-12-10 08:00' }),
]
const ids = (f: Partial<Filters>) => leads.filter((l) => matches(l, { ...NO_FILTERS, ...f }, now)).map((l) => l.id).join('')

it('narrows leads by every filter, and all of them together', () => {
  expect(ids({})).toBe('abc')
  expect([ids({ date: 'today' }), ids({ date: 'week' }), ids({ date: 'month' })]).toEqual(['a', 'ab', 'abc'])
  expect([ids({ date: 'range' }), ids({ date: 'range', from: '2026-12-10' }), ids({ date: 'range', to: '2026-12-10' })]).toEqual(['abc', 'ab', 'bc'])
  expect([ids({ date: 'range', from: '2026-12-10', to: '2026-12-10' }), ids({ date: 'range', from: '2026-12-10', to: '2026-12-09' })]).toEqual(['b', 'bc'])
  expect([ids({ event: 'gitex' }), ids({ event: 'Summit' }), ids({ event: NO_EVENT })]).toEqual(['ab', 'a', 'c'])
  expect([ids({ contact: 'done' }), ids({ contact: 'todo' }), ids({ contact: 'nomail' })]).toEqual(['ac', 'b', 'bc'])
  expect([ids({ name: ' MIRA ' }), ids({ name: 'haddad mira' }), ids({ company: 'cobalt' }), ids({ email: '@salt' }), ids({ job: 'cto' }), ids({ place: 'dubai' }), ids({ by: 'Ravi' })])
    .toEqual(['ac', 'a', 'b', 'a', 'a', 'a', 'b'])
  expect(ids({ name: 'mira', contact: 'nomail' })).toBe('c')
})

it('lists the filters in use, and removing each one clears it', () => {
  let f: Filters = { ...NO_FILTERS, date: 'range', from: '2026-12-10', name: 'mira', event: NO_EVENT }
  expect(inUse({ ...NO_FILTERS, date: 'range', name: ' ' }, now)).toEqual([])
  expect(inUse(f, now).map((x) => x.key)).toEqual(['date', 'event', 'name'])
  for (const x of inUse(f, now)) f = { ...f, ...x.off }
  expect(f).toEqual(NO_FILTERS)
})

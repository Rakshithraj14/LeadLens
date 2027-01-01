import { expect, it } from 'vitest'
import { addEvents, cleanName, currentEvent, eventError, lastEvent, putEvent, shouldAsk, tabTitle, viewFormula } from './events'

const gitex = { name: 'GITEX', start: '2026-10-12', end: '2026-10-16' }
const summit = { name: 'Summit', start: '2026-10-15', end: '2026-10-17' }
const all = [gitex, summit]

it('uses the running event, asks when there is none, and stays quiet for the day after a skip', () => {
  const at = (day: string, pick: Parameters<typeof currentEvent>[2] = null) => [currentEvent(all, day, pick)?.name, shouldAsk(all, day, pick)]
  expect(at('2026-10-12')).toEqual(['GITEX', false])
  expect(at('2026-10-16')).toEqual(['Summit', false])
  expect(at('2026-10-11')).toEqual([undefined, true])
  expect(at('2026-10-18')).toEqual([undefined, true])
  // A choice holds while its event runs, and for that one day outside it.
  expect(at('2026-10-16', { name: 'gitex', day: '2026-10-15' })).toEqual(['GITEX', false])
  expect(at('2026-10-17', { name: 'GITEX', day: '2026-10-15' })).toEqual(['Summit', false])
  expect(at('2026-10-11', { name: 'GITEX', day: '2026-10-11' })).toEqual(['GITEX', false])
  expect(at('2026-10-18', { name: '', day: '2026-10-18' })).toEqual([undefined, false])
  expect(at('2026-10-19', { name: '', day: '2026-10-18' })).toEqual([undefined, true])
  expect(at('2026-10-12', { name: 'Removed', day: '2026-10-12' })).toEqual(['GITEX', false])
})

it('keeps one event per name and checks the days', () => {
  expect(putEvent(all, { ...gitex, name: ' gitex ', end: '2026-10-20' })).toEqual([summit, { ...gitex, name: 'gitex', end: '2026-10-20' }])
  expect(putEvent(all, { ...gitex, name: 'GITEX Dubai' }, 'GITEX').map((e) => e.name)).toEqual(['Summit', 'GITEX Dubai'])
  expect(cleanName(' A;  B ')).toBe('A, B')
  expect(eventError(gitex)).toBe('')
  expect(eventError(gitex, '2026-10-17')).toMatch(/already passed/)
  expect(eventError({ ...gitex, end: '2026-10-01' })).toMatch(/before the first/)
})

it('lists the events on a lead, and points a tab at the right column', () => {
  expect(addEvents('', 'A')).toBe('A')
  expect(addEvents('A; B', 'a')).toBe('A; B')
  expect(lastEvent('A; B')).toBe('B')
  expect(tabTitle("'Expo: 10/26'")).toBe('Expo 10 26')
  expect(tabTitle('LEADS')).toBe('LEADS event')
  const header = [...Array.from({ length: 27 }, (_, i) => 'c' + i), 'Event']
  expect(viewFormula('A "B"', header)).toBe('=FILTER(Leads!A:AB;ISNUMBER(FIND("; A ""B"";";"; "&Leads!AB:AB&";"))+(ROW(Leads!A:A)=1))')
})

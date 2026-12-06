import { describe, expect, it } from 'vitest'
import { fillMail, gmailLink, mailError, mailFrom, mailTo, mailtoLink, pickMail } from './mail'
import { DEFAULT_MAIL } from './profile'

const p = { company: 'Bean & Co', event: 'Expo' }

describe('follow-up emails', () => {
  it('picks by score, and never treats an unscored lead as a strong fit', () => {
    expect(pickMail({ fit: 75, temp: 'Hot' }, DEFAULT_MAIL)).toBe('strong')
    expect(pickMail({ fit: 74, temp: 'Warm' }, DEFAULT_MAIL)).toBe('thanks')
    expect(pickMail({ fit: 0, temp: 'Unscored' }, { ...DEFAULT_MAIL, from: 0 })).toBe('thanks')
  })
  it('fills details and words around missing ones', () => {
    for (const t of [DEFAULT_MAIL.thanks, DEFAULT_MAIL.strong]) {
      const full = fillMail(t, { name: 'Mira', company: 'Saltline' }, p, 'Sam')
      expect(full.body).toContain('Dear Mira,')
      expect(full.body).toMatch(/at Expo/)
      expect(full.body).toMatch(/Sam\nBean & Co$/)
      const bare = fillMail(t, { name: '', company: '' }, { ...p, event: '' }, '')
      expect(bare.subject + bare.body).not.toMatch(/[{}]| at [.,]| {2}/)
      expect(bare.body).toMatch(/regards,\nBean & Co$/)
    }
  })
  it('does not expand tags that come from a card', () => {
    expect(fillMail({ subject: 's', body: '{name}' }, { name: '{my_name}', company: '' }, p, 'Sam').body).toBe('{my_name}')
  })
  it('keeps card text from adding recipients', () => {
    expect(mailTo('a@x.com?bcc=evil@y.com')).toBe('a@x.com')
    expect(mailTo('a@x.com / b@x.com')).toBe('a@x.com')
    expect(mailTo('not an address')).toBe('')
    const m = { subject: 'A & B', body: 'one\ntwo?&cc=z' }
    const g = new URL(gmailLink('a@x.com', m))
    expect([...g.searchParams.keys()]).toEqual(['view', 'fs', 'to', 'su', 'body'])
    expect(g.searchParams.get('body')).toBe(m.body)
    expect(mailtoLink('a@x.com', m)).toBe('mailto:a@x.com?subject=A%20%26%20B&body=one%0D%0Atwo%3F%26cc%3Dz')
  })
  it('explains bad settings and bad AI replies', () => {
    expect(mailError(DEFAULT_MAIL)).toBe('')
    expect(mailError({ ...DEFAULT_MAIL, from: 101 })).toMatch(/0 to 100/)
    expect(mailError({ ...DEFAULT_MAIL, thanks: { subject: 'Hi {nmae}', body: 'x' } })).toMatch(/\{nmae\}/)
    expect(mailFrom('```json\n{"subject":"Hi","body":"a\\nb"}\n```')).toEqual({ subject: 'Hi', body: 'a\nb' })
    expect(() => mailFrom('Sure!')).toThrow()
  })
})

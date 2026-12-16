import { describe, expect, it } from 'vitest'
import { inviteUrl, readInvite } from './link'
import { chatLink, fillMail, gmailLink, mailError, mailFrom, mailTo, mailtoLink, pickMail } from './mail'
import { DEFAULT_MAIL, MailSettings } from './profile'

const p = { company: 'Bean & Co' }

describe('follow-up emails', () => {
  it('picks by badge, and never treats an unscored lead as hot', () => {
    expect((['Hot', 'Warm', 'Cold', 'Unscored', 'Needs review'] as const).map((temp) => pickMail({ temp }))).toEqual(['strong', 'warm', 'thanks', 'thanks', 'thanks'])
  })
  it('gives settings saved with two messages a warm one, keeping wording the user wrote', () => {
    const { warm: _, chat: { warm: __, ...chat }, ...old } = DEFAULT_MAIL
    expect(MailSettings.parse({ ...old, chat })).toEqual(DEFAULT_MAIL)
    const mine = { subject: 'Danke', body: 'Hallo {name}' }
    expect(MailSettings.parse({ ...old, chat, thanks: mine }).warm).toEqual(mine)
  })
  it('fills details and words around missing ones', () => {
    for (const t of [DEFAULT_MAIL.thanks, DEFAULT_MAIL.warm, DEFAULT_MAIL.strong]) {
      const full = fillMail(t, { name: 'Mira', company: 'Saltline', event: 'Old Fair; Expo' }, p, 'Sam')
      expect(full.body).toContain('Dear Mira,')
      expect(full.body).toMatch(/at Expo/)
      expect(full.body).toMatch(/Sam\nBean & Co$/)
      const bare = fillMail(t, { name: '', company: '', event: '' }, p, '')
      expect(bare.subject + bare.body).not.toMatch(/[{}]| at [.,]| {2}/)
      expect(bare.body).toMatch(/regards,\nBean & Co$/)
    }
  })
  it('does not expand tags that come from a card', () => {
    expect(fillMail({ subject: 's', body: '{name}' }, { name: '{my_name}', company: '', event: '' }, p, 'Sam').body).toBe('{my_name}')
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
  it('writes WhatsApp messages with and without the details', () => {
    for (const t of Object.values(DEFAULT_MAIL.chat)) {
      expect(fillMail(t, { name: 'Mira', company: 'Saltline', event: 'Old Fair; Expo' }, p, 'Sam').body).toMatch(/^Hello Mira, this is Sam from Bean & Co\. Thank you for meeting with us at Expo\./)
      expect(fillMail(t, { name: '', company: '', event: '' }, p, '').body).toMatch(/this is Bean & Co\. Thank you for meeting with us\./)
    }
    expect(chatLink('+971 50 418 2290 / +971 4 1', { subject: '', body: 'a & b' })).toBe('https://wa.me/971504182290?text=a%20%26%20b')
    expect(chatLink('', { subject: '', body: 'x' })).toBe('https://wa.me/?text=x')
    expect(mailFrom('{"body":"hi"}', 'chat')).toEqual({ subject: '', body: 'hi' })
    const { chat: _, ...old } = DEFAULT_MAIL // saved before WhatsApp messages existed
    expect(MailSettings.parse(old).chat).toEqual(DEFAULT_MAIL.chat)
  })
  it('reads only invites to a Google script that carry a key', () => {
    const link = 'https://script.google.com/macros/s/abc/exec#k1'
    expect(readInvite(new URL(inviteUrl('https://x.app/', link)).hash)).toBe(link)
    for (const bad of ['https://evil.example/macros/s/abc/exec#k', 'https://script.google.com/macros/s/abc/exec', 'javascript:alert(1)']) expect(readInvite('#join=' + encodeURIComponent(bad))).toBe('')
    expect(readInvite('#join=%E0%A4%A')).toBe('')
    expect(readInvite('')).toBe('')
  })
  it('explains bad settings and bad AI replies', () => {
    expect(mailError(DEFAULT_MAIL)).toBe('')
    expect(mailError({ ...DEFAULT_MAIL, warm: { subject: '', body: 'Hi' } })).toMatch(/all three/)
    expect(mailError({ ...DEFAULT_MAIL, thanks: { subject: 'Hi {nmae}', body: 'x' } })).toMatch(/\{nmae\}/)
    expect(mailFrom('```json\n{"subject":"Hi","body":"a\\nb"}\n```')).toEqual({ subject: 'Hi', body: 'a\nb' })
    expect(() => mailFrom('Sure!')).toThrow()
  })
})

import { expect, it } from 'vitest'
import { qrContact, withQr } from './qr'

it('reads a vCard, with the mobile number first', () => {
  const c = qrContact('BEGIN:VCARD\r\nVERSION:3.0\r\nN:Haddad;Mira;;;\r\nFN:Mira Haddad\r\nORG:Saltline\\, LLC;Ops\r\nTITLE:Chief Technology\r\n  Officer\r\nTEL;TYPE=WORK,VOICE:+971 4 111 2222\r\nitem1.TEL;TYPE=CELL:+971 50 418 2290\r\nTEL;TYPE=FAX:+971 4 999 9999\r\nEMAIL;TYPE=INTERNET:mira@saltline.example\r\nURL:https://saltline.example\r\nADR;TYPE=WORK:;;1 Main St;Dubai;;;UAE\r\nEND:VCARD')
  expect(c).toMatchObject({ name: 'Mira Haddad', company: 'Saltline, LLC', job_title: 'Chief Technology Officer', phone: '+971 50 418 2290 / +971 4 111 2222', email: 'mira@saltline.example', website: 'https://saltline.example', city_country: 'Dubai, UAE' })
})
it('reads MECARD and contact links, and leaves other codes to the AI', () => {
  expect(qrContact('MECARD:N:Haddad,Mira;TEL:+971504182290;EMAIL:m@x.example;;')).toMatchObject({ name: 'Mira Haddad', phone: '+971504182290', email: 'm@x.example' })
  expect(qrContact('https://www.linkedin.com/in/mira')).toEqual({ linkedin: 'https://www.linkedin.com/in/mira' })
  expect(qrContact('https://wa.me/971504182290')?.phone).toBe('+971504182290')
  for (const t of ['https://event.example/badge/123', 'ABC-123', '', undefined]) expect(qrContact(t)).toBeNull()
})
it('corrects what the AI read, but only for the same person', () => {
  const qr = qrContact('MECARD:N:Haddad,Mira;TEL:+971504182290;EMAIL:mira@x.example;;')
  expect(withQr([{ name: 'Mira Haddad', email: 'rnira@x.example', phone: '+971 50 418 2299', company: 'Saltline' }], qr)[0])
    .toMatchObject({ name: 'Mira Haddad', email: 'mira@x.example', phone: '+971504182290', company: 'Saltline' })
  expect(withQr([{ name: 'Mira Haddad', phone: '+971 50 418 2290 / +971 4 1' }], qr)[0].phone).toBe('+971 50 418 2290 / +971 4 1')
  expect(withQr([{ name: 'Bo Chen', email: 'bo@y.example' }], qr)).toEqual([{ name: 'Bo Chen', email: 'bo@y.example' }])
  expect(withQr([], qr)).toEqual([qr])
  expect(withQr([], { linkedin: 'https://www.linkedin.com/in/mira' })).toEqual([])
})

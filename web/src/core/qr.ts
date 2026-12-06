import { contactsFrom, digits, type Lead } from './lead'

const plain = (s: string) => s.replace(/\\n/gi, ' ').replace(/\\([,;:\\])/g, '$1').trim()
const parts = (s: string) => s.split(/(?<!\\);/).map(plain)

/** The contact in a QR code: vCard, MECARD, or a LinkedIn, WhatsApp, email or phone link. Null for anything else. */
export function qrContact(text = ''): Partial<Lead> | null {
  const t = text.trim()
  const c: Record<string, string> = {}
  const tel: { n: string; mobile: boolean }[] = []
  if (/^BEGIN:VCARD/i.test(t)) {
    for (const line of t.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
      const m = line.match(/^(?:[\w-]+\.)?([A-Z]+)((?:;[^:]*)?):(.*)$/i)
      if (!m || /QUOTED-PRINTABLE|BASE64/i.test(m[2])) continue // the AI still gets the raw text
      const [, key, params, v] = m
      switch (key.toUpperCase()) {
        case 'FN': c.name = plain(v); break
        case 'N': c.name ||= [parts(v)[1], parts(v)[0]].filter(Boolean).join(' '); break
        case 'ORG': c.company ||= parts(v)[0]; break
        case 'TITLE': c.job_title ||= plain(v); break
        case 'EMAIL': c.email ||= plain(v); break
        case 'URL': c[/linkedin\.com/i.test(v) ? 'linkedin' : 'website'] ||= plain(v); break
        case 'ADR': { const a = parts(v); c.city_country ||= [a[3], a[6]].filter(Boolean).join(', '); break }
        case 'TEL': if (!/FAX/i.test(params)) tel.push({ n: plain(v).replace(/^tel:/i, ''), mobile: /CELL|MOBILE/i.test(params) })
      }
    }
  } else if (/^MECARD:/i.test(t)) {
    for (const f of t.slice(7).split(/(?<!\\);/)) {
      const at = f.indexOf(':'), k = f.slice(0, at).toUpperCase(), v = plain(f.slice(at + 1))
      if (k === 'N') c.name = v.includes(',') ? v.split(',').map((x) => x.trim()).reverse().join(' ') : v
      else if (k === 'TEL') tel.push({ n: v, mobile: false })
      else if (k === 'EMAIL') c.email ||= v
      else if (k === 'ORG') c.company ||= v
      else if (k === 'URL') c.website ||= v
    }
  } else if (/^https?:\/\/([\w-]+\.)?linkedin\.com\/in\//i.test(t)) return { linkedin: t }
  else if (/^https?:\/\/wa\.me\/\d{8,}/i.test(t)) tel.push({ n: '+' + t.match(/wa\.me\/(\d+)/i)![1], mobile: true })
  else if (/^tel:/i.test(t)) tel.push({ n: t.slice(4), mobile: true })
  else if (/^mailto:/i.test(t)) c.email = t.slice(7).split('?')[0]
  else return null
  tel.sort((a, b) => Number(b.mobile) - Number(a.mobile)) // the first number is used for WhatsApp
  return contactsFrom({ contacts: [{ ...c, phone: tel[0]?.n, phone2: tel[1]?.n }] })[0] ?? null
}

const words = (s = '') => s.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 1)

/** Use the QR code's exact details to complete and correct what the AI read from the photo. */
export function withQr(contacts: Partial<Lead>[], qr: Partial<Lead> | null): Partial<Lead>[] {
  if (!qr) return contacts
  if (!contacts.length) return qr.name || qr.company || qr.email || qr.phone ? [qr] : []
  const same = (c: Partial<Lead>) => (!!qr.email && c.email?.toLowerCase() === qr.email.toLowerCase()) || words(qr.name).some((w) => words(c.name).includes(w))
  const i = contacts.findIndex(same)
  const at = i >= 0 ? i : contacts.length === 1 && (!qr.name || !contacts[0].name) ? 0 : -1
  if (at < 0) return contacts
  return contacts.map((c, j) => {
    if (j !== at) return c
    const m = { ...qr, ...Object.fromEntries(Object.entries(c).filter(([, v]) => v)) } as Partial<Lead>
    if (qr.email) m.email = qr.email
    if (qr.phone && !digits(c.phone).includes(digits(qr.phone.split('/')[0]).slice(-8))) m.phone = qr.phone
    return m
  })
}

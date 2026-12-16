import jsQR from 'jsqr'
import { encode } from 'uqr'
import { expect, it } from 'vitest'
import { Card, DARK, contrast, paint, readLogo, rgb, vcard } from './card'
import { qrContact } from './qr'

const card = Card.parse({ name: 'Surya Dev Rao', title: 'CTO; Platform', company: 'Saltline, LLC', phone: '+971 50 418 2290', email: 'surya@saltline.example', website: 'saltline.example', linkedin: 'in/surya', place: 'Dubai, UAE' })

it('puts the whole contact in the code, readable by our own scanner in any brand colour', () => {
  for (const color of ['#ff7a1a', '#0b1f4d', '#777777', '#ffe600', '#c2185b']) {
    const { data, size } = encode(vcard(card), { ecc: 'L', border: 4 })
    const px = new Uint8ClampedArray((size * 4) ** 2 * 4)
    const tones = paint(color).qr
    for (let y = 0; y < size * 4; y++) for (let x = 0; x < size * 4; x++) {
      const on = data[y >> 2][x >> 2]
      px.set([...rgb(on ? DARK : tones[((x >> 2) * 7 + (y >> 2) * 3) % 3]), 255], (y * size * 4 + x) * 4)
    }
    expect(qrContact(jsQR(px, size * 4, size * 4)?.data)).toMatchObject({
      name: 'Surya Dev Rao', job_title: 'CTO; Platform', company: 'Saltline, LLC', phone: '+971 50 418 2290', email: 'surya@saltline.example',
      website: 'https://saltline.example', linkedin: 'https://www.linkedin.com/in/surya', city_country: 'Dubai, UAE',
    })
  }
})

it('keeps the text readable on every brand colour', () => {
  for (let i = 0; i < 4096; i += 7) {
    const c = '#' + [...i.toString(16).padStart(3, '0')].map((x) => x + x).join('')
    const p = paint(c)
    for (const bg of p.panel) expect(contrast(bg, p.ink), c).toBeGreaterThanOrEqual(4.5)
    expect(contrast(p.chipText, DARK), c).toBeGreaterThanOrEqual(4.5)
  }
})

it('finds the brand colour in a logo, and a plate it shows up on', () => {
  const px = (...c: number[][]) => c.flat()
  expect(readLogo(px([0, 0, 0, 0], [255, 120, 20, 255], [255, 120, 20, 255], [0, 0, 0, 0]), 2)).toEqual({ color: '#ff7814', plate: DARK })
  expect(readLogo(px([0, 0, 0, 0], [10, 10, 10, 255], [10, 10, 10, 255], [0, 0, 0, 0]), 2)).toEqual({ color: null, plate: '#ffffff' })
  expect(readLogo(px([250, 250, 250, 255], [0, 80, 200, 255], [250, 250, 250, 255], [250, 250, 250, 255]), 1).plate).toBe('')
})

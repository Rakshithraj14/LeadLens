import jsQR from 'jsqr'
import { encode } from 'uqr'
import { expect, it } from 'vitest'
import { DARK, NEUTRAL, contrast, isColourful, paint, pickIcons, readLogo, rgb, websiteUrl } from './card'

it('opens the company website from the code, in any brand colour', () => {
  for (const color of ['#ff7a1a', '#0b1f4d', '#777777', '#ffe600', '#c2185b', NEUTRAL]) {
    const { data, size } = encode(websiteUrl('www.saltline.example'), { ecc: 'M', border: 4 })
    const px = new Uint8ClampedArray((size * 4) ** 2 * 4)
    const tones = paint(color).qr
    for (let y = 0; y < size * 4; y++) for (let x = 0; x < size * 4; x++) {
      const on = data[y >> 2][x >> 2]
      px.set([...rgb(on ? DARK : tones[((x >> 2) * 7 + (y >> 2) * 3) % 3]), 255], (y * size * 4 + x) * 4)
    }
    expect(jsQR(px, size * 4, size * 4)?.data).toBe('https://www.saltline.example/')
  }
  for (const bad of ['', '  ', 'saltline', 'a b.example', 'javascript:alert(1)']) expect(websiteUrl(bad), bad).toBe('')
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
  // Four colours, none of them in the lead. A gradient is still one colour.
  expect(readLogo(px([242, 80, 34, 255], [127, 186, 0, 255], [0, 164, 239, 255], [255, 185, 0, 255]), 2).color).toBe(null)
  expect(readLogo(px([255, 90, 0, 255], [255, 120, 0, 255], [255, 150, 0, 255], [255, 120, 0, 255]), 2).color).not.toBe(null)
  expect(readLogo(px([250, 250, 250, 255], [0, 80, 200, 255], [250, 250, 250, 255], [250, 250, 250, 255]), 1).plate).toBe('')
})

it('picks the sharpest icons of a page, and ignores a theme colour that is not a brand colour', () => {
  const l = (rel: string, href: string, sizes = '', type = '') => ({ rel, href, sizes, type })
  expect(pickIcons([l('stylesheet', 'a.css'), l('shortcut icon', 'favicon.ico', 'any'), l('icon', './icon-192.png', '192x192'), l('apple-touch-icon', '/touch.png'), l('mask-icon', 'm.svg'), l('icon', 'http://x.example/a.svg')], 'https://www.saltline.example/en/'))
    .toEqual(['https://www.saltline.example/en/icon-192.png', 'https://www.saltline.example/touch.png'])
  expect(['#FD5D00', '#ffffff', '#111111', 'red'].map(isColourful)).toEqual([true, false, false, false])
})

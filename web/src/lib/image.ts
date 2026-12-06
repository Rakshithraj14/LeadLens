import { TryLater } from '../core/later'

const ACCEPTED = /^image\/(jpeg|png|webp|heic|heif|gif|bmp)$/
const MAX_BYTES = 25 * 1024 * 1024

/** The photo on a canvas, at most `max` pixels on its long side, or exactly that when `grow` is set, turned by `deg`. */
async function draw(photo: Blob, max: number, deg = 0, grow = false) {
  const bmp = await createImageBitmap(photo).catch(() => { throw new Error('This photo could not be opened. Try taking it again.') })
  const fit = max / Math.max(bmp.width, bmp.height)
  const scale = grow ? fit : Math.min(1, fit)
  const w = Math.round(bmp.width * scale)
  const h = Math.round(bmp.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = deg % 180 ? h : w
  canvas.height = deg % 180 ? w : h
  const g = canvas.getContext('2d')!
  g.translate(canvas.width / 2, canvas.height / 2)
  g.rotate((deg * Math.PI) / 180)
  g.drawImage(bmp, -w / 2, -h / 2, w, h)
  bmp.close()
  return canvas
}

/** Validate, shrink to max 1600px and re-encode as JPEG: small enough for every AI provider and quick to upload. */
export async function preparePhoto(file: Blob): Promise<Blob> {
  if (file.type && !ACCEPTED.test(file.type)) throw new Error('That file is not a photo. Use a JPG, PNG or HEIC image.')
  if (file.size > MAX_BYTES) throw new Error('That photo is larger than 25 MB. Choose a smaller one.')
  const canvas = await draw(file, 1600)
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('Could not process the photo.'))), 'image/jpeg', 0.85))
}

export const toBase64 = (blob: Blob) => new Promise<string>((ok, fail) => {
  const r = new FileReader()
  r.onload = () => ok(String(r.result).split(',')[1] ?? '')
  r.onerror = () => fail(new Error('This photo could not be opened. Try taking it again.'))
  r.readAsDataURL(blob)
})

interface Detector { detect(b: ImageBitmapSource): Promise<{ rawValue: string }[]> }

/**
 * The text of a QR code in the photo, '' when there is none, or undefined when it could not be checked (offline before the
 * reader was loaded). Uses the phone's own reader when there is one. Never fails a scan.
 */
export async function readQr(photo: Blob): Promise<string | undefined> {
  const Native = (globalThis as { BarcodeDetector?: new (o: object) => Detector }).BarcodeDetector
  if (Native) {
    try {
      const found = (await new Native({ formats: ['qr_code'] }).detect(await createImageBitmap(photo))).map((x) => x.rawValue).filter(Boolean)
      if (found.length) return found.find((x) => /^(BEGIN:VCARD|MECARD:)/i.test(x)) ?? found[0]
    } catch { /* not available on this device: use our own */ }
  }
  try {
    const { default: jsQR } = await import('jsqr')
    const c = await draw(photo, 1600)
    return jsQR(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data, c.width, c.height)?.data ?? ''
  } catch { return undefined }
}

/**
 * Read the text in a photo on this device, for AI models that cannot see images.
 * About 7 MB is fetched from LeadLens itself the first time.
 * ponytail: Latin letters only. Add another language's data here when someone needs it.
 */
let reader: Promise<import('tesseract.js').Worker> | null = null
async function loadReader() {
  const [{ createWorker, OEM }, worker, core, data] = await Promise.all([
    import('tesseract.js'),
    import('tesseract.js/dist/worker.min.js?url'),
    import('tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url'),
    import('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url'),
  ])
  const full = (u: string) => new URL(u, location.href).href
  return new Promise<import('tesseract.js').Worker>((ok, fail) => {
    createWorker('eng', OEM.LSTM_ONLY, {
      workerPath: full(worker.default), corePath: full(core.default), workerBlobURL: false, cacheMethod: 'none',
      langPath: full(data.default) + '?', // the library adds its own file name to this, and the '?' makes servers ignore it
      errorHandler: fail, // without this, a failed start never ends
    }).then(ok, fail)
  })
}
export async function readText(photo: Blob): Promise<string> {
  reader ??= loadReader()
  const w = await reader.catch(() => { reader = null; throw new TryLater('Could not load the text reader. Check your connection.') })
  // Cards are often photographed sideways, which reads as noise. Keep the direction with the most clearly read words.
  let best = { text: '', clear: -1 }
  for (const deg of [0, 90, 270, 180]) {
    const { data } = await w.recognize(await draw(photo, 1600, deg, true), { rotateAuto: true }, { text: true, blocks: true })
    const words = (data.blocks ?? []).flatMap((b) => b.paragraphs).flatMap((p) => p.lines).flatMap((l) => l.words)
    const clear = words.filter((x) => x.confidence >= 75 && /[\p{L}\d]{3}/u.test(x.text)).reduce((n, x) => n + x.text.length, 0)
    if (clear > best.clear) best = { text: data.text.trim(), clear }
    if (data.confidence >= 80 && clear >= 20) break
  }
  return best.text
}

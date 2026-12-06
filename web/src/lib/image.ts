export interface Photo { blob: Blob; b64: string; mime: string; url: string }

const ACCEPTED = /^image\/(jpeg|png|webp|heic|heif|gif|bmp)$/
const MAX_BYTES = 25 * 1024 * 1024

/** Validate, shrink to max 1600px and re-encode as JPEG: small enough for every AI provider and quick to upload. */
export async function preparePhoto(file: File | Blob): Promise<Photo> {
  if (file.type && !ACCEPTED.test(file.type)) throw new Error('That file is not a photo. Use a JPG, PNG or HEIC image.')
  if (file.size > MAX_BYTES) throw new Error('That photo is larger than 25 MB. Choose a smaller one.')
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('This photo could not be opened. Try taking it again.') })
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  bmp.close()
  const blob = await new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('Could not process the photo.'))), 'image/jpeg', 0.85))
  const b64 = await new Promise<string>((ok) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result).split(',')[1] ?? '')
    r.readAsDataURL(blob)
  })
  return { blob, b64, mime: 'image/jpeg', url: URL.createObjectURL(blob) }
}

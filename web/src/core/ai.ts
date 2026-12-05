import { z } from 'zod'

export const AiSettings = z.object({
  provider: z.enum(['openai', 'anthropic', 'gemini']),
  apiKey: z.string().min(1),
  baseUrl: z.string().url().default('https://api.openai.com/v1'), // OpenAI-compatible only
  model: z.string().default(''), // reads photos; empty = provider default
  scoreModel: z.string().default(''), // judges fit; empty = same as model
  vision: z.boolean().default(true), // false = the device sends OCR text instead of the photo
})
export type AiSettings = z.infer<typeof AiSettings>
export type Task = 'extract' | 'score'
export interface Image { b64: string; mime: string }

export type AiErrorCode = 'NO_KEY' | 'AUTH' | 'NO_VISION' | 'RATE' | 'NETWORK' | 'HTTP' | 'EMPTY'
export class AiError extends Error {
  code: AiErrorCode
  constructor(code: AiErrorCode, detail = '') {
    super(code + (detail ? ': ' + detail : ''))
    this.code = code
  }
}

const DEFAULTS = {
  anthropic: ['claude-sonnet-5-5'],
  gemini: ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'],
  openai: [] as string[],
}

function models(s: AiSettings, task: Task) {
  const own = task === 'score' ? s.scoreModel || s.model : s.model
  return [...new Set([own, ...DEFAULTS[s.provider]].filter(Boolean))]
}

function request(s: AiSettings, model: string, task: Task, prompt: string, img?: Image): [string, RequestInit] {
  const json = { 'content-type': 'application/json' }
  if (s.provider === 'openai') {
    const content = img ? [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: `data:${img.mime};base64,${img.b64}` } }] : prompt
    return [s.baseUrl.replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST', headers: { ...json, authorization: 'Bearer ' + s.apiKey },
      body: JSON.stringify({ model, temperature: task === 'score' ? 0.1 : 0.2, max_tokens: task === 'score' ? 4000 : 2500, messages: [{ role: 'user', content }] }),
    }]
  }
  if (s.provider === 'anthropic') {
    const content = [...(img ? [{ type: 'image', source: { type: 'base64', media_type: img.mime, data: img.b64 } }] : []), { type: 'text', text: prompt }]
    return ['https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { ...json, 'x-api-key': s.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model, max_tokens: task === 'score' ? 4000 : 2500, messages: [{ role: 'user', content }] }),
    }]
  }
  const parts = [...(img ? [{ inline_data: { mime_type: img.mime, data: img.b64 } }] : []), { text: prompt }]
  return [`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST', headers: { ...json, 'x-goog-api-key': s.apiKey },
    body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } }),
  }]
}

function text(s: AiSettings, j: any): string {
  if (s.provider === 'openai') {
    const c = j?.choices?.[0]?.message?.content
    return Array.isArray(c) ? c.map((x: any) => x.text ?? '').join('') : String(c ?? '')
  }
  if (s.provider === 'anthropic') return (j?.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('')
  return (j?.candidates?.[0]?.content?.parts ?? []).filter((x: any) => !x.thought).map((x: any) => x.text ?? '').join('')
}

/** Call the user's provider, falling back to the next model when one is missing or rate-limited. */
export async function callAI(s: AiSettings, task: Task, prompt: string, img?: Image, signal?: AbortSignal): Promise<string> {
  if (!s.apiKey) throw new AiError('NO_KEY')
  const list = models(s, task)
  if (!list.length) throw new AiError('HTTP', 'no model set')
  let last: AiError = new AiError('EMPTY')
  for (const model of list) {
    let res: Response
    try {
      const [url, init] = request(s, model, task, prompt, img)
      res = await fetch(url, { ...init, signal })
    } catch (e) {
      if (signal?.aborted) throw e
      last = new AiError('NETWORK', String(e))
      continue
    }
    if (res.ok) {
      const out = text(s, await res.json()).replace(/<think>[\s\S]*?<\/think>/g, '').trim()
      if (out) return out
      last = new AiError('EMPTY', model)
      continue
    }
    const body = (await res.text()).slice(0, 300)
    if (res.status === 401 || res.status === 403) throw new AiError('AUTH', body)
    if (img && res.status >= 400 && res.status < 500 && res.status !== 404 && res.status !== 429) throw new AiError('NO_VISION', body)
    last = new AiError(res.status === 429 ? 'RATE' : 'HTTP', `${res.status} ${model}: ${body}`)
    if (res.status !== 404 && res.status !== 429 && res.status < 500) break
  }
  throw last
}

const RED_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAS0lEQVR42u3PQQkAAAgAsetfWiP4FgYrsKZeS0BAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEDgsqnc8OJg6Ln3AAAAAElFTkSuQmCC'

/** Onboarding check: does the key work, and can the model see images (shown a plain red square)? */
export async function checkAI(s: AiSettings): Promise<{ vision: boolean }> {
  await callAI(s, 'score', 'Reply with only this JSON: {"ok":true}')
  try {
    const r = await callAI(s, 'extract', 'What is the main colour of this image? Reply with only JSON: {"colour":"<one word>"}', { b64: RED_PNG, mime: 'image/png' })
    return { vision: /red/i.test(r) }
  } catch (e) {
    if (e instanceof AiError && e.code === 'AUTH') throw e
    return { vision: false }
  }
}

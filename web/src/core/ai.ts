import { z } from 'zod'

/** API shapes LeadLens speaks. Almost every provider offers the OpenAI-compatible one. */
export type Kind = 'openai' | 'anthropic' | 'gemini'

export interface Preset {
  id: string
  label: string
  kind: Kind
  baseUrl: string
  keyUrl: string // where the user gets a key
  needsKey: boolean
  models: { extract: string[]; score: string[] } // tried in order; empty = the user picks from the provider's list
}

export const PRESETS: Preset[] = [
  { id: 'anthropic', label: 'Claude (Anthropic)', kind: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', keyUrl: 'https://console.anthropic.com/settings/keys', needsKey: true,
    models: { extract: ['claude-sonnet-5-5'], score: ['claude-sonnet-5-5'] } },
  { id: 'openai', label: 'OpenAI (ChatGPT)', kind: 'openai', baseUrl: 'https://api.openai.com/v1', keyUrl: 'https://platform.openai.com/api-keys', needsKey: true,
    models: { extract: [], score: [] } },
  { id: 'gpunet', label: 'GPU.NET AI', kind: 'openai', baseUrl: 'https://ai.gpunet.dev/api/v1', keyUrl: 'https://ai.gpunet.dev', needsKey: true,
    models: { extract: ['z.ai/glm-5v-turbo', 'z.ai/glm-5.3-flashx', 'z.ai/glm-5.3-flash'], score: ['z.ai/glm-5.3', 'z.ai/glm-5.2', 'z.ai/glm-5.1', 'z.ai/glm-5.3-flash'] } },
  { id: 'gemini', label: 'Google Gemini', kind: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', keyUrl: 'https://aistudio.google.com/apikey', needsKey: true,
    models: { extract: ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'], score: ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'] } },
  { id: 'openrouter', label: 'OpenRouter', kind: 'openai', baseUrl: 'https://openrouter.ai/api/v1', keyUrl: 'https://openrouter.ai/keys', needsKey: true, models: { extract: [], score: [] } },
  { id: 'groq', label: 'Groq', kind: 'openai', baseUrl: 'https://api.groq.com/openai/v1', keyUrl: 'https://console.groq.com/keys', needsKey: true, models: { extract: [], score: [] } },
  { id: 'mistral', label: 'Mistral', kind: 'openai', baseUrl: 'https://api.mistral.ai/v1', keyUrl: 'https://console.mistral.ai/api-keys', needsKey: true, models: { extract: [], score: [] } },
  { id: 'deepseek', label: 'DeepSeek', kind: 'openai', baseUrl: 'https://api.deepseek.com/v1', keyUrl: 'https://platform.deepseek.com/api_keys', needsKey: true, models: { extract: [], score: [] } },
  { id: 'xai', label: 'xAI (Grok)', kind: 'openai', baseUrl: 'https://api.x.ai/v1', keyUrl: 'https://console.x.ai', needsKey: true, models: { extract: [], score: [] } },
  { id: 'together', label: 'Together AI', kind: 'openai', baseUrl: 'https://api.together.xyz/v1', keyUrl: 'https://api.together.ai/settings/api-keys', needsKey: true, models: { extract: [], score: [] } },
  { id: 'ollama', label: 'Ollama (on this computer)', kind: 'openai', baseUrl: 'http://localhost:11434/v1', keyUrl: 'https://ollama.com', needsKey: false, models: { extract: [], score: [] } },
  { id: 'custom', label: 'Other OpenAI-compatible API', kind: 'openai', baseUrl: '', keyUrl: '', needsKey: false, models: { extract: [], score: [] } },
]
export const presetOf = (id: string) => PRESETS.find((p) => p.id === id) ?? PRESETS[PRESETS.length - 1]

export const AiSettings = z.object({
  preset: z.string().default('anthropic'),
  apiKey: z.string().default(''),
  baseUrl: z.string().default(''), // empty = the preset's URL
  model: z.string().default(''), // reads photos; empty = preset default
  scoreModel: z.string().default(''), // judges fit; empty = same as model, then preset default
  vision: z.boolean().default(true), // false = the model cannot see images
})
export type AiSettings = z.infer<typeof AiSettings>
export type Task = 'extract' | 'score'
export interface Image { b64: string; mime: string }

export type AiErrorCode = 'NO_KEY' | 'NO_MODEL' | 'AUTH' | 'NO_VISION' | 'RATE' | 'NETWORK' | 'HTTP' | 'EMPTY'
export class AiError extends Error {
  code: AiErrorCode
  constructor(code: AiErrorCode, detail = '') {
    super(code + (detail ? ': ' + detail : ''))
    this.code = code
  }
}

const kindOf = (s: AiSettings) => presetOf(s.preset).kind
const baseOf = (s: AiSettings) => (s.baseUrl || presetOf(s.preset).baseUrl).replace(/\/+$/, '')

function models(s: AiSettings, task: Task) {
  const own = task === 'score' ? s.scoreModel || s.model : s.model
  return [...new Set([own, ...presetOf(s.preset).models[task]].filter(Boolean))]
}

/** There is a key where one is needed, and a model to ask. */
export const aiReady = (s: AiSettings) => (!presetOf(s.preset).needsKey || !!s.apiKey) && !!baseOf(s) && models(s, 'score').length > 0
/** Providers that can search the web as part of an answer. */
export const canSearch = (s: AiSettings) => kindOf(s) !== 'openai' || s.preset === 'openrouter'

function headers(s: AiSettings): Record<string, string> {
  const k = kindOf(s)
  if (k === 'anthropic') return { 'x-api-key': s.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }
  if (k === 'gemini') return { 'x-goog-api-key': s.apiKey }
  return s.apiKey ? { authorization: 'Bearer ' + s.apiKey } : {}
}

function request(s: AiSettings, model: string, task: Task, prompt: string, img?: Image, search = false): [string, RequestInit] {
  const h = { 'content-type': 'application/json', ...headers(s) }
  const max = search ? 8000 : task === 'score' ? 4000 : 2500
  const k = kindOf(s)
  if (k === 'anthropic') {
    const content = [...(img ? [{ type: 'image', source: { type: 'base64', media_type: img.mime, data: img.b64 } }] : []), { type: 'text', text: prompt }]
    return [baseOf(s) + '/messages', { method: 'POST', headers: h, body: JSON.stringify({ model, max_tokens: max, messages: [{ role: 'user', content }],
      ...(search && { tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 3 }] }) }) }]
  }
  if (k === 'gemini') {
    const parts = [...(img ? [{ inline_data: { mime_type: img.mime, data: img.b64 } }] : []), { text: prompt }]
    return [`${baseOf(s)}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', headers: h,
      body: JSON.stringify({ contents: [{ role: 'user', parts }], ...(search ? { tools: [{ google_search: {} }] } : { generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } }) }),
    }]
  }
  const content = img ? [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: `data:${img.mime};base64,${img.b64}` } }] : prompt
  return [baseOf(s) + '/chat/completions', {
    method: 'POST', headers: h,
    body: JSON.stringify({ model, temperature: task === 'score' ? 0.1 : 0.2, max_tokens: max, messages: [{ role: 'user', content }], ...(search && { plugins: [{ id: 'web' }] }) }),
  }]
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function text(k: Kind, j: any): string {
  if (k === 'anthropic') return (j?.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('')
  if (k === 'gemini') return (j?.candidates?.[0]?.content?.parts ?? []).filter((x: any) => !x.thought).map((x: any) => x.text ?? '').join('')
  const c = j?.choices?.[0]?.message?.content
  return Array.isArray(c) ? c.map((x: any) => x.text ?? '').join('') : String(c ?? '')
}

/** Call the user's provider, falling back to the next model when one is missing, rate-limited or down. */
export async function callAI(s: AiSettings, task: Task, prompt: string, img?: Image, signal?: AbortSignal, search = false): Promise<string> {
  if (presetOf(s.preset).needsKey && !s.apiKey) throw new AiError('NO_KEY')
  const list = models(s, task)
  if (!list.length) throw new AiError('NO_MODEL')
  let last: AiError = new AiError('EMPTY')
  for (const model of list) {
    let res: Response
    try {
      const [url, init] = request(s, model, task, prompt, img, search)
      res = await fetch(url, { ...init, signal })
    } catch (e) {
      if (signal?.aborted) throw e
      // A blocked browser request (CORS) also lands here.
      last = new AiError('NETWORK', String(e))
      continue
    }
    if (res.ok) {
      const out = text(kindOf(s), await res.json()).replace(/<think>[\s\S]*?<\/think>/g, '').trim()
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

/** The models this key can use, straight from the provider, so new models appear without an app update. */
export async function listModels(s: AiSettings): Promise<string[]> {
  const k = kindOf(s)
  const res = await fetch(baseOf(s) + '/models' + (k === 'gemini' ? '?pageSize=200' : ''), { headers: headers(s) })
  if (res.status === 401 || res.status === 403) throw new AiError('AUTH')
  if (!res.ok) throw new AiError('HTTP', String(res.status))
  const j: any = await res.json()
  const ids: string[] = k === 'gemini'
    ? (j.models ?? []).filter((m: any) => (m.supportedGenerationMethods ?? []).includes('generateContent')).map((m: any) => String(m.name).replace(/^models\//, ''))
    : (j.data ?? j.models ?? []).map((m: any) => String(m.id ?? m.name))
  return [...new Set(ids)].sort()
}
/* eslint-enable @typescript-eslint/no-explicit-any */

const RED_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAS0lEQVR42u3PQQkAAAgAsetfWiP4FgYrsKZeS0BAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEDgsqnc8OJg6Ln3AAAAAElFTkSuQmCC'

/** Setup check: does the key work, and can the model see images (shown a plain red square)? */
export async function checkAI(s: AiSettings): Promise<{ vision: boolean }> {
  await callAI(s, 'score', 'Reply with only this JSON: {"ok":true}')
  try {
    const r = await callAI(s, 'extract', 'What is the main colour of this image? Reply with only JSON: {"colour":"<one word>"}', { b64: RED_PNG, mime: 'image/png' })
    return { vision: /red/i.test(r) }
  } catch (e) {
    if (e instanceof AiError && ['AUTH', 'NETWORK', 'RATE'].includes(e.code)) throw e // says nothing about the model
    return { vision: false }
  }
}

/** Plain-language message for each failure, shown in the app. */
export function aiErrorText(e: unknown): string {
  const code = e instanceof AiError ? e.code : ''
  switch (code) {
    case 'NO_KEY': return 'Add your AI key in Settings.'
    case 'NO_MODEL': return 'Choose a model in Settings.'
    case 'AUTH': return 'Your AI provider rejected the key. Check it in Settings.'
    case 'NO_VISION': return 'This model cannot read photos. Choose a model with vision in Settings.'
    case 'RATE': return 'Your AI provider is rate-limiting requests. Try again in a minute.'
    case 'NETWORK': return 'Could not reach your AI provider. Check your connection, or the provider may block requests from browsers.'
    case 'HTTP': return 'Your AI provider returned an error. Try again, or choose another model in Settings.'
    case 'EMPTY': return 'The AI sent back an empty answer. Try again, or choose another model in Settings.'
    default: return e instanceof Error ? e.message : 'Something went wrong.'
  }
}

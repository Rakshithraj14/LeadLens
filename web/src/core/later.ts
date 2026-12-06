import { AiError } from './ai'

/** A problem that should pass by itself, such as no connection. The scan stays on the device and is sent again. */
export class TryLater extends Error {}

export const isTemporary = (e: unknown) =>
  navigator.onLine === false || e instanceof TryLater ||
  (e instanceof AiError && (e.code === 'NETWORK' || e.code === 'RATE' || /^HTTP: 5\d\d/.test(e.message)))

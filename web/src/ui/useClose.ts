import { useEffect, useEffectEvent } from 'react'

/** Chrome's own "close this" signal: the Back gesture on Android, Escape on a keyboard. Not in TypeScript's list yet. */
interface Watcher { onclose: (() => void) | null; destroy(): void }
const CloseWatcher = (globalThis as { CloseWatcher?: new () => Watcher }).CloseWatcher

/** While `on`, going back runs `close` instead of leaving the app. Other browsers get Escape only. `close` may decide to stay open. */
export function useClose(on: boolean, close: () => void) {
  const run = useEffectEvent(close)
  useEffect(() => {
    if (!on) return
    if (!CloseWatcher) {
      const k = (e: KeyboardEvent) => { if (e.key === 'Escape') run() }
      window.addEventListener('keydown', k)
      return () => window.removeEventListener('keydown', k)
    }
    let w: Watcher | undefined
    const watch = () => { w = new CloseWatcher(); w.onclose = () => { run(); watch() } } // each one works once
    watch()
    return () => { if (w) { w.onclose = null; w.destroy() } }
  }, [on])
}

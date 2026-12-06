import { useEffect, useRef } from 'react'

/**
 * Global keyboard shortcuts for the current screen. Ignored while typing in a field
 * or when a modifier key is held. Return true from the handler to mark a key as handled.
 */
export function useKeys(handler: (key: string) => boolean | void) {
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (ref.current(e.key) === true) e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

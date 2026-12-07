import { useSyncExternalStore } from 'react'

function useMediaQuery(query: string, fallback = false) {
  const subscribe = (cb: () => void) => {
    if (typeof window === 'undefined') return () => {}
    const mql = window.matchMedia(query)
    mql.addEventListener('change', cb)
    return () => mql.removeEventListener('change', cb)
  }
  const get = () => (typeof window === 'undefined' ? fallback : window.matchMedia(query).matches)
  return useSyncExternalStore(subscribe, get, () => fallback)
}

export function usePrefersReducedMotion() {
  return useMediaQuery('(prefers-reduced-motion: reduce)')
}

/** Narrow viewport: the chip stacks its callouts one at a time. */
export function useIsMobile() {
  return useMediaQuery('(max-width: 820px)')
}

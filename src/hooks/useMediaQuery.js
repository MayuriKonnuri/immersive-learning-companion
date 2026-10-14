import { useEffect, useState } from 'react'

/** Tailwind's `md` breakpoint starts at 768px, so "mobile" here is everything below it (the same split AppLayout uses). */
export const MOBILE_QUERY = '(max-width: 767px)'

/**
 * Live `window.matchMedia` result. Used only to switch between a compact mobile presentation (preview + "View all")
 * and the existing desktop one; the underlying data is never filtered or changed by it.
 */
export function useMediaQuery(query) {
  const read = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches
  const [matches, setMatches] = useState(read)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined
    const mql = window.matchMedia(query)
    const onChange = () => setMatches(mql.matches)
    onChange()
    if (mql.addEventListener) mql.addEventListener('change', onChange)
    else mql.addListener(onChange) // older Android WebViews
    return () => {
      if (mql.removeEventListener) mql.removeEventListener('change', onChange)
      else mql.removeListener(onChange)
    }
  }, [query])

  return matches
}

export const useIsMobile = () => useMediaQuery(MOBILE_QUERY)

export default useMediaQuery

import { useEffect, useRef, useState } from 'react'

// Theme colours (same values as tailwind.config.js).
export const COLORS = {
  magenta600: '#C026D3',
  magenta700: '#A21CAF',
  magenta200: '#F5D0FE',
  marigold500: '#F59E0B',
  marigold600: '#D97706',
  marigold200: '#FDE68A',
  cream300: '#EFE8DB',
  cream400: '#E5DBC7',
  espresso900: '#1C1917',
  espresso600: '#57534E',
  espresso500: '#78716C',
}

export const TICKS = [0, 25, 50, 75, 100]

/** Width of an element, kept up to date (charts size their slots from it). */
export function useElementWidth() {
  const ref = useRef(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    setWidth(el.clientWidth)
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, width]
}

/** Splits a label into at most `maxLines` lines of ~`maxChars`, ending with an ellipsis if it had to be cut. */
export function wrapLabel(text, maxChars = 14, maxLines = 2) {
  const words = String(text || '').split(/\s+/).filter(Boolean)
  const lines = []
  let line = ''
  for (const w of words) {
    const word = w.length > maxChars ? w.slice(0, maxChars - 1) + '…' : w
    if (!line) line = word
    else if ((line + ' ' + word).length <= maxChars) line += ' ' + word
    else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines)
    const last = kept[maxLines - 1]
    kept[maxLines - 1] = (last.length >= maxChars ? last.slice(0, maxChars - 1) : last) + '…'
    return kept
  }
  return lines.length ? lines : ['—']
}

export const truncate = (text, n) => (String(text).length > n ? String(text).slice(0, n - 1) + '…' : String(text))

export const formatDate = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}
export const formatDateLong = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}

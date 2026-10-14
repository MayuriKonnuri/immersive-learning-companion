import React, { forwardRef } from 'react'
import { useIsMobile } from '../../hooks/useMediaQuery'

/**
 * ConceptCard ("module card")
 * -----------------------------
 * Deliberately minimal content per spec: a name and a short (2-3 line)
 * description, nothing else — no icon, no badge, no tags. Any "still in
 * progress" state is conveyed through the description text itself (see
 * arLabData.ts), not a separate visual badge. Clicking it hands the
 * concept back to ARLab, which decides what to open.
 *
 * `ref` and `highlighted` support the search "locate + highlight" flow
 * (see ARLab.jsx): ARLab keeps a ref per card so it can scroll a
 * searched-for topic into view, and toggles `highlighted` briefly so the
 * card gets a temporary magenta/marigold glow instead of a permanent
 * marker. Everything here still behaves exactly as before when
 * `highlighted` is left at its default `false`.
 *
 * Mobile only: the description is cut to one line with an ellipsis (the full text stays in the data and on desktop)
 * and the padding is tighter, so the module list is quick to scan.
 */
export const ConceptCard = forwardRef(({ concept, index = 0, onSelect, highlighted = false }, ref) => {
  const isMobile = useIsMobile()
  const baseBg = index % 2 === 0 ? 'bg-magenta-50' : 'bg-marigold-50'
  const baseBorder = index % 2 === 0 ? 'border-magenta-200' : 'border-marigold-200'
  return (
    <div
      ref={ref}
      onClick={() => onSelect(concept)}
      className={[
        `${baseBg} rounded-3xl border cursor-pointer transition-all duration-500`,
        'hover:border-[#F0ABFC] hover:shadow-[0_12px_28px_-5px_rgba(217,70,239,0.15),0_8px_16px_-6px_rgba(245,158,11,0.1)] hover:-translate-y-1',
        highlighted
          ? 'border-magenta-400 shadow-[0_0_0_4px_rgba(251,191,36,0.35),0_0_24px_rgba(217,70,239,0.35)] -translate-y-1 scale-[1.02]'
          : baseBorder,
      ].join(' ')}
      style={{
        width: '100%',
        maxWidth: '400px',
        padding: isMobile ? '16px 18px' : '24px',
        boxSizing: 'border-box',
      }}
    >
      <h3 className={`text-lg font-bold text-[#1C1917] tracking-tight ${isMobile ? 'mb-1' : 'mb-2.5'}`}>
        {concept.title}
      </h3>
      <p
        className="text-sm text-[#57534E] leading-relaxed"
        style={isMobile ? { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } : undefined}
        title={isMobile ? concept.description : undefined}
      >
        {concept.description}
      </p>
    </div>
  )
})

ConceptCard.displayName = 'ConceptCard'

export default ConceptCard

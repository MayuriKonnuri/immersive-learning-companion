import React from 'react'
import { ArrowLeft } from 'lucide-react'

/**
 * EmptyStatePanel
 * ----------------
 * Shared clean placeholder used in two places in the AR Lab:
 *  - a subject with no modules at all yet (Computer Networks)
 *  - a module whose viewer hasn't been connected yet (OLAP Cube)
 *
 * Sized moderately by its own padding — not stretched to fill the page.
 * Deliberately plain otherwise: an icon, a title, one line of copy, and
 * an optional back button. No fake charts, no fake 3D canvas.
 */
export const EmptyStatePanel = ({ icon, title, message, backLabel = 'Go back', onBack }) => {
  return (
    <div className="flex items-center justify-center bg-white rounded-3xl border border-dashed border-[#E5DBC7] px-8 py-16">
      <div className="text-center max-w-sm space-y-4">
        <div className="w-16 h-16 rounded-full bg-[#FFFBEB] border border-[#FDE68A] text-[#D97706] flex items-center justify-center mx-auto shadow-xs">
          {icon}
        </div>
        <h3 className="text-xl font-bold text-[#1C1917]">{title}</h3>
        <p className="text-sm text-[#57534E] leading-relaxed">{message}</p>
        {onBack && (
          <button
            onClick={onBack}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#FAF7F0] border border-[#EFE8DB] text-xs font-bold text-[#1C1917] hover:bg-[#FEF3C7] hover:border-[#F59E0B] transition-colors"
          >
            <ArrowLeft size={14} />
            <span>{backLabel}</span>
          </button>
        )}
      </div>
    </div>
  )
}

export default EmptyStatePanel

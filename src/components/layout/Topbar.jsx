import React from 'react'
import { Box, Menu } from 'lucide-react'

/**
 * Topbar
 * -------
 * Mobile/small-tablet only (hidden at md and up, where Sidebar takes
 * over). Brand mark plus a hamburger button that opens MobileNavigation.
 * Purely presentational — the open/close state itself is owned by
 * AppLayout so it can pass the same state to both this and the drawer.
 */
export const Topbar = ({ onOpenMenu }) => {
  return (
    <div
      className="md:hidden flex items-center justify-between gap-4 border-b border-cream-300 bg-cream-100 flex-shrink-0"
      // Inline on purpose: the global `* { padding: 0 }` reset in index.css is
      // unlayered and overrides Tailwind v4's layered px-/py- utilities.
      style={{ paddingInline: 'clamp(16px, 4vw, 24px)', paddingBlock: '10px' }}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-white flex-shrink-0">
          <Box size={20} className="stroke-[2.2]" />
        </div>
        <span className="font-bold text-base sm:text-lg text-espresso-900 leading-tight truncate">
          Immersive Learning <span className="text-marigold-600">Companion</span>
        </span>
      </div>
      <button
        type="button"
        onClick={onOpenMenu}
        aria-label="Open navigation menu"
        className="flex items-center justify-center w-11 h-11 rounded-xl text-espresso-700 hover:bg-cream-200 transition-colors duration-150 flex-shrink-0"
      >
        <Menu size={26} />
      </button>
    </div>
  )
}

export default Topbar

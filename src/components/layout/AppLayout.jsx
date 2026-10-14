import React, { useState } from 'react'
import { Outlet } from 'react-router-dom'
import Sidebar from './Sidebar'
import Topbar from './Topbar'
import DesktopTopbar from './DesktopTopbar'
import MobileNavigation from './MobileNavigation'
import GlobalSearch from './GlobalSearch'

/**
 * AppLayout
 * ----------
 * The app shell for every protected page: Sidebar (desktop) or
 * Topbar + MobileNavigation drawer (mobile), wrapping whichever page
 * route rendered it via <Outlet />. Registered as a layout route in
 * App.jsx around Home/Materials/AI Tutor/AR Lab/Quizzes/Progress/Profile,
 * so the nav frame stays mounted while only the inner page changes.
 *
 * Also still accepts an explicit `children` prop so it keeps working if
 * ever reused outside the router (e.g. in isolation/preview).
 */
export const AppLayout = ({ children }) => {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)

  return (
    <div
      className="flex flex-col md:flex-row h-screen w-full bg-cream-100 text-espresso-900 overflow-hidden font-sans"
      style={{ height: '100dvh' }}
    >
      <Topbar onOpenMenu={() => setIsDrawerOpen(true)} />
      <MobileNavigation isOpen={isDrawerOpen} onClose={() => setIsDrawerOpen(false)} />
      <Sidebar />

      <div
        className="bg-cream-100"
        style={{
          flex: 1,
          width: '100%',
          height: '100%',
          minWidth: 0,
          boxSizing: 'border-box',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <DesktopTopbar />
        {/* Mobile: the desktop top bar (which holds the search) is hidden, so the same GlobalSearch sits in its own row
            under the mobile header on every page that uses this layout. */}
        <div className="md:hidden border-b border-cream-300 bg-cream-100 flex-shrink-0" style={{ paddingInline: 'clamp(16px, 4vw, 24px)', paddingBlock: '8px', boxSizing: 'border-box' }}>
          <GlobalSearch />
        </div>
        <div className="bg-cream-100" style={{ flex: 1, minHeight: 0 }}>
          {children ?? <Outlet />}
        </div>
      </div>
    </div>
  )
}

export default AppLayout

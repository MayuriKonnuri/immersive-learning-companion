import React from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { X, LogOut } from 'lucide-react'
import { NAV_ITEMS } from './navItems'
import { useAuth } from '../../context/AuthContext'

/**
 * MobileNavigation
 * -----------------
 * The slide-in drawer opened by Topbar's hamburger button on small
 * screens. Same NAV_ITEMS and routes as Sidebar, just presented as an
 * overlay instead of a persistent column, since there isn't room for a
 * fixed sidebar next to the content on mobile widths.
 */
export const MobileNavigation = ({ isOpen, onClose }) => {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const handleLogout = () => {
    onClose()
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <>
      {/* Dim overlay behind the drawer, closes it on tap */}
      <div
        onClick={onClose}
        aria-hidden="true"
        className="md:hidden fixed inset-0 bg-black/40 transition-opacity duration-200"
        style={{
          zIndex: 40,
          opacity: isOpen ? 1 : 0,
          pointerEvents: isOpen ? 'auto' : 'none',
        }}
      />

      <div
        className="md:hidden fixed top-0 left-0 h-full bg-cream-100 shadow-2xl transition-transform duration-200 flex flex-col"
        style={{
          zIndex: 50,
          width: '78%',
          maxWidth: '300px',
          transform: isOpen ? 'translateX(0)' : 'translateX(-100%)',
          boxSizing: 'border-box',
          padding: '20px 16px',
        }}
      >
        <div className="flex items-center justify-between" style={{ marginBottom: '20px' }}>
          <span className="font-bold text-sm text-espresso-900">Menu</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="flex items-center justify-center w-8 h-8 rounded-lg text-espresso-600 hover:bg-cream-200"
          >
            <X size={18} />
          </button>
        </div>

        <nav style={{ display: 'flex', flexDirection: 'column', gap: '3px', flex: 1 }}>
          {NAV_ITEMS.map(({ path, label, icon: Icon }) => (
            <NavLink
              key={path}
              to={path}
              onClick={onClose}
              className={({ isActive }) =>
                [
                  'flex items-center gap-3 rounded-2xl transition-colors duration-150',
                  isActive
                    ? 'bg-gradient-to-r from-marigold-100 to-magenta-50 border-2 border-magenta-400/50 shadow-sm text-magenta-800'
                    : 'border-2 border-transparent text-espresso-600 hover:bg-marigold-50 hover:text-espresso-900',
                ].join(' ')
              }
              style={{ padding: '11px 14px', boxSizing: 'border-box' }}
            >
              {({ isActive }) => (
                <>
                  <Icon size={18} className={isActive ? 'text-magenta-700' : 'text-espresso-500'} />
                  <span className="text-[14px] font-semibold">{label}</span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="ml-auto rounded-full bg-marigold-500"
                      style={{ width: '6px', height: '6px', flexShrink: 0 }}
                    />
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div style={{ borderTop: '1px solid #EFE8DB', paddingTop: '14px', marginTop: '10px' }}>
          <div className="text-[13px] font-bold text-espresso-900 truncate" style={{ padding: '0 10px' }}>
            {user?.name || 'Student'}
          </div>
          <div className="text-[11px] text-espresso-500 truncate" style={{ padding: '0 10px', marginBottom: '8px' }}>
            {user?.email || ''}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center gap-2.5 rounded-2xl hover:bg-cream-200 transition-colors duration-150 w-full text-left text-espresso-500 hover:text-magenta-700"
            style={{ padding: '8px 10px' }}
          >
            <LogOut size={16} />
            <span className="text-[13px] font-semibold">Log Out</span>
          </button>
        </div>
      </div>
    </>
  )
}

export default MobileNavigation

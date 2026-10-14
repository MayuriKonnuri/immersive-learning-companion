import React from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { Box, LogOut } from 'lucide-react'
import { NAV_ITEMS } from './navItems'
import { useAuth } from '../../context/AuthContext'

/**
 * Sidebar
 * --------
 * Desktop/tablet persistent nav (hidden below the md breakpoint — see
 * AppLayout, which renders Topbar + MobileNavigation instead at that
 * size). Every item is a real route via NavLink, so navigation actually
 * changes pages instead of just toggling a visual "active" class.
 */
export const Sidebar = () => {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const initials = (user?.name || '?')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')

  return (
    <aside
      className="hidden md:flex md:flex-col md:w-64 flex-shrink-0 bg-cream-100 border-r border-cream-300"
      style={{ padding: '24px 16px', boxSizing: 'border-box', overflowY: 'auto' }}
    >
      <div className="flex items-center gap-3" style={{ marginBottom: '28px' }}>
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center shadow-md text-white flex-shrink-0">
          <Box size={20} className="stroke-[2.2]" />
        </div>
        <div className="leading-tight">
          <div className="font-bold text-[15px] text-espresso-900">Immersive Learning</div>
          <div className="font-bold text-[15px] text-marigold-600">Companion</div>
        </div>
      </div>

      <nav style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '3px', flex: 1 }}>
        {NAV_ITEMS.map(({ path, label, icon: Icon }) => (
          <NavLink
            key={path}
            to={path}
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
        <button
          type="button"
          onClick={() => navigate('/profile')}
          className="flex items-center gap-2.5 rounded-2xl hover:bg-cream-200 transition-colors duration-150 w-full text-left"
          style={{ padding: '8px 10px' }}
        >
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-magenta-500 to-marigold-500 flex items-center justify-center text-white text-[12px] font-bold flex-shrink-0">
            {initials || 'U'}
          </div>
          <div className="leading-tight min-w-0">
            <div className="text-[13px] font-bold text-espresso-900 truncate">{user?.name || 'Student'}</div>
            <div className="text-[11px] text-espresso-500 truncate">{user?.email || ''}</div>
          </div>
        </button>
        <button
          type="button"
          onClick={handleLogout}
          className="flex items-center gap-2.5 rounded-2xl hover:bg-cream-200 transition-colors duration-150 w-full text-left text-espresso-500 hover:text-magenta-700"
          style={{ padding: '8px 10px', marginTop: '2px' }}
        >
          <LogOut size={16} />
          <span className="text-[13px] font-semibold">Log Out</span>
        </button>
      </div>
    </aside>
  )
}

export default Sidebar

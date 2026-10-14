import React from 'react'
import { useNavigate } from 'react-router-dom'
import { Flame } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import GlobalSearch from './GlobalSearch'

/**
 * DesktopTopbar
 * --------------
 * Purely presentational top strip shown alongside the persistent
 * Sidebar on md+ screens (mobile keeps the simpler brand+hamburger
 * Topbar instead — see AppLayout). Adds the "streak / search /
 * avatar" row from the reference dashboard, restyled with the project's
 * cream/magenta/marigold palette instead of copying its colors.
 *
 * The pill shows the student's real Active Days (number of different
 * calendar days they have used the app), loaded per student by AuthContext.
 */
export const DesktopTopbar = () => {
  const { user, activity } = useAuth()
  const navigate = useNavigate()

  const initials = (user?.name || '?')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')

  return (
    <div
      className="hidden md:flex items-center gap-3 border-b border-cream-300 bg-cream-50/80 flex-shrink-0"
      style={{ padding: '14px 28px', boxSizing: 'border-box', backdropFilter: 'blur(6px)' }}
    >
      <GlobalSearch />

      <div style={{ flex: 1 }} />

      <div
        className="flex items-center gap-1.5 bg-marigold-50 border border-marigold-200 text-marigold-800 font-bold rounded-full flex-shrink-0"
        style={{ padding: '6px 12px', fontSize: '12.5px' }}
      >
        <Flame size={14} className="text-orange-500" />
        {activity ? activity.activeDays : '—'} active {activity?.activeDays === 1 ? 'day' : 'days'}
      </div>

      <button
        type="button"
        onClick={() => navigate('/profile')}
        aria-label="Open profile"
        className="rounded-full bg-gradient-to-br from-magenta-600 to-marigold-500 text-white text-[12px] font-bold flex items-center justify-center flex-shrink-0 hover:shadow-glow-magenta transition-shadow duration-200"
        style={{ width: '36px', height: '36px' }}
      >
        {initials || 'U'}
      </button>
    </div>
  )
}

export default DesktopTopbar

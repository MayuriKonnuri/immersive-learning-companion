import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import { searchModules } from '../../data/searchIndex'

/**
 * GlobalSearch
 * -------------
 * The topbar search input, actually wired up: typing filters the AR Lab
 * modules by title (see src/data/searchIndex.js), a dropdown shows the
 * matches, and clicking one — or pressing Enter — navigates to that
 * module's SUBJECT tab in AR Lab (e.g. "Bus Topology" -> Computer
 * Networks), where
 * the topic is already listed as a module card. Search intentionally
 * stops there; it never opens the 3D viewer directly — the student
 * clicks the module card themselves, same as any other AR Lab visit.
 * Keeps the exact visual treatment DesktopTopbar already had (same
 * icon, input classes, and spacing); this just adds the missing
 * behavior around it.
 */
export const GlobalSearch = () => {
  const [query, setQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const containerRef = useRef(null)
  const navigate = useNavigate()

  const results = query.trim() ? searchModules(query) : []

  // Close the dropdown on an outside click, same pattern used by other
  // dismissible overlays in this app (e.g. the mobile nav drawer).
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const goToResult = (result) => {
    // Navigate to the SUBJECT tab only — never straight into the 3D
    // viewer. The topic is already listed as a module card once there;
    // the student clicks it themselves to open the viewer.
    //
    // `highlight=<topic id>` rides along on the same navigation so ARLab
    // knows which module card to scroll to and briefly glow — using the
    // stable concept id (result.id), not the display title.
    const separator = result.subjectRoute.includes('?') ? '&' : '?'
    navigate(`${result.subjectRoute}${separator}highlight=${encodeURIComponent(result.id)}`)
    setQuery('')
    setIsOpen(false)
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      setIsOpen(false)
      e.currentTarget.blur()
    } else if (e.key === 'Enter' && results.length > 0) {
      goToResult(results[0])
    }
  }

  return (
    <div ref={containerRef} style={{ position: 'relative', flex: 1, maxWidth: '420px' }}>
      <Search
        size={15}
        className="text-espresso-500"
        style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)' }}
      />
      <input
        type="text"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setIsOpen(true)
        }}
        onFocus={() => setIsOpen(true)}
        onKeyDown={handleKeyDown}
        placeholder="Search concepts, materials, quizzes…"
        aria-label="Search learning modules"
        className="w-full bg-white border border-cream-300 rounded-full text-[13px] text-espresso-900 outline-none transition-colors duration-150 focus:border-magenta-400 focus:ring-2 focus:ring-magenta-100"
        style={{ padding: '9px 14px 9px 38px', boxSizing: 'border-box' }}
      />

      {isOpen && query.trim() && (
        <div
          className="absolute bg-white border border-cream-300 rounded-2xl shadow-soft"
          style={{
            top: 'calc(100% + 6px)',
            left: 0,
            right: 0,
            maxHeight: '320px',
            overflowY: 'auto',
            overflowX: 'hidden',
            zIndex: 40,
            boxSizing: 'border-box',
          }}
        >
          {results.length === 0 ? (
            <div className="text-[13px] text-espresso-500" style={{ padding: '14px 16px' }}>
              No results found.
            </div>
          ) : (
            results.map((result) => (
              <button
                key={result.id}
                type="button"
                onClick={() => goToResult(result)}
                className="w-full text-left hover:bg-magenta-50 transition-colors duration-150 flex items-center justify-between gap-2"
                style={{ padding: '10px 16px' }}
              >
                <span className="text-[13px] font-medium text-espresso-900 truncate">{result.title}</span>
                <span
                  className="text-[11px] font-semibold text-marigold-700 bg-marigold-50 rounded-full flex-shrink-0"
                  style={{ padding: '2px 8px' }}
                >
                  {result.subject}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}

export default GlobalSearch

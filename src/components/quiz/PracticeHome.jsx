import React, { useEffect, useState } from 'react'
import { Sparkles, ChevronRight } from 'lucide-react'
import * as practiceService from '../../services/practiceService'
import { useIsMobile } from '../../hooks/useMediaQuery'

const formatWhen = (iso) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/**
 * PracticeHome
 * -------------
 * The "AI Practice" block at the top of the Quiz page: start a new AI-generated quiz
 * (from a topic or from the student's own materials) and re-open recent results.
 * The module quizzes below it are unchanged.
 */
export const PracticeHome = ({ onCreate, onOpenAttempt, refreshKey }) => {
  const [attempts, setAttempts] = useState([])
  const [loadError, setLoadError] = useState(false)
  // Mobile: the newest result only, until "View all" shows the whole history the API returns. Desktop is unchanged (latest 5).
  const isMobile = useIsMobile()
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    let cancelled = false
    practiceService
      .listAttempts()
      .then((list) => !cancelled && (setAttempts(list), setLoadError(false)))
      .catch(() => !cancelled && setLoadError(true))
    return () => {
      cancelled = true
    }
  }, [refreshKey])

  return (
    <div style={{ marginBottom: '28px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
        <span aria-hidden="true" className="rounded-full bg-marigold-500" style={{ width: '4px', height: '16px' }} />
        <Sparkles size={16} className="text-marigold-700" />
        <h2 className="font-bold text-espresso-900 tracking-tight" style={{ fontSize: '17px' }}>AI Practice</h2>
      </div>

      <button
        type="button"
        onClick={onCreate}
        className="w-full text-left rounded-2xl border border-cream-300 bg-marigold-50 shadow-soft hover:shadow-card-hover hover:-translate-y-0.5 hover:border-marigold-300 transition-all duration-200"
        style={{ padding: '18px', display: 'flex', alignItems: 'center', gap: '14px' }}
      >
        <div className="rounded-xl flex items-center justify-center text-white bg-gradient-to-br from-marigold-400 to-orange-600 flex-shrink-0" style={{ width: '38px', height: '38px' }}>
          <Sparkles size={18} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="font-bold text-[14px] text-espresso-900">Create a practice quiz</div>
          <div className="text-[12px] text-espresso-500">Pick any topic, or build it from your own uploaded materials.</div>
        </div>
        <ChevronRight size={18} className="text-espresso-400 flex-shrink-0" />
      </button>

      {loadError && (
        <p className="text-[12px] text-espresso-500" style={{ marginTop: '10px' }}>Your recent practice results couldn't be loaded right now.</p>
      )}
      {attempts.length > 0 && (() => {
        const sorted = [...attempts].sort((a, b) => (new Date(b.takenAt).getTime() || 0) - (new Date(a.takenAt).getTime() || 0)) // newest first
        const visible = isMobile ? (showAll ? sorted : sorted.slice(0, 1)) : sorted.slice(0, 5)
        return (
        <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div className="text-[12px] font-semibold text-espresso-500">Recent practice</div>
          {visible.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => onOpenAttempt(a.id)}
              className="bg-white border border-cream-300 hover:border-marigold-300 rounded-xl text-left transition-colors duration-150"
              style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '9px 14px' }}
            >
              <span className="flex-1 text-[13px] font-medium text-espresso-900 truncate">{a.topic || 'Practice quiz'}</span>
              <span className="rounded-full font-semibold bg-marigold-100 text-marigold-800" style={{ fontSize: '10px', padding: '3px 9px' }}>
                {a.score}/{a.total} · {a.accuracy}%
              </span>
              <span className="text-[11px] text-espresso-500">{formatWhen(a.takenAt)}</span>
            </button>
          ))}
          {isMobile && sorted.length > 1 && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              aria-expanded={showAll}
              className="text-[12.5px] font-semibold text-magenta-700 bg-magenta-50 border border-magenta-200 rounded-xl hover:bg-magenta-100 transition-colors duration-150"
              style={{ minHeight: '40px' }}
            >
              {showAll ? 'Show less' : `View all (${sorted.length})`}
            </button>
          )}
        </div>
        )
      })()}
    </div>
  )
}

export default PracticeHome

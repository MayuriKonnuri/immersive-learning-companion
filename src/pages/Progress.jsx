import React, { useEffect, useState } from 'react'
import { BookOpenCheck, Compass, Trophy, TrendingUp } from 'lucide-react'
import PageHeader from '../components/layout/PageHeader'
import AiTutorProgress from '../components/progress/AiTutorProgress'
import useQuizPerformance from '../hooks/useQuizPerformance'
import { useIsMobile } from '../hooks/useMediaQuery'
import {
  getAllModuleProgress,
  COMPLETION_THRESHOLD,
  PROGRESS_CHANGED_EVENT,
} from '../utils/progressStore'

/**
 * Progress
 * ---------
 * Two parts only:
 *   A. General progress summary — four numbers: Modules Explored, Modules Completed, Total Quizzes Given,
 *      Average Score.
 *   B. AI Tutor Progress — strengths & areas to improve, concept mastery, mistake review, what to practice next.
 * Quiz Performance and the Recent Performance chart live on the Quizzes page.
 *
 * Module numbers come from the student's recorded module milestones (progressStore, same calculation as before).
 * The two quiz numbers come from the shared backend read of completed quizzes (module quizzes + submitted AI
 * Practice, each attempt counted once, every score normalised to a percentage) — the same source Home uses.
 */
export const Progress = () => {
  const [moduleProgress, setModuleProgress] = useState(() => getAllModuleProgress())
  const { data: quizPerf } = useQuizPerformance()
  const isMobile = useIsMobile() // mobile: the four metrics form a 2x2 grid

  useEffect(() => {
    const refresh = () => setModuleProgress(getAllModuleProgress())
    refresh()
    window.addEventListener(PROGRESS_CHANGED_EVENT, refresh)
    window.addEventListener('storage', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.removeEventListener(PROGRESS_CHANGED_EVENT, refresh)
      window.removeEventListener('storage', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  const modulesExplored = moduleProgress.filter((entry) => entry.percentage > 0).length
  const modulesCompleted = moduleProgress.filter((entry) => entry.percentage >= COMPLETION_THRESHOLD).length

  const statCards = [
    { label: 'Modules Explored', value: String(modulesExplored), icon: Compass, tone: 'bg-marigold-100 text-marigold-800' },
    { label: 'Modules Completed', value: String(modulesCompleted), icon: BookOpenCheck, tone: 'bg-magenta-100 text-magenta-700' },
    { label: 'Total Quizzes Given', value: quizPerf ? String(quizPerf.completed.total) : '—', sub: 'Module + AI Practice', icon: Trophy, tone: 'bg-orange-100 text-orange-600' },
    {
      label: 'Average Score',
      value: quizPerf && quizPerf.averageScore !== null ? `${quizPerf.averageScore}%` : '—',
      sub: 'Module + AI Practice',
      icon: TrendingUp,
      tone: 'bg-magenta-100 text-magenta-700',
    },
  ]

  return (
    <div style={{ width: '100%', height: '100%', padding: '24px', boxSizing: 'border-box', overflowY: 'auto', overflowX: 'hidden', backgroundColor: '#FAF7F0' }}>
      <div style={{ width: '100%', maxWidth: '900px', margin: '0 auto' }}>
        <PageHeader icon={TrendingUp} title="Progress" subtitle="A quick look at how your learning is going." />

        {/* A. General progress summary */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(auto-fit, minmax(160px, 1fr))',
            gap: isMobile ? '10px' : '16px',
            marginBottom: '8px',
          }}
        >
          {statCards.map(({ label, value, sub, icon: Icon, tone }, index) => {
            const cardBg = index % 2 === 0 ? 'bg-magenta-50' : 'bg-marigold-50'
            return (
              <div key={label} className={`${cardBg} rounded-2xl border border-cream-300 shadow-soft hover:shadow-card-hover transition-shadow duration-200`} style={{ padding: isMobile ? '14px' : '18px', minWidth: 0, boxSizing: 'border-box' }}>
                <div className={`rounded-xl flex items-center justify-center ${tone}`} style={{ width: '34px', height: '34px', marginBottom: '10px' }}>
                  <Icon size={16} />
                </div>
                <div className="font-bold text-espresso-900" style={{ fontSize: '22px' }}>
                  {value}
                </div>
                <div className="text-[12px] text-espresso-500" style={{ overflowWrap: 'anywhere' }}>{label}</div>
                {sub && <div className="text-[11px] text-espresso-400" style={{ marginTop: '2px' }}>{sub}</div>}
              </div>
            )
          })}
        </div>

        {/* B. AI Tutor progress */}
        <AiTutorProgress />
      </div>
    </div>
  )
}

export default Progress

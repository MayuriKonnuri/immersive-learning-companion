import React, { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Trophy, TrendingUp, BarChart3 } from 'lucide-react'
import ScoreBarChart from '../charts/ScoreBarChart'
import useQuizPerformance from '../../hooks/useQuizPerformance'
import { attemptLabel } from '../../utils/quizLabels'
import { useIsMobile } from '../../hooks/useMediaQuery'

const card = 'bg-white rounded-2xl border border-cream-300 shadow-soft'
const pct = (v) => (v === null || v === undefined ? '—' : `${v}%`)

/**
 * QuizPerformance — overall performance across BOTH quiz systems (module quizzes + submitted AI Practice).
 * Numbers come from the shared backend service, so they match the Progress page and AI Tutor Progress.
 */
export const QuizPerformance = ({ refreshKey = 0 }) => {
  const navigate = useNavigate()
  const isMobile = useIsMobile() // mobile: the two stat cards sit side by side
  const { data, error, loading, reload } = useQuizPerformance(refreshKey)

  const items = useMemo(
    () => (data ? data.recent.map((a) => ({ id: a.id, label: attemptLabel(a), type: a.source, percentage: a.percentage, takenAt: a.takenAt, correct: a.correct, total: a.total, adaptive: a.adaptive })) : []),
    [data]
  )

  const header = (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
      <span aria-hidden="true" className="rounded-full bg-[#701A75]" style={{ width: '4px', height: '16px' }} />
      <BarChart3 size={16} className="text-magenta-700" />
      <h2 className="font-bold text-espresso-900 tracking-tight" style={{ fontSize: '17px' }}>Quiz Performance</h2>
    </div>
  )

  let body
  if (error && !data) {
    body = (
      <div role="alert" className={`${card} text-[13px] text-espresso-900`} style={{ padding: '18px' }}>
        <p style={{ marginBottom: '10px' }}>{error}</p>
        <button type="button" onClick={reload} className="bg-gradient-to-r from-marigold-500 to-magenta-600 text-white font-semibold rounded-2xl" style={{ padding: '8px 16px', fontSize: '13px' }}>Try again</button>
      </div>
    )
  } else if (loading && !data) {
    body = <div className={`${card} text-[13px] text-espresso-500`} style={{ padding: '18px' }}>Loading your quiz performance…</div>
  } else if (data.completed.total === 0) {
    body = (
      <div className={card} style={{ padding: '18px' }}>
        <div className="font-semibold text-[13.5px] text-espresso-900" style={{ marginBottom: '4px' }}>No completed quizzes yet</div>
        <p className="text-[13px] text-espresso-500">Submit a quiz below — a module quiz or an AI Practice quiz — and your scores will appear here.</p>
      </div>
    )
  } else {
    const c = data.completed
    const stats = [
      { label: 'Quizzes Completed', value: String(c.total), sub: `${c.module} module · ${c.aiPractice} AI Practice`, icon: Trophy, tone: 'bg-orange-100 text-orange-600', bg: 'bg-magenta-50' },
      { label: 'Average Score', value: pct(data.averageScore), sub: `Module ${pct(data.moduleAverage)} · AI Practice ${pct(data.aiPracticeAverage)}`, icon: TrendingUp, tone: 'bg-magenta-100 text-magenta-700', bg: 'bg-marigold-50' },
    ]
    body = (
      <>
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(auto-fit, minmax(220px, 1fr))', gap: isMobile ? '10px' : '16px', marginBottom: '16px' }}>
          {stats.map(({ label, value, sub, icon: Icon, tone, bg }) => (
            <div key={label} className={`${bg} rounded-2xl border border-cream-300 shadow-soft`} style={{ padding: isMobile ? '12px' : '18px', minWidth: 0, boxSizing: 'border-box' }}>
              <div className={`rounded-xl flex items-center justify-center ${tone}`} style={{ width: '34px', height: '34px', marginBottom: '10px' }}><Icon size={16} /></div>
              <div className="font-bold text-espresso-900" style={{ fontSize: '22px' }}>{value}</div>
              <div className="text-[12px] text-espresso-500" style={{ overflowWrap: 'anywhere' }}>{label}</div>
              <div className="text-[11px] text-espresso-400" style={{ marginTop: '2px', overflowWrap: 'anywhere' }}>{sub}</div>
            </div>
          ))}
        </div>
        <div className={card} style={{ padding: '16px 18px' }}>
          <div className="font-bold text-[14px] text-espresso-900">Recent performance</div>
          <p className="text-[12px] text-espresso-500" style={{ margin: '2px 0 12px' }}>
            Score of your {items.length === 1 ? 'completed quiz' : `last ${items.length} completed quizzes`}, oldest to newest. Hover or tap a bar for details.
          </p>
          <ScoreBarChart items={items} ariaLabel="Scores of your most recent completed quizzes" />
        </div>
        {data.unscored > 0 && <p className="text-[11px] text-espresso-400" style={{ marginTop: '8px' }}>{data.unscored} older record{data.unscored === 1 ? '' : 's'} without a usable score {data.unscored === 1 ? 'is' : 'are'} not included.</p>}
        <button type="button" onClick={() => navigate('/progress')} className="text-[12px] font-medium text-marigold-800 underline" style={{ marginTop: '8px' }}>See your full progress</button>
      </>
    )
  }

  return (
    <section aria-label="Quiz performance" style={{ marginBottom: '28px' }}>
      {header}
      {body}
    </section>
  )
}

export default QuizPerformance

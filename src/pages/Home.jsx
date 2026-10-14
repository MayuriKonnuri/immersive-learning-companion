import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Upload, Box, Sparkles, CheckSquare, FileText, Network, GitBranch, Flame, TrendingUp, ArrowRight, CalendarDays } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useIsMobile } from '../hooks/useMediaQuery'
import { AR_LAB_SUBJECTS } from '../data/arLabData'
import useQuizPerformance from '../hooks/useQuizPerformance'
import {
  getAllModuleProgress,
  COMPLETION_THRESHOLD,
  PROGRESS_CHANGED_EVENT,
} from '../utils/progressStore'

const QUICK_ACTIONS = [
  {
    label: 'Upload material',
    desc: 'Add a new PDF or deck',
    icon: Upload,
    to: '/materials',
    iconBg: 'bg-gradient-to-br from-marigold-400 to-orange-600',
    cardClass: 'bg-marigold-50 border-marigold-200 hover:border-marigold-400',
  },
  {
    label: 'Open 3D / AR Lab',
    desc: 'Jump straight into 3D',
    icon: Box,
    to: '/ar-lab',
    iconBg: 'bg-gradient-to-br from-magenta-600 to-[#701A75]',
    cardClass: 'bg-magenta-50 border-magenta-200 hover:border-magenta-400',
  },
  {
    label: 'Ask the AI Tutor',
    desc: 'Get a quick explanation',
    icon: Sparkles,
    to: '/ai-tutor',
    iconBg: 'bg-gradient-to-br from-orange-500 to-marigold-600',
    cardClass: 'bg-marigold-50 border-marigold-200 hover:border-marigold-400',
  },
  {
    label: 'Take a quiz',
    desc: 'Test what you remember',
    icon: CheckSquare,
    to: '/quizzes',
    iconBg: 'bg-gradient-to-br from-magenta-500 to-marigold-500',
    cardClass: 'bg-magenta-50 border-magenta-200 hover:border-magenta-400',
  },
]

// Everything below the quick actions is derived from AR_LAB_SUBJECTS (the
// same subject/module data searchIndex.js and ARLab.jsx already use) plus
// the student's own recorded activity in progressStore.js — nothing here
// is hardcoded per-subject, so a future module or subject just shows up
// automatically once it exists in arLabData.ts.

// Icon shown per subject — keyed by subjectId so it stays correct even
// if a subject's display title changes. Falls back to a generic module
// icon for any future subject that isn't listed here yet.
const SUBJECT_ICON = {
  computer_networks: Network,
  dsa: GitBranch,
}
const DEFAULT_SUBJECT_ICON = Box

const SUBJECT_BADGE_CLASS = {
  computer_networks: 'bg-marigold-100 text-marigold-800',
  dsa: 'bg-magenta-100 text-magenta-700',
}
const DEFAULT_BADGE_CLASS = 'bg-magenta-100 text-magenta-700'

const MAX_CONTINUE_LEARNING_CARDS = 4

/** Every concept across every subject, with its subject attached — the same flattening searchIndex.js already does. */
const ALL_CONCEPTS = AR_LAB_SUBJECTS.flatMap((subject) =>
  subject.concepts.map((concept) => ({ ...concept, subjectTitle: subject.title }))
)

const findConcept = (moduleId) => ALL_CONCEPTS.find((c) => c.id === moduleId) || null

export const Home = () => {
  const { user, activity } = useAuth()
  const navigate = useNavigate()
  const firstName = (user?.name || 'there').trim().split(' ')[0]
  // Mobile gets a compact presentation (previews + 2-column grids). Desktop keeps the original layout untouched.
  const isMobile = useIsMobile()
  const [showAllContinue, setShowAllContinue] = useState(false)

  // Re-read on mount (covers the normal "explore a module -> come back to
  // Home" flow via route change) and again on the progress-changed event
  // (covers staying on Home in another tab/window, or a same-tab update
  // without a remount) — see progressStore.js.
  const [moduleProgress, setModuleProgress] = useState(() => getAllModuleProgress())
  // Average quiz score = mean of every COMPLETED quiz's own percentage, module quizzes and AI Practice quizzes together,
  // computed once by the backend (each attempt counted once). It re-reads when a quiz finishes and when the tab regains focus.
  // (It used to be read from a browser-side cache that holds only the latest result per module quiz and never saw AI Practice.)
  const { data: quizPerf } = useQuizPerformance()

  useEffect(() => {
    const refresh = () => {
      setModuleProgress(getAllModuleProgress())
    }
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

  // CONTINUE LEARNING — only modules the student has actually opened,
  // most recently touched first, capped so the grid doesn't run away.
  // `allContinueLearning` is the complete, already recency-sorted list (getAllModuleProgress sorts by updatedAt).
  // Desktop shows its first MAX_CONTINUE_LEARNING_CARDS as before; mobile shows the newest one until "View all" is tapped.
  const allContinueLearning = useMemo(() => {
    return moduleProgress
      .filter((entry) => entry.percentage > 0)
      .map((entry) => {
        const concept = findConcept(entry.moduleId)
        if (!concept) return null
        return {
          moduleId: entry.moduleId,
          title: concept.title,
          subject: concept.subjectTitle,
          subjectId: concept.subjectId,
          progress: entry.percentage,
          // Reuses the exact search "locate + highlight" deep link
          // (see GlobalSearch.jsx / ARLab.jsx) rather than a second
          // navigation mechanism — landing on this module's card,
          // already highlighted, inside its subject.
          to: `/ar-lab?subject=${concept.subjectId}&highlight=${concept.id}`,
        }
      })
      .filter(Boolean)
  }, [moduleProgress])

  const continueLearning = isMobile
    ? showAllContinue
      ? allContinueLearning
      : allContinueLearning.slice(0, 1)
    : allContinueLearning.slice(0, MAX_CONTINUE_LEARNING_CARDS)

  // MODULES COMPLETED — fully explored (100%) modules only; opening a
  // module alone never counts.
  const modulesCompleted = useMemo(
    () => moduleProgress.filter((entry) => entry.percentage >= COMPLETION_THRESHOLD).length,
    [moduleProgress]
  )

  // EXPLORE SUBJECTS — Computer Networks + DSA, counts read straight off
  // arLabData.ts so this updates itself the moment a module is added.
  const exploreSubjects = useMemo(
    () =>
      AR_LAB_SUBJECTS.map((subject) => ({
        id: subject.id,
        label: subject.title,
        desc: `${subject.concepts.length} interactive module${subject.concepts.length === 1 ? '' : 's'}`,
        icon: SUBJECT_ICON[subject.id] || DEFAULT_SUBJECT_ICON,
        to: `/ar-lab?subject=${subject.id}`,
      })),
    []
  )

  const statStrip = [
    { label: 'Daily streak', value: activity ? String(activity.currentStreak) : '—', icon: Flame, tone: 'text-orange-600 bg-orange-50' },
    // Desktop shows Active Days in the top bar (hidden on mobile), so this tile is mobile-only.
    { label: 'Active days', value: activity ? String(activity.activeDays) : '—', icon: CalendarDays, tone: 'text-marigold-800 bg-marigold-50', mobileOnly: true },
    { label: 'Modules completed', value: String(modulesCompleted), icon: Box, tone: 'text-magenta-700 bg-magenta-50' },
    {
      label: 'Avg. quiz score',
      value: !quizPerf || quizPerf.averageScore === null ? '—' : `${quizPerf.averageScore}%`,
      icon: TrendingUp,
      tone: 'text-marigold-800 bg-marigold-50',
    },
  ]

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        padding: '24px',
        boxSizing: 'border-box',
        overflowY: 'auto',
        overflowX: 'hidden',
        backgroundColor: '#FAF7F0',
      }}
    >
      <div style={{ width: '100%', maxWidth: '1152px', margin: '0 auto' }}>
        {/* Hero — same gradient as the AR Lab banner, so this reads as
            the same brand rather than a different, plainer product. */}
        <div
          className="hero-gradient-banner text-white"
          style={{
            width: '100%',
            marginBottom: '20px',
            padding: 'clamp(18px, 5vw, 28px) clamp(18px, 5vw, 32px)',
            boxSizing: 'border-box',
            borderRadius: '28px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '20px',
          }}
        >
          <div style={{ maxWidth: '560px' }}>
            <h1 className="font-bold tracking-tight" style={{ fontSize: '24px', marginBottom: '8px' }}>
              Welcome back, {firstName} 👋
            </h1>
            <p className="text-white/85" style={{ fontSize: '14px', lineHeight: 1.6 }}>
              Here's where you left off — pick something up or start something new.
            </p>
          </div>
          {/* Mobile: a tidy 2x2 grid (streak, active days, modules, score). Desktop: the original wrapping row. */}
          <div
            style={isMobile ? { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '10px', width: '100%' } : { display: 'flex', gap: '10px', flexWrap: 'wrap' }}
          >
            {statStrip.filter((tile) => isMobile || !tile.mobileOnly).map(({ label, value, icon: Icon }) => (
              <div
                key={label}
                className="bg-white/12 backdrop-blur-sm border border-white/20 rounded-2xl text-white"
                style={{ padding: isMobile ? '10px 12px' : '10px 16px', minWidth: isMobile ? 0 : '110px', boxSizing: 'border-box' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
                  <Icon size={13} className="text-marigold-200" />
                  <span className="text-[10.5px] font-semibold uppercase tracking-wide text-white/70">{label}</span>
                </div>
                <div className="font-bold" style={{ fontSize: '18px' }}>{value}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Quick actions — deliberately varied card treatments (plain
            white, tinted magenta, tinted marigold) rather than one
            identical style repeated four times. */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))',
            gap: isMobile ? '10px' : '14px',
            marginBottom: '32px',
          }}
        >
          {QUICK_ACTIONS.map(({ label, desc, icon: Icon, to, iconBg, cardClass }) => (
            <button
              key={label}
              type="button"
              onClick={() => navigate(to)}
              className={`text-left rounded-2xl border shadow-soft hover:shadow-card-hover hover:-translate-y-0.5 transition-all duration-200 ${cardClass}`}
              style={{ padding: isMobile ? '14px' : '18px', boxSizing: 'border-box', minHeight: isMobile ? '116px' : undefined, minWidth: 0 }}
            >
              <div
                className={`${iconBg} rounded-xl flex items-center justify-center text-white`}
                style={{ width: '38px', height: '38px', marginBottom: '12px' }}
              >
                <Icon size={18} />
              </div>
              <div className="font-bold text-[14px] text-espresso-900" style={{ overflowWrap: 'anywhere' }}>{label}</div>
              <div className="text-[12px] text-espresso-500" style={{ overflowWrap: 'anywhere' }}>{desc}</div>
            </button>
          ))}
        </div>

        {/* Continue learning */}
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: '14px' }}>
          <h2 className="font-bold text-espresso-900 tracking-tight" style={{ fontSize: '17px' }}>
            Continue Learning
          </h2>
          {isMobile ? (
            // Mobile: reveal the rest of the history in place (nothing is navigated away from or deleted).
            allContinueLearning.length > 1 && (
              <button
                type="button"
                onClick={() => setShowAllContinue((v) => !v)}
                aria-expanded={showAllContinue}
                className="flex items-center gap-1 text-[12.5px] font-semibold text-magenta-700 hover:text-magenta-800"
                style={{ minHeight: '40px', padding: '0 4px' }}
              >
                {showAllContinue ? 'Show less' : `View all (${allContinueLearning.length})`} <ArrowRight size={13} style={{ transform: showAllContinue ? 'rotate(-90deg)' : 'rotate(90deg)' }} />
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={() => navigate('/ar-lab')}
              className="flex items-center gap-1 text-[12.5px] font-semibold text-magenta-700 hover:text-magenta-800"
            >
              View all <ArrowRight size={13} />
            </button>
          )}
        </div>
        {continueLearning.length === 0 ? (
          <div
            className="bg-magenta-50 rounded-2xl border border-cream-300 shadow-soft"
            style={{ padding: '20px', marginBottom: '32px' }}
          >
            <p className="text-[13px] text-espresso-500">
              Start exploring an interactive module to see your progress here.
            </p>
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))',
              gap: '16px',
              marginBottom: '32px',
            }}
          >
            {continueLearning.map(({ moduleId, title, subject, subjectId, to, progress }, index) => {
              const Icon = SUBJECT_ICON[subjectId] || DEFAULT_SUBJECT_ICON
              const badgeClass = SUBJECT_BADGE_CLASS[subjectId] || DEFAULT_BADGE_CLASS
              const cardBg = index % 2 === 0 ? 'bg-magenta-50' : 'bg-marigold-50'
              return (
                <div
                  key={moduleId}
                  onClick={() => navigate(to)}
                  className={`${cardBg} rounded-2xl border border-cream-300 shadow-soft cursor-pointer hover:shadow-card-hover hover:-translate-y-0.5 hover:border-marigold-300 transition-all duration-200`}
                  style={{ padding: '18px', boxSizing: 'border-box' }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div className="bg-gradient-to-br from-magenta-500 to-marigold-500 rounded-xl flex items-center justify-center text-white" style={{ width: '38px', height: '38px' }}>
                        <Icon size={18} />
                      </div>
                      <div>
                        <div className="font-bold text-[14px] text-espresso-900">{title}</div>
                        <span className={`inline-block rounded-full font-semibold ${badgeClass}`} style={{ fontSize: '10.5px', padding: '2px 8px', marginTop: '2px' }}>
                          {subject}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="w-full bg-cream-200 rounded-full" style={{ height: '6px', overflow: 'hidden' }}>
                    <div
                      className="h-full bg-gradient-to-r from-magenta-600 to-marigold-500 rounded-full"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-espresso-500" style={{ marginTop: '6px' }}>
                    {progress}% explored
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Explore subjects */}
        <h2 className="font-bold text-espresso-900 tracking-tight" style={{ fontSize: '17px', marginBottom: '14px' }}>
          Explore Subjects
        </h2>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))',
            gap: isMobile ? '10px' : '14px',
          }}
        >
          {exploreSubjects.map(({ id, label, desc, icon: Icon, to }, index) => {
            // Alternates the accent the same way the old static list did
            // (magenta / marigold / magenta / marigold…) rather than
            // hardcoding it per subject.
            const isMagenta = index % 2 === 0
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigate(to)}
                className={`text-left rounded-2xl border shadow-soft hover:shadow-card-hover hover:-translate-y-0.5 transition-all duration-200 ${
                  isMagenta ? 'bg-magenta-50 border-cream-300 hover:border-magenta-300' : 'bg-marigold-50 border-cream-300 hover:border-marigold-300'
                }`}
                style={{ padding: isMobile ? '12px' : '16px', boxSizing: 'border-box', minWidth: 0 }}
              >
                <Icon size={18} className={isMagenta ? 'text-magenta-600' : 'text-marigold-700'} style={{ marginBottom: '8px' }} />
                <div className="font-bold text-[13px] text-espresso-900" style={{ overflowWrap: 'anywhere' }}>{label}</div>
                <div className="text-[11px] text-espresso-500" style={{ overflowWrap: 'anywhere' }}>{desc}</div>
              </button>
            )
          })}
          <button
            type="button"
            onClick={() => navigate('/materials')}
            className="text-left rounded-2xl border shadow-soft hover:shadow-card-hover hover:-translate-y-0.5 transition-all duration-200 bg-magenta-50 border-cream-300 hover:border-magenta-300"
            style={{ padding: isMobile ? '12px' : '16px', boxSizing: 'border-box', minWidth: 0 }}
          >
            <FileText size={18} className="text-magenta-600" style={{ marginBottom: '8px' }} />
            <div className="font-bold text-[13px] text-espresso-900">My Materials</div>
            <div className="text-[11px] text-espresso-500">Uploaded notes & PDFs</div>
          </button>
          <button
            type="button"
            onClick={() => navigate('/ar-lab')}
            className="text-left rounded-2xl border shadow-soft hover:shadow-card-hover hover:-translate-y-0.5 transition-all duration-200 bg-marigold-50 border-cream-300 hover:border-marigold-300"
            style={{ padding: isMobile ? '12px' : '16px', boxSizing: 'border-box', minWidth: 0 }}
          >
            <Box size={18} className="text-marigold-700" style={{ marginBottom: '8px' }} />
            <div className="font-bold text-[13px] text-espresso-900">3D / AR Lab</div>
            <div className="text-[11px] text-espresso-500">All interactive modules</div>
          </button>
        </div>
      </div>
    </div>
  )
}

export default Home

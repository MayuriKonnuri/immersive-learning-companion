import React, { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, XCircle, CheckSquare, Network, GitBranch } from 'lucide-react'
import PageHeader from '../components/layout/PageHeader'
import { AR_LAB_SUBJECTS } from '../data/arLabData'
import { QUIZ_BANK } from '../data/quizData'
import { recordQuizAttempt, readQuizAttempts, PROGRESS_CHANGED_EVENT } from '../utils/progressStore'
import QuizPerformance from '../components/quiz/QuizPerformance'
import PracticeHome from '../components/quiz/PracticeHome'
import PracticeSetup from '../components/quiz/PracticeSetup'
import PracticeRunner from '../components/quiz/PracticeRunner'
import PracticeResults from '../components/quiz/PracticeResults'
import * as practiceService from '../services/practiceService'
import { useIsMobile } from '../hooks/useMediaQuery'

// Everything below is derived from AR_LAB_SUBJECTS (the same subject/module
// data ARLab.jsx, searchIndex.js, and Home.jsx already use) plus QUIZ_BANK
// (src/data/quizData.js), keyed by the exact same moduleId — nothing here
// is a hardcoded subject/module list. Every module in AR_LAB_SUBJECTS gets a
// card that launches AI Practice; a QUIZ_BANK entry is only needed by the
// legacy static quiz runner (kept for compatibility), not to appear here.

const SUBJECT_ICON = {
  computer_networks: Network,
  dsa: GitBranch,
}
const DEFAULT_SUBJECT_ICON = CheckSquare

// Alternates by subject index the same way Home's "Explore Subjects" does,
// rather than hardcoding a color per subject name.
const ACCENTS = ['magenta', 'marigold']

/** [{ id, title, accent, quizzes: [{ id, moduleId, title, subjectId, subjectTitle, questions }] }] */
const QUIZZES_BY_SUBJECT = AR_LAB_SUBJECTS.map((subject, index) => ({
  id: subject.id,
  title: subject.title,
  accent: ACCENTS[index % ACCENTS.length],
  quizzes: subject.concepts
    .map((concept) => ({
      id: concept.id,
      moduleId: concept.id,
      title: concept.title,
      subjectId: subject.id,
      subjectTitle: subject.title,
      questions: QUIZ_BANK[concept.id]?.questions ?? [],
    })),
})).filter((group) => group.quizzes.length > 0)

const ALL_QUIZZES = QUIZZES_BY_SUBJECT.flatMap((group) => group.quizzes.map((quiz) => ({ ...quiz, accent: group.accent })))

const QuizRunner = ({ quiz, onExit }) => {
  const [step, setStep] = useState(0)
  const [selected, setSelected] = useState(null)
  const [score, setScore] = useState(0)
  const [finished, setFinished] = useState(false)

  const question = quiz.questions[step]
  const isCorrect = selected === question.correctIndex

  const handleSelect = (index) => {
    if (selected !== null) return
    setSelected(index)
    if (index === question.correctIndex) setScore((s) => s + 1)
  }

  const handleNext = () => {
    if (step + 1 < quiz.questions.length) {
      setStep((s) => s + 1)
      setSelected(null)
    } else {
      setFinished(true)
      // Frontend-only persistence (see progressStore.js) — the SAME
      // quiz-attempt system Home's "Avg. quiz score" already reads from.
      // quizId is the module's stable id (matches arLabData/searchIndex),
      // not its display name, so this stays correct if a title changes.
      recordQuizAttempt(quiz.moduleId, quiz.subjectId, score, quiz.questions.length)
    }
  }

  if (finished) {
    const finishedBg = quiz.accent === 'magenta' ? 'bg-magenta-50' : 'bg-marigold-50'
    return (
      <div className={`${finishedBg} rounded-2xl border border-cream-300 shadow-soft text-center`} style={{ padding: '32px' }}>
        <CheckCircle2 size={36} className="text-emerald-500" style={{ margin: '0 auto 12px' }} />
        <h2 className="font-bold text-espresso-900" style={{ fontSize: '20px' }}>
          {score} / {quiz.questions.length} correct
        </h2>
        <p className="text-sm text-espresso-500" style={{ margin: '6px 0 20px' }}>
          Nice work on {quiz.title}.
        </p>
        <button
          type="button"
          onClick={onExit}
          className="bg-gradient-to-r from-marigold-500 to-magenta-600 text-white font-semibold rounded-2xl"
          style={{ padding: '10px 20px' }}
        >
          Back to Quizzes
        </button>
      </div>
    )
  }

  const questionBg = quiz.accent === 'magenta' ? 'bg-magenta-50' : 'bg-marigold-50'
  return (
    <div className={`${questionBg} rounded-2xl border border-cream-300 shadow-soft`} style={{ padding: '24px' }}>
      <div className="text-[12px] font-semibold text-espresso-500" style={{ marginBottom: '10px' }}>
        Question {step + 1} of {quiz.questions.length}
      </div>
      <h2 className="font-bold text-espresso-900" style={{ fontSize: '16px', marginBottom: '18px' }}>
        {question.prompt}
      </h2>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {question.options.map((option, index) => {
          const isSelected = selected === index
          const showCorrect = selected !== null && index === question.correctIndex
          const showWrong = isSelected && !isCorrect

          return (
            <button
              key={option}
              type="button"
              onClick={() => handleSelect(index)}
              className={`text-left rounded-2xl border transition-colors duration-150 ${
                showCorrect
                  ? 'border-emerald-500 bg-emerald-50'
                  : showWrong
                    ? 'border-magenta-500 bg-magenta-50'
                    : 'border-cream-300 hover:bg-cream-200'
              }`}
              style={{ padding: '12px 14px' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="text-[13.5px] text-espresso-900">{option}</span>
                {showCorrect && <CheckCircle2 size={16} className="text-emerald-600" />}
                {showWrong && <XCircle size={16} className="text-magenta-600" />}
              </div>
            </button>
          )
        })}
      </div>

      {selected !== null && (
        <button
          type="button"
          onClick={handleNext}
          className="bg-gradient-to-r from-marigold-500 to-magenta-600 text-white font-semibold rounded-2xl"
          style={{ padding: '10px 20px', marginTop: '20px' }}
        >
          {step + 1 < quiz.questions.length ? 'Next Question' : 'See Results'}
        </button>
      )}
    </div>
  )
}

export const Quizzes = () => {
  const isMobile = useIsMobile() // mobile-only compact module cards; desktop cards are unchanged
  const [activeQuizId, setActiveQuizId] = useState(null)
  const [attempts, setAttempts] = useState(() => readQuizAttempts())
  // AI practice (migrated Test & Practice): { view: 'setup' } | { view: 'run', quiz, adaptive } | { view: 'result', result }
  const location = useLocation()
  const navigate = useNavigate()
  // The Progress page can send a student here with a module/topic to practice: { practice: { module?, topic?, difficulty? } };
  // a Company JD in My Materials sends { practice: { jd: { id, company, role } } } for JD-targeted questions.
  const [practice, setPractice] = useState(() => {
    const wanted = location.state?.practice
    return wanted ? { view: 'setup', module: wanted.module || null, jd: wanted.jd || null, initialTopic: wanted.topic || '', initialDifficulty: wanted.difficulty || '' } : null
  })
  const [practiceRefresh, setPracticeRefresh] = useState(0)
  const [practiceError, setPracticeError] = useState(null)
  // Latest AI practice result per module: { [moduleId]: { accuracy, ... } } — kept apart from the static-quiz scores in `attempts`.
  const [moduleStats, setModuleStats] = useState({})
  const activeQuiz = ALL_QUIZZES.find((q) => q.id === activeQuizId) || null

  // Saved results arrive from the backend shortly after login/refresh.
  useEffect(() => {
    const refresh = () => setAttempts(readQuizAttempts())
    window.addEventListener(PROGRESS_CHANGED_EVENT, refresh)
    return () => window.removeEventListener(PROGRESS_CHANGED_EVENT, refresh)
  }, [])

  const handleExit = () => {
    setActiveQuizId(null)
    // Picks up the attempt that was just recorded (or any other tab's
    // writes) so the "Last score" badge on the card grid is current
    // the moment the student lands back on it.
    setAttempts(readQuizAttempts())
  }

  // Consume the hand-off so a page refresh doesn't reopen the setup screen.
  useEffect(() => {
    if (location.state?.practice) navigate(location.pathname, { replace: true, state: null })
  }, [location, navigate])

  // AI practice results for the module cards (refreshed whenever the student comes back from a quiz).
  useEffect(() => {
    let cancelled = false
    practiceService
      .getModuleStats()
      .then((list) => !cancelled && setModuleStats(Object.fromEntries(list.map((m) => [m.moduleId, m]))))
      .catch(() => {}) // badges are optional; cards still open without them
    return () => {
      cancelled = true
    }
  }, [practiceRefresh])

  // A module card opens the AI Practice setup with that module's subject and topic preselected.
  const startModulePractice = (quiz) =>
    setPractice({ view: 'setup', module: { id: quiz.moduleId, title: quiz.title, subjectId: quiz.subjectId, subjectTitle: quiz.subjectTitle } })

  const exitPractice = () => {
    setPractice(null)
    setPracticeError(null)
    setPracticeRefresh((n) => n + 1)
  }

  const openPastAttempt = async (id) => {
    setPracticeError(null)
    try {
      setPractice({ view: 'result', result: await practiceService.getAttempt(id) })
    } catch (err) {
      setPracticeError(practiceService.friendlyTutorError(err))
    }
  }

  return (
    <div style={{ width: '100%', height: '100%', padding: '24px', boxSizing: 'border-box', overflowY: 'auto', backgroundColor: '#FAF7F0' }}>
      <div style={{ width: '100%', maxWidth: '900px', margin: '0 auto' }}>
        {practice ? (
          <>
            <button
              type="button"
              onClick={exitPractice}
              className="flex items-center gap-1.5 text-[13px] font-medium text-espresso-500 hover:text-espresso-900 transition-colors duration-150"
              style={{ marginBottom: '16px' }}
            >
              <ArrowLeft size={15} /> Back
            </button>
            <div style={{ maxWidth: '760px' }}>
              {practice.view === 'setup' && <PracticeSetup module={practice.module} jd={practice.jd} initialTopic={practice.initialTopic} initialDifficulty={practice.initialDifficulty} onStart={(quiz) => setPractice({ view: 'run', quiz, adaptive: null })} />}
              {practice.view === 'run' && (
                <PracticeRunner
                  key={practice.quiz.id}
                  quiz={practice.quiz}
                  adaptive={practice.adaptive}
                  onFinished={(result) => setPractice({ view: 'result', result })}
                  onExit={exitPractice}
                />
              )}
              {practice.view === 'result' && (
                <PracticeResults
                  result={practice.result}
                  onNewQuiz={() => setPractice({ view: 'setup' })}
                  onAdaptive={(round) =>
                    setPractice({ view: 'run', quiz: round.quiz, adaptive: { concept: round.quiz.adaptive?.concept, level: round.level, explanation: round.explanation } })
                  }
                  onBack={exitPractice}
                />
              )}
            </div>
          </>
        ) : activeQuiz ? (
          <>
            <button
              type="button"
              onClick={handleExit}
              className="flex items-center gap-1.5 text-[13px] font-medium text-espresso-500 hover:text-espresso-900 transition-colors duration-150"
              style={{ marginBottom: '16px' }}
            >
              <ArrowLeft size={15} /> Back
            </button>
            <div style={{ maxWidth: '760px' }}>
              <QuizRunner quiz={activeQuiz} onExit={handleExit} />
            </div>
          </>
        ) : (
          <>
            <PageHeader icon={CheckSquare} title="Quizzes" subtitle="Test what you remember from each module." />

            {practiceError && (
              <div role="alert" className="bg-red-50 text-red-700 border border-red-200 text-[12.5px]" style={{ borderRadius: '12px', padding: '8px 12px', marginBottom: '14px' }}>
                {practiceError}
              </div>
            )}
            <QuizPerformance refreshKey={practiceRefresh} />
            <PracticeHome onCreate={() => setPractice({ view: 'setup' })} onOpenAttempt={openPastAttempt} refreshKey={practiceRefresh} />

            {QUIZZES_BY_SUBJECT.length === 0 ? (
              <div className="bg-white rounded-2xl border border-cream-300 shadow-soft" style={{ padding: '20px' }}>
                <p className="text-[13px] text-espresso-500">No quizzes are available yet.</p>
              </div>
            ) : (
              QUIZZES_BY_SUBJECT.map((group) => {
                const Icon = SUBJECT_ICON[group.id] || DEFAULT_SUBJECT_ICON
                const isMagenta = group.accent === 'magenta'
                return (
                  <div key={group.id} style={{ marginBottom: '28px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
                      <span
                        aria-hidden="true"
                        className={`rounded-full ${isMagenta ? 'bg-magenta-600' : 'bg-marigold-500'}`}
                        style={{ width: '4px', height: '16px' }}
                      />
                      <Icon size={16} className={isMagenta ? 'text-magenta-700' : 'text-marigold-700'} />
                      <h2 className="font-bold text-espresso-900 tracking-tight" style={{ fontSize: '17px' }}>
                        {group.title}
                      </h2>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(auto-fit, minmax(min(140px, 100%), 1fr))' : 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))', gap: isMobile ? '10px' : '16px' }}>
                      {group.quizzes.map((quiz) => {
                        const bestAttempt = attempts[quiz.id]
                        const aiResult = moduleStats[quiz.moduleId]
                        return (
                          <button
                            key={quiz.id}
                            type="button"
                            onClick={() => startModulePractice(quiz)}
                            className={`text-left rounded-2xl border shadow-soft hover:shadow-card-hover hover:-translate-y-0.5 transition-all duration-200 ${
                              isMagenta ? 'bg-magenta-50 border-cream-300 hover:border-magenta-300' : 'bg-marigold-50 border-cream-300 hover:border-marigold-300'
                            }`}
                            style={{ padding: isMobile ? '12px' : '18px', minWidth: 0, boxSizing: 'border-box', ...(isMobile ? { display: 'flex', flexDirection: 'column' } : null) }}
                          >
                            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: isMobile ? 0 : '12px', ...(isMobile ? { order: 2, marginTop: '8px' } : null) }}>
                              {!isMobile && (
                              <div
                                className={`rounded-xl flex items-center justify-center text-white ${
                                  isMagenta ? 'bg-gradient-to-br from-magenta-600 to-[#701A75]' : 'bg-gradient-to-br from-marigold-400 to-orange-600'
                                }`}
                                style={{ width: '38px', height: '38px' }}
                              >
                                <Icon size={18} />
                              </div>
                              )}
                              {aiResult ? (
                                <span
                                  className={`rounded-full font-semibold ${isMagenta ? 'bg-magenta-100 text-magenta-700' : 'bg-marigold-100 text-marigold-800'}`}
                                  style={{ fontSize: '10px', padding: '3px 9px' }}
                                >
                                  {isMobile ? `${aiResult.accuracy}%` : `Practice: ${aiResult.accuracy}%`}
                                </span>
                              ) : bestAttempt ? (
                                <span
                                  className={`rounded-full font-semibold ${isMagenta ? 'bg-magenta-100 text-magenta-700' : 'bg-marigold-100 text-marigold-800'}`}
                                  style={{ fontSize: '10px', padding: '3px 9px' }}
                                >
                                  {isMobile ? `${bestAttempt.percentage}%` : `Last score: ${bestAttempt.percentage}%`}
                                </span>
                              ) : (
                                <span
                                  className="rounded-full font-semibold bg-cream-200 text-espresso-500"
                                  style={{ fontSize: '10px', padding: '3px 9px' }}
                                >
                                  Not attempted
                                </span>
                              )}
                            </div>
                            <div className="font-bold text-[14px] text-espresso-900" style={{ overflowWrap: 'anywhere', order: 1 }}>{quiz.title}</div>
                            {/* The subject heading above already gives this context, so mobile cards don't repeat it. */}
                            {!isMobile && (
                              <div className="text-[12px] text-espresso-500">
                                {quiz.subjectTitle} · AI practice
                              </div>
                            )}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })
            )}
          </>
        )}
      </div>
    </div>
  )
}

export default Quizzes

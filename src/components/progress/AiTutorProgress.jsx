import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Sparkles, Trophy, AlertCircle, Lightbulb } from 'lucide-react'
import ConceptLineChart from '../charts/ConceptLineChart'
import { getModule } from '../../utils/quizLabels'
import { PROGRESS_CHANGED_EVENT } from '../../utils/progressStore'
import * as aiProgressService from '../../services/aiProgressService'
import { friendlyTutorError } from '../../services/tutorService'

const card = 'bg-white rounded-2xl border border-cream-300 shadow-soft'
const primaryBtn = 'bg-gradient-to-r from-marigold-500 to-magenta-600 text-white font-semibold rounded-2xl'
const ghostBtn = 'text-[12px] font-medium rounded-full border border-marigold-200 bg-marigold-50 text-marigold-800 hover:bg-marigold-100 transition-colors duration-150'

const when = (iso) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

const SubHeading = ({ icon: Icon, children, hint }) => (
  <div style={{ margin: '26px 0 12px' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
      <Icon size={15} className="text-magenta-700" />
      <h3 className="font-bold text-espresso-900" style={{ fontSize: '15px' }}>{children}</h3>
    </div>
    {hint && <p className="text-[12px] text-espresso-500" style={{ margin: '3px 0 0 23px' }}>{hint}</p>}
  </div>
)

/**
 * AiTutorProgress — Section B of the Progress page. It shows exactly four things:
 *   1. Strengths and areas to improve (each area comes with a short, data-based explanation)
 *   2. Concept mastery (average of a concept's completed-attempt scores)
 *   3. Mistake review
 *   4. What to practice next
 * Everything comes from GET /api/progress/ai-tutor (the signed-in student's own stored data). The view reloads when a
 * quiz is finished (progress-changed event) and when the tab regains focus, so new results appear without a refresh.
 * Modules are named from AR_LAB_SUBJECTS by their stable ids; nothing is guessed from topic text.
 */
export const AiTutorProgress = () => {
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const alive = useRef(true)

  const load = useCallback(async () => {
    try {
      const next = await aiProgressService.getAiTutorProgress()
      if (!alive.current) return
      setData(next)
      setError(null)
    } catch (err) {
      if (alive.current) setError(friendlyTutorError(err))
    }
  }, [])

  useEffect(() => {
    alive.current = true
    load()
    window.addEventListener(PROGRESS_CHANGED_EVENT, load)
    window.addEventListener('focus', load)
    return () => {
      alive.current = false
      window.removeEventListener(PROGRESS_CHANGED_EVENT, load)
      window.removeEventListener('focus', load)
    }
  }, [load])

  const moduleTitle = (id) => getModule(id)?.title || id.replace(/_/g, ' ')
  const practiceModule = (moduleId, difficulty) => {
    const m = getModule(moduleId)
    if (!m) return navigate('/quizzes')
    navigate('/quizzes', { state: { practice: { module: m, difficulty } } })
  }
  const practiceTopic = (topic, difficulty) => navigate('/quizzes', { state: { practice: { topic, difficulty } } })

  const sectionHeader = (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
      <span aria-hidden="true" className="rounded-full bg-[#701A75]" style={{ width: '4px', height: '16px' }} />
      <h2 className="font-bold text-espresso-900 tracking-tight" style={{ fontSize: '17px' }}>AI Tutor Progress</h2>
    </div>
  )

  if (error && !data) {
    return (
      <section aria-label="AI Tutor progress" style={{ marginTop: '36px' }}>
        {sectionHeader}
        <div role="alert" className={`${card} text-[13px] text-espresso-900`} style={{ padding: '18px' }}>
          <p style={{ marginBottom: '10px' }}>{error}</p>
          <button type="button" onClick={load} className={primaryBtn} style={{ padding: '8px 16px', fontSize: '13px' }}>Try again</button>
        </div>
      </section>
    )
  }

  if (!data) {
    return (
      <section aria-label="AI Tutor progress" style={{ marginTop: '36px' }}>
        {sectionHeader}
        <div className={`${card} text-[13px] text-espresso-500`} style={{ padding: '18px' }}>Loading your AI Tutor progress…</div>
      </section>
    )
  }

  const { practice, concepts, strengths, needsPractice, mistakes, recommendations, rules, overallMastery } = data

  if (practice.attempts === 0 && mistakes.total === 0 && concepts.length === 0) {
    return (
      <section aria-label="AI Tutor progress" style={{ marginTop: '36px' }}>
        {sectionHeader}
        <div className={card} style={{ padding: '20px' }}>
          <div className="font-semibold text-[13.5px] text-espresso-900" style={{ marginBottom: '4px' }}>No AI Tutor activity yet</div>
          <p className="text-[13px] text-espresso-500" style={{ marginBottom: '14px' }}>
            Take an AI practice quiz — your strengths, concept mastery, mistakes and next steps will appear here.
          </p>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => navigate('/quizzes')} className={primaryBtn} style={{ padding: '9px 18px', fontSize: '13px' }}>Start AI Practice</button>
            <button type="button" onClick={() => navigate('/ai-tutor')} className="text-[13px] font-medium rounded-2xl border border-cream-300 bg-white text-espresso-700 hover:bg-cream-200" style={{ padding: '9px 18px' }}>Open AI Tutor</button>
          </div>
        </div>
      </section>
    )
  }

  const masteryPoints = [...concepts]
    .sort((a, b) => a.topic.localeCompare(b.topic) || a.concept.localeCompare(b.concept)) // fixed, repeatable order
    .map((c) => ({ key: c.topic + '|' + c.concept, label: c.concept, topic: c.topic, value: c.mastery, enough: c.status !== 'insufficient', questions: c.questions, attempts: c.attempts }))

  const recText = (r) => {
    switch (r.kind) {
      case 'weak-module':
        return `Practice ${moduleTitle(r.moduleId)} again — ${r.accuracy}% accuracy over ${r.attempts} quizzes.`
      case 'weak-concept':
        return `${r.concept} (${r.topic}) is still shaky at ${r.mastery}% mastery. A short ${r.suggestedDifficulty.toLowerCase()} round can help.`
      case 'repeat-mistakes':
        return `You've missed ${r.concept} ${r.count} times. Review it with some easy practice.`
      case 'level-up':
        return `You're doing well on ${moduleTitle(r.moduleId)} (${r.accuracy}% over ${r.attempts} quizzes). Try ${r.suggestedDifficulty} difficulty next.`
      default:
        return ''
    }
  }
  const recAction = (r) => (r.moduleId ? practiceModule(r.moduleId, r.suggestedDifficulty) : practiceTopic(r.concept, r.suggestedDifficulty))

  return (
    <section aria-label="AI Tutor progress" style={{ marginTop: '36px' }}>
      {sectionHeader}
      <p className="text-[12.5px] text-espresso-500" style={{ margin: '-6px 0 16px' }}>
        Based on your submitted AI practice quizzes. Unsubmitted quizzes are not counted.
      </p>

      {/* 1. Strengths and areas to improve */}
      <SubHeading icon={Trophy} hint={`A concept is only called strong or needing practice after ${rules.minConceptQuestions}+ answered questions.`}>Strengths &amp; areas to improve</SubHeading>
      <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div className={card} style={{ flex: '1 1 260px', minWidth: 0, padding: '16px 18px' }}>
          <div className="font-bold text-[13.5px] text-espresso-900" style={{ marginBottom: '8px' }}>💪 Strengths</div>
          {strengths.length ? strengths.map((c) => (
            <div key={c.topic + c.concept} className="text-[13px] text-espresso-900" style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', padding: '3px 0' }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{c.concept}</span><span className="font-semibold text-emerald-700">{c.mastery}%</span></div>
          )) : <span className="text-[12.5px] text-espresso-500">Not enough practice yet to name a strength.</span>}
        </div>
        <div className={card} style={{ flex: '1 1 260px', minWidth: 0, padding: '16px 18px' }}>
          <div className="font-bold text-[13.5px] text-espresso-900" style={{ marginBottom: '8px' }}>🌱 Areas to improve</div>
          {needsPractice.length ? needsPractice.map((c, i) => (
            <div key={c.topic + c.concept} style={{ padding: '8px 0', borderTop: i ? '1px solid #efe8d8' : 'none' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <span className="text-[13px] font-semibold text-espresso-900" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{c.concept} <span className="font-normal text-espresso-500">({c.mastery}%)</span></span>
                <button type="button" onClick={() => practiceTopic(c.concept, c.mastery < 40 ? 'Easy' : 'Medium')} className={ghostBtn} style={{ padding: '6px 12px', minHeight: '32px', flexShrink: 0 }}>Practice</button>
              </div>
              {c.explanation && (
                <div className="text-[12px] text-espresso-600" style={{ marginTop: '4px', lineHeight: 1.5, overflowWrap: 'anywhere' }}>
                  <p>{c.explanation.summary}</p>
                  {c.explanation.reasons.map((r, k) => <p key={k} style={{ marginTop: '2px' }}>{r}</p>)}
                  {c.explanation.example && (
                    <p style={{ marginTop: '2px' }}>
                      <b>Example you missed:</b> “{c.explanation.example.q}”{c.explanation.example.correctAnswer ? ` — correct answer: ${c.explanation.example.correctAnswer}.` : ''}{c.explanation.example.whyWrong ? ` ${c.explanation.example.whyWrong}` : ''}
                    </p>
                  )}
                </div>
              )}
            </div>
          )) : <span className="text-[12.5px] text-espresso-500">Nothing flagged — or not enough practice yet to be sure.</span>}
        </div>
      </div>

      {/* 2. Concept mastery */}
      <SubHeading icon={Sparkles} hint="Each point is the average of your scores on that concept across your completed quizzes — so a retake that goes better lifts it. Hover or tap a point for details.">
        Concept mastery{overallMastery !== null ? ` · ${overallMastery}% average` : ''}
      </SubHeading>
      <div className={card} style={{ padding: '16px 18px' }}>
        {concepts.length > 0 ? (
          <ConceptLineChart points={masteryPoints} minQuestions={rules.minConceptQuestions} ariaLabel="Concept mastery by concept" />
        ) : (
          <p className="text-[12.5px] text-espresso-500">Concept mastery appears after you submit an AI practice quiz.</p>
        )}
      </div>

      {/* 3. Mistake review */}
      <SubHeading icon={AlertCircle} hint={mistakes.total > 0 ? `${mistakes.total} question${mistakes.total === 1 ? '' : 's'} missed so far.` : undefined}>Mistake review</SubHeading>
      {mistakes.total === 0 ? (
        <div className={card} style={{ padding: '16px 18px' }}>
          <p className="text-[12.5px] text-espresso-500">No mistakes recorded yet — questions you miss in AI practice will be listed here with explanations.</p>
        </div>
      ) : (
        <>
          {mistakes.frequent.length > 0 && (
            <div className={card} style={{ padding: '14px 18px', marginBottom: '12px' }}>
              <div className="font-bold text-[13px] text-espresso-900" style={{ marginBottom: '8px' }}>Most missed concepts</div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {mistakes.frequent.map((f) => (
                  <span key={f.topic + f.concept} className="rounded-full bg-magenta-50 border border-magenta-200 text-magenta-800 text-[12px]" style={{ padding: '3px 11px' }}>{f.concept} · {f.count}×</span>
                ))}
              </div>
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {mistakes.recent.map((m) => (
              <details key={m.id} className={card} style={{ padding: '12px 18px' }}>
                <summary className="text-[13px] font-medium text-espresso-900" style={{ cursor: 'pointer', overflowWrap: 'anywhere' }}>{m.q}</summary>
                <div className="text-[11.5px] text-espresso-500" style={{ margin: '6px 0' }}>
                  {m.moduleId ? `${moduleTitle(m.moduleId)} · ` : ''}{m.topic} › {m.concept} · {when(m.takenAt)}
                </div>
                <div className="text-[13px] text-espresso-900" style={{ lineHeight: 1.5, overflowWrap: 'anywhere' }}>
                  <p><b>Your answer:</b> {m.student ?? '(not answered)'}</p>
                  <p><b>Correct answer:</b> {m.correct}</p>
                  {m.whyRight && <p style={{ marginTop: '4px' }}><b>Why it works:</b> {m.whyRight}</p>}
                </div>
              </details>
            ))}
          </div>
        </>
      )}

      {/* 4. What to practice next */}
      <SubHeading icon={Lightbulb} hint="Suggestions based only on your recorded results.">What to Practice Next</SubHeading>
      {recommendations.length === 0 ? (
        <div className={card} style={{ padding: '16px 18px' }}>
          <p className="text-[12.5px] text-espresso-500">No suggestions yet — after a few more practice quizzes, the concepts and modules that need attention will be suggested here.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {recommendations.map((r, i) => (
            <div key={i} className="bg-marigold-50 rounded-2xl border border-cream-300" style={{ padding: '14px 18px', display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <span className="text-[13px] text-espresso-900" style={{ flex: '1 1 240px', minWidth: 0 }}>{recText(r)}</span>
              <button type="button" onClick={() => recAction(r)} className={primaryBtn} style={{ padding: '9px 16px', fontSize: '12.5px', minHeight: '40px' }}>
                {r.kind === 'level-up' ? `Try ${r.suggestedDifficulty}` : 'Practice now'}
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

export default AiTutorProgress

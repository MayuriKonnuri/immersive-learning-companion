import React, { useState } from 'react'
import { CheckCircle2, XCircle } from 'lucide-react'
import * as practiceService from '../../services/practiceService'

const emojiFor = (accuracy) => (accuracy >= 90 ? '🏆' : accuracy >= 70 ? '🎯' : accuracy >= 50 ? '🚀' : '🌱')

const Stat = ({ label, value }) => (
  <div className="bg-white border border-cream-300 rounded-2xl text-center" style={{ padding: '14px', flex: 1, minWidth: '110px' }}>
    <div className="text-[12px] text-espresso-500">{label}</div>
    <div className="font-bold text-espresso-900" style={{ fontSize: '20px' }}>{value}</div>
  </div>
)

const Card = ({ children }) => (
  <div className="bg-white border border-cream-300 rounded-2xl" style={{ padding: '16px 18px' }}>{children}</div>
)

/**
 * PracticeResults
 * ----------------
 * Score, topic performance, strengths / areas to grow, and the questions to revisit with the
 * AI's explanations. "Areas to grow" start adaptive practice (explanation -> Easy -> Medium -> Hard).
 */
export const PracticeResults = ({ result, onNewQuiz, onAdaptive, onBack }) => {
  const { attempt, strengths, grow, topicPerformance } = result
  const [busyConcept, setBusyConcept] = useState(null)
  const [error, setError] = useState(null)
  const minutes = Math.floor(attempt.seconds / 60)
  const secs = attempt.seconds % 60
  const correct = attempt.total - attempt.review.length

  const practice = async (concept, topic) => {
    if (busyConcept) return
    setBusyConcept(concept)
    setError(null)
    try {
      const round = await practiceService.startAdaptive({ concept, topic, docIds: attempt.materials?.length ? attempt.materials : undefined, ...(attempt.moduleId ? { moduleId: attempt.moduleId, subjectId: attempt.subjectId || undefined } : {}) })
      onAdaptive(round)
    } catch (err) {
      setError(practiceService.friendlyTutorError(err))
      setBusyConcept(null)
    }
  }

  const primary = 'bg-gradient-to-r from-marigold-500 to-magenta-600 text-white font-semibold rounded-2xl disabled:opacity-60 disabled:pointer-events-none'
  const secondary = 'text-[12.5px] font-medium rounded-full border border-marigold-200 bg-marigold-50 text-marigold-800 hover:bg-marigold-100 transition-colors duration-150 disabled:opacity-60 disabled:pointer-events-none'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div className="bg-marigold-50 rounded-2xl border border-cream-300 shadow-soft text-center" style={{ padding: '24px' }}>
        <div style={{ fontSize: '30px' }}>{emojiFor(attempt.accuracy)}</div>
        <h2 className="font-bold text-espresso-900" style={{ fontSize: '20px', marginTop: '4px' }}>{attempt.score} / {attempt.total} correct</h2>
        <p className="text-sm text-espresso-500" style={{ margin: '4px 0 0' }}>{attempt.topic}</p>
      </div>

      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
        <Stat label="Score" value={`${attempt.score}/${attempt.total}`} />
        <Stat label="Accuracy" value={`${attempt.accuracy}%`} />
        <Stat label="Time" value={attempt.seconds ? `${minutes}m ${secs}s` : '—'} />
      </div>

      <Card>
        <div className="font-bold text-[13.5px] text-espresso-900">Topic performance</div>
        {topicPerformance.map((t) => (
          <div key={t.topic} style={{ margin: '10px 0 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }} className="text-[12.5px] text-espresso-900">
              <span>{t.topic}</span>
              <span>{t.pct}% ({t.c}/{t.t})</span>
            </div>
            <div className="bg-cream-200 rounded-full" style={{ height: '6px', overflow: 'hidden', marginTop: '4px' }}>
              <div className="bg-gradient-to-r from-marigold-500 to-magenta-600" style={{ height: '100%', width: `${t.pct}%` }} />
            </div>
          </div>
        ))}
      </Card>

      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: '220px' }}>
          <Card>
            <div className="font-bold text-[13.5px] text-espresso-900" style={{ marginBottom: '8px' }}>💪 Strengths</div>
            {strengths.length ? (
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {strengths.map((c) => <span key={c} className="rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[12px]" style={{ padding: '3px 10px' }}>{c}</span>)}
              </div>
            ) : (
              <span className="text-[12.5px] text-espresso-500">Keep going — strengths will show up here.</span>
            )}
          </Card>
        </div>
        <div style={{ flex: 1, minWidth: '220px' }}>
          <Card>
            <div className="font-bold text-[13.5px] text-espresso-900" style={{ marginBottom: '8px' }}>🌱 Areas to grow</div>
            {grow.length ? (
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {grow.map((c) => (
                  <button key={c} type="button" onClick={() => practice(c)} disabled={!!busyConcept} className={secondary} style={{ padding: '4px 12px' }}>
                    {busyConcept === c ? 'Preparing…' : `${c} →`}
                  </button>
                ))}
              </div>
            ) : (
              <span className="text-[12.5px] text-espresso-500">Nothing to flag. Nice work!</span>
            )}
          </Card>
        </div>
      </div>

      {error && (
        <div role="alert" className="bg-red-50 text-red-700 border border-red-200 text-[12.5px]" style={{ borderRadius: '12px', padding: '8px 12px' }}>{error}</div>
      )}

      <Card>
        <div className="font-bold text-[13.5px] text-espresso-900" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <CheckCircle2 size={15} className="text-emerald-500" /> Answered correctly
          <span className="text-[12px] font-normal text-espresso-500">{correct} question{correct === 1 ? '' : 's'}</span>
        </div>
      </Card>

      {attempt.review.length > 0 && <h3 className="font-bold text-espresso-900" style={{ fontSize: '15px', marginTop: '6px' }}>Let’s understand the ones to revisit</h3>}
      {attempt.review.map((rv) => (
        <Card key={rv.i}>
          <div className="font-bold text-[13.5px] text-espresso-900" style={{ overflowWrap: 'anywhere' }}>{rv.q}</div>
          <div className="text-[11.5px] text-espresso-500" style={{ margin: '2px 0 10px' }}>{rv.topic} › {rv.concept} › {rv.subconcept}</div>
          <div className="text-[13px] bg-magenta-50 border border-magenta-200 rounded-xl" style={{ padding: '8px 12px', marginBottom: '6px', display: 'flex', gap: '8px' }}>
            <XCircle size={15} className="text-magenta-600 flex-shrink-0" style={{ marginTop: '2px' }} />
            <span><b>Your answer:</b> {rv.studentAnswer == null ? '(not answered)' : rv.options[rv.studentAnswer]}</span>
          </div>
          <div className="text-[13px] bg-emerald-50 border border-emerald-200 rounded-xl" style={{ padding: '8px 12px', display: 'flex', gap: '8px' }}>
            <CheckCircle2 size={15} className="text-emerald-600 flex-shrink-0" style={{ marginTop: '2px' }} />
            <span><b>Correct answer:</b> {rv.options[rv.correctAnswer]}</span>
          </div>
          <div className="text-[13px] text-espresso-900" style={{ marginTop: '10px', lineHeight: 1.5, display: 'flex', flexDirection: 'column', gap: '6px', overflowWrap: 'anywhere' }}>
            <p><b>Why that option doesn’t fit:</b> {rv.whyWrong}</p>
            <p><b>Why the correct answer works:</b> {rv.whyRight}</p>
            {rv.conceptNote && <p><b>The idea behind it:</b> {rv.conceptNote}</p>}
            {rv.example && <p><b>Simple example:</b> {rv.example}</p>}
            {rv.trick && <p>💡 <b>Memory trick:</b> {rv.trick}</p>}
          </div>
          <button type="button" onClick={() => practice(rv.concept, rv.topic)} disabled={!!busyConcept} className={secondary} style={{ padding: '4px 12px', marginTop: '10px' }}>
            {busyConcept === rv.concept ? 'Preparing…' : `Practice ${rv.concept}`}
          </button>
        </Card>
      ))}

      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '4px' }}>
        {result.quizAdaptive && (
          <button type="button" onClick={() => practice(result.quizAdaptive.concept)} disabled={!!busyConcept} className={primary} style={{ padding: '10px 20px' }}>
            Continue adaptive practice →
          </button>
        )}
        <button type="button" onClick={onNewQuiz} className={result.quizAdaptive ? 'text-[13px] font-medium rounded-2xl border border-cream-300 bg-white text-espresso-700 hover:bg-cream-200' : primary} style={{ padding: '10px 20px' }}>New practice quiz</button>
        <button type="button" onClick={onBack} className="text-[13px] font-medium rounded-2xl border border-cream-300 bg-white text-espresso-700 hover:bg-cream-200" style={{ padding: '10px 20px' }}>Back to Quizzes</button>
      </div>
    </div>
  )
}

export default PracticeResults

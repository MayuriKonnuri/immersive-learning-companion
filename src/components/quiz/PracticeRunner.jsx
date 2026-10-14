import React, { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import MarkdownText from '../tutor/MarkdownText'
import * as practiceService from '../../services/practiceService'

const LETTERS = 'ABCDEF'

/**
 * PracticeRunner
 * ---------------
 * Takes an AI practice quiz: answer in any order, move between questions, submit once.
 * Correct answers never reach the browser until the quiz is submitted and scored by the backend.
 * `adaptive` ({ concept, level, explanation }) is set for adaptive practice rounds.
 */
export const PracticeRunner = ({ quiz, adaptive, onFinished, onExit }) => {
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState(() => quiz.questions.map(() => null))
  const [confirm, setConfirm] = useState(null) // 'submit' | 'exit'
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const startedAt = useRef(Date.now())

  const total = quiz.questions.length
  const question = quiz.questions[index]
  const answered = answers.filter((a) => a !== null).length
  const unanswered = total - answered

  const pick = (i) => setAnswers((prev) => prev.map((a, k) => (k === index ? i : a)))

  const submit = async () => {
    if (submitting) return
    setSubmitting(true)
    setError(null)
    setConfirm(null)
    try {
      const result = await practiceService.submitAttempt(quiz.id, { answers, seconds: Math.round((Date.now() - startedAt.current) / 1000) })
      onFinished(result)
    } catch (err) {
      setError(practiceService.friendlyTutorError(err))
      setSubmitting(false)
    }
  }

  const navBtn = 'text-[13px] font-medium rounded-2xl border border-cream-300 bg-white text-espresso-700 hover:bg-cream-200 transition-colors duration-150 inline-flex items-center gap-1 disabled:opacity-40 disabled:pointer-events-none'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {adaptive && (
        <div className="bg-magenta-50 rounded-2xl border border-magenta-200" style={{ padding: '14px 18px' }}>
          <div className="font-bold text-[13px] text-espresso-900">🔄 Adaptive practice · {adaptive.concept} · {adaptive.level} level</div>
          {adaptive.explanation && (
            <details open={index === 0} style={{ marginTop: '6px' }}>
              <summary className="text-[12.5px] text-espresso-600 cursor-pointer">Quick explanation</summary>
              <div className="text-[13px] text-espresso-900" style={{ marginTop: '6px', lineHeight: 1.5 }}>
                <MarkdownText text={adaptive.explanation} />
              </div>
            </details>
          )}
        </div>
      )}

      <div className="bg-marigold-50 rounded-2xl border border-cream-300 shadow-soft" style={{ padding: '24px' }}>
        <div className="text-[12px] font-semibold text-espresso-500" style={{ marginBottom: '8px' }}>
          Question {index + 1} of {total} · {quiz.topic} · {answered}/{total} answered
        </div>
        <div className="bg-cream-200 rounded-full" style={{ height: '5px', marginBottom: '16px', overflow: 'hidden' }}>
          <div className="bg-gradient-to-r from-marigold-500 to-magenta-600" style={{ height: '100%', width: `${((index + 1) / total) * 100}%`, transition: 'width 150ms' }} />
        </div>

        <h2 className="font-bold text-espresso-900" style={{ fontSize: '16px', marginBottom: '16px', overflowWrap: 'anywhere' }}>{question.q}</h2>

        <div role="radiogroup" aria-label="Answer options" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {question.options.map((option, i) => {
            const on = answers[index] === i
            return (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => pick(i)}
                className={`text-left rounded-2xl border transition-colors duration-150 ${on ? 'border-marigold-500 bg-marigold-100' : 'border-cream-300 bg-white hover:bg-cream-200'}`}
                style={{ padding: '12px 14px' }}
              >
                <span className="text-[13.5px] text-espresso-900" style={{ overflowWrap: 'anywhere' }}>
                  <span className="font-semibold">{LETTERS[i]}.</span> {option}
                </span>
              </button>
            )
          })}
        </div>

        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', margin: '16px 0' }} aria-label="Question navigator">
          {quiz.questions.map((_, k) => (
            <button
              key={k}
              type="button"
              onClick={() => setIndex(k)}
              aria-label={`Go to question ${k + 1}`}
              aria-current={k === index}
              className={`text-[12px] font-semibold rounded-lg border ${
                k === index ? 'border-magenta-500 bg-magenta-100 text-magenta-800' : answers[k] !== null ? 'border-marigold-400 bg-marigold-100 text-marigold-900' : 'border-cream-300 bg-white text-espresso-500'
              }`}
              style={{ width: '30px', height: '30px' }}
            >
              {k + 1}
            </button>
          ))}
        </div>

        {error && (
          <div role="alert" className="bg-red-50 text-red-700 border border-red-200 text-[12.5px]" style={{ borderRadius: '12px', padding: '8px 12px', marginBottom: '12px' }}>{error}</div>
        )}

        {confirm ? (
          <div className="bg-white border border-cream-300 rounded-2xl" style={{ padding: '12px 14px', display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="text-[13px] text-espresso-900" style={{ flex: 1, minWidth: '180px' }}>
              {confirm === 'exit'
                ? 'Exit this quiz? Your answers will be lost.'
                : `${unanswered} question${unanswered > 1 ? 's are' : ' is'} unanswered. Submit anyway?`}
            </span>
            <button type="button" onClick={confirm === 'exit' ? onExit : submit} className="bg-gradient-to-r from-marigold-500 to-magenta-600 text-white font-semibold rounded-2xl" style={{ padding: '8px 16px', fontSize: '13px' }}>
              {confirm === 'exit' ? 'Exit' : 'Submit'}
            </button>
            <button type="button" onClick={() => setConfirm(null)} className={navBtn} style={{ padding: '8px 14px' }}>Keep going</button>
          </div>
        ) : (
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" onClick={() => setIndex((i) => i - 1)} disabled={index === 0} className={navBtn} style={{ padding: '9px 14px' }}>
              <ChevronLeft size={15} /> Previous
            </button>
            {index < total - 1 && (
              <button type="button" onClick={() => setIndex((i) => i + 1)} className={navBtn} style={{ padding: '9px 14px' }}>
                Next <ChevronRight size={15} />
              </button>
            )}
            <span style={{ flex: 1 }} />
            <button type="button" onClick={() => setConfirm('exit')} disabled={submitting} className={navBtn} style={{ padding: '9px 14px' }}>Exit</button>
            <button
              type="button"
              onClick={() => (unanswered ? setConfirm('submit') : submit())}
              disabled={submitting}
              className="bg-gradient-to-r from-marigold-500 to-magenta-600 text-white font-semibold rounded-2xl disabled:opacity-60 disabled:pointer-events-none"
              style={{ padding: '10px 20px' }}
            >
              {submitting ? 'Checking your answers…' : 'Submit quiz'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

export default PracticeRunner

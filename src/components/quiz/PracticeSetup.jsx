import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMaterials } from '../../context/MaterialsContext'
import { describeMaterialStatus } from '../../utils/materialStatus'
import * as practiceService from '../../services/practiceService'

const DIFFICULTIES = ['Easy', 'Medium', 'Hard', 'Mixed']
// New quizzes have 10 or 20 questions, or a custom whole number from 10 to 30 (the backend enforces the same rule).
const COUNTS = [10, 20]
const MIN_QUESTIONS = 10
const MAX_QUESTIONS = 30
const COUNT_ERROR = `Enter a whole number from ${MIN_QUESTIONS} to ${MAX_QUESTIONS}.`

/** -> the question count, or null when the choice is not valid (custom text must be digits only: no decimals, signs or exponents). */
const parseCount = (count, custom) => {
  const n = count === 'custom' ? (/^\d{1,3}$/.test(custom.trim()) ? Number(custom.trim()) : null) : count
  return Number.isInteger(n) && n >= MIN_QUESTIONS && n <= MAX_QUESTIONS ? n : null
}

const chip = (on) =>
  `min-h-[40px] text-[12.5px] font-medium rounded-full border transition-colors duration-150 ${
    on ? 'bg-marigold-100 border-marigold-400 text-marigold-900' : 'bg-white border-cream-300 text-espresso-600 hover:bg-cream-100'
  }`

/**
 * PracticeSetup
 * --------------
 * Quiz generator form: topic-based or material-based, difficulty, number of questions.
 * Materials come from the existing My Materials list; only fully prepared ones can be chosen.
 */
export const PracticeSetup = ({ onStart, initialMaterialIds = [], module = null, jd = null, initialTopic = '', initialDifficulty = '' }) => {
  const { materials: allMaterials } = useMaterials()
  // Company JDs have their own practice flow (the `jd` prop); the ordinary material picker lists study materials only.
  const materials = allMaterials.filter((m) => m.kind !== 'company_jd')
  const [mode, setMode] = useState('topic')
  const [topic, setTopic] = useState(initialTopic || '')
  const [difficulty, setDifficulty] = useState(DIFFICULTIES.includes(initialDifficulty) ? initialDifficulty : 'Mixed')
  const [count, setCount] = useState(10)
  const [custom, setCustom] = useState('')
  const [selected, setSelected] = useState(initialMaterialIds)
  const [topics, setTopics] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    practiceService
      .getMeta()
      .then((meta) => !cancelled && setTopics(meta.topics || []))
      .catch(() => {}) // suggestions are optional
    return () => {
      cancelled = true
    }
  }, [])

  const n = parseCount(count, custom)
  const readyIds = new Set(materials.filter((m) => describeMaterialStatus(m).ready).map((m) => m.id))
  const chosen = selected.filter((id) => readyIds.has(id))

  const toggle = (id) => setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 20 ? prev : [...prev, id]))

  const submit = async (e) => {
    e.preventDefault()
    if (busy) return
    if (n === null) return setError(COUNT_ERROR)
    if (!module && !jd && mode === 'topic' && !topic.trim()) return setError('Enter a topic for your quiz.')
    if (!module && !jd && mode === 'material' && !chosen.length) return setError('Choose at least one material that is ready, or switch to a topic quiz.')
    setBusy(true)
    setError(null)
    try {
      // A module card fixes the quiz to that module: stable ids are stored, the title (with its subject) steers the questions.
      const body = jd
        ? { mode: 'material', docIds: [jd.id], topic: `${jd.role} at ${jd.company}`, difficulty, n }
        : module
        ? { mode: 'topic', topic: `${module.title} (${module.subjectTitle})`, difficulty, n, moduleId: module.id, subjectId: module.subjectId }
        : { mode, topic, docIds: mode === 'material' ? chosen : undefined, difficulty, n }
      const quiz = await practiceService.createQuiz(body)
      onStart(quiz)
    } catch (err) {
      setError(practiceService.friendlyTutorError(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="bg-marigold-50 rounded-2xl border border-cream-300 shadow-soft" style={{ padding: '24px' }}>
      <h2 className="font-bold text-espresso-900" style={{ fontSize: '17px', marginBottom: '4px' }}>{jd ? `Practice: ${jd.role} at ${jd.company}` : module ? `Practice: ${module.title}` : 'Create a practice quiz'}</h2>
      <p className="text-[12.5px] text-espresso-500" style={{ marginBottom: '18px' }}>Questions are written by the AI Tutor and checked when you submit.</p>

      {jd && (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '18px' }} aria-label="Selected job description">
          <span className="rounded-full bg-magenta-100 text-magenta-800 font-semibold text-[12px]" style={{ padding: '4px 12px' }}>Company JD</span>
          <span className="rounded-full bg-marigold-100 text-marigold-900 font-semibold text-[12px]" style={{ padding: '4px 12px', overflowWrap: 'anywhere' }}>{jd.company} · {jd.role}</span>
        </div>
      )}

      {module && (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '18px' }} aria-label="Selected module">
          <span className="rounded-full bg-magenta-100 text-magenta-800 font-semibold text-[12px]" style={{ padding: '4px 12px' }}>{module.subjectTitle}</span>
          <span className="rounded-full bg-marigold-100 text-marigold-900 font-semibold text-[12px]" style={{ padding: '4px 12px' }}>{module.title}</span>
        </div>
      )}

      {!module && !jd && <div style={{ display: 'flex', gap: '8px', marginBottom: '14px' }}>
        <button type="button" onClick={() => setMode('topic')} aria-pressed={mode === 'topic'} className={chip(mode === 'topic')} style={{ padding: '6px 14px' }}>💡 Topic quiz</button>
        <button type="button" onClick={() => setMode('material')} aria-pressed={mode === 'material'} className={chip(mode === 'material')} style={{ padding: '6px 14px' }}>📄 From my materials</button>
      </div>}

      {!module && !jd && <input
        type="text"
        value={topic}
        maxLength={120}
        list="practice-topics"
        onChange={(e) => setTopic(e.target.value)}
        placeholder={mode === 'topic' ? 'Topic, e.g. Deadlocks in Operating Systems' : 'Focus (optional), e.g. Chapter 3'}
        aria-label={mode === 'topic' ? 'Topic' : 'Focus (optional)'}
        className="w-full bg-white border border-cream-300 rounded-xl text-[13.5px] text-espresso-900 outline-none focus:border-marigold-500"
        style={{ padding: '10px 14px', boxSizing: 'border-box', marginBottom: '14px' }}
      />}
      {!module && !jd && <datalist id="practice-topics">{topics.map((t) => <option key={t} value={t} />)}</datalist>}

      {!module && !jd && mode === 'material' && (
        <div style={{ marginBottom: '14px' }}>
          <div className="text-[12.5px] font-semibold text-espresso-900" style={{ marginBottom: '6px' }}>Build the quiz from</div>
          {materials.length === 0 ? (
            <p className="text-[12.5px] text-espresso-500">
              You haven't uploaded any materials yet. Add files in <Link to="/materials" className="underline font-medium text-marigold-800">My Materials</Link>.
            </p>
          ) : (
            <div className="bg-white border border-cream-300" style={{ borderRadius: '12px', padding: '4px', maxHeight: '190px', overflowY: 'auto' }}>
              {materials.map((m) => {
                const status = describeMaterialStatus(m)
                return (
                  <label
                    key={m.id}
                    className={status.ready ? 'hover:bg-cream-100' : ''}
                    style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 8px', borderRadius: '8px', cursor: status.ready ? 'pointer' : 'not-allowed', opacity: status.ready ? 1 : 0.6 }}
                  >
                    <input type="checkbox" checked={selected.includes(m.id)} disabled={!status.ready} onChange={() => toggle(m.id)} />
                    <span className="text-[13px] text-espresso-900 truncate" style={{ flex: 1, minWidth: 0 }}>{m.name}</span>
                    {!status.ready && <span className="text-[11.5px] text-espresso-500 flex-shrink-0">{status.label}</span>}
                  </label>
                )
              })}
            </div>
          )}
        </div>
      )}

      <div className="text-[12.5px] font-semibold text-espresso-900" style={{ marginBottom: '6px' }}>Difficulty</div>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '14px' }}>
        {DIFFICULTIES.map((d) => (
          <button key={d} type="button" onClick={() => setDifficulty(d)} aria-pressed={difficulty === d} className={chip(difficulty === d)} style={{ padding: '6px 14px' }}>{d}</button>
        ))}
      </div>

      <div className="text-[12.5px] font-semibold text-espresso-900" style={{ marginBottom: '6px' }}>Number of questions</div>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '18px' }}>
        {COUNTS.map((c) => (
          <button key={c} type="button" onClick={() => setCount(c)} aria-pressed={count === c} className={chip(count === c)} style={{ padding: '6px 14px' }}>{c}</button>
        ))}
        <button type="button" onClick={() => setCount('custom')} aria-pressed={count === 'custom'} className={chip(count === 'custom')} style={{ padding: '6px 14px' }}>Custom</button>
        {count === 'custom' && (
          <input
            type="number"
            min={MIN_QUESTIONS}
            max={MAX_QUESTIONS}
            step={1}
            inputMode="numeric"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder={`${MIN_QUESTIONS}–${MAX_QUESTIONS}`}
            aria-label={`Number of questions (${MIN_QUESTIONS} to ${MAX_QUESTIONS})`}
            className="bg-white border border-cream-300 rounded-xl text-[13px] outline-none focus:border-marigold-500"
            style={{ padding: '8px 10px', width: '96px', minHeight: '40px' }}
          />
        )}
      </div>

      {error && (
        <div role="alert" className="bg-red-50 text-red-700 border border-red-200 text-[12.5px]" style={{ borderRadius: '12px', padding: '8px 12px', marginBottom: '14px' }}>{error}</div>
      )}

      <button
        type="submit"
        disabled={busy}
        className="bg-gradient-to-r from-marigold-500 to-magenta-600 text-white font-semibold rounded-2xl disabled:opacity-60 disabled:pointer-events-none"
        style={{ padding: '10px 20px' }}
      >
        {busy ? 'Generating your quiz…' : 'Generate quiz'}
      </button>
    </form>
  )
}

export default PracticeSetup

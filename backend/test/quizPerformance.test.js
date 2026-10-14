// Pure-logic tests for the shared completed-quiz aggregation (no database, no network).
const test = require('node:test')
const assert = require('node:assert/strict')
const { normalizePercentage, normalizeAttempts, summarize } = require('../services/tutor/quizPerformanceService')

const d = (day) => new Date(Date.UTC(2026, 9, day, 10))
const mod = (id, quizId, correct, total, day, pct) => ({ _id: id, quizId, subject: 'dsa', correct, total, percentage: pct ?? Math.round((correct / total) * 100), takenAt: d(day) })
const ai = (id, score, total, day, extra = {}) => ({ _id: id, topic: 'Topic ' + id, score, total, accuracy: Math.round((score / total) * 100), createdAt: d(day), ...extra })

test('normalizePercentage: computed from counts for both systems; stored value only as fallback; invalid -> null', () => {
  assert.equal(normalizePercentage(4, 5, 12), 80) // counts win over a wrong stored value
  assert.equal(normalizePercentage(0, 5, 0), 0) // a genuine 0% is a score, not "missing"
  assert.equal(normalizePercentage(undefined, undefined, 67.4), 67) // old row without counts
  assert.equal(normalizePercentage(7, 5, undefined), null) // impossible counts and no fallback
  assert.equal(normalizePercentage(null, 0, undefined), null)
  assert.equal(normalizePercentage(3, 4, 250), 75)
})

test('mixed systems: counts both, averages normalized percentages, keeps breakdowns', () => {
  const { attempts } = normalizeAttempts([mod('m1', 'stack', 5, 5, 1)], [ai('a1', 4, 5, 2), ai('a2', 2, 3, 3)])
  const s = summarize(attempts)
  assert.deepEqual(s.completed, { total: 3, module: 1, aiPractice: 2 })
  assert.equal(s.averageScore, Math.round((100 + 80 + 67) / 3)) // 82: mean of per-attempt percentages, not of raw marks
  assert.equal(s.moduleAverage, 100)
  assert.equal(s.aiPracticeAverage, 74) // (80 + 67) / 2 = 73.5 -> 74
})

test('only-module, only-AI and no-attempt users', () => {
  const onlyModule = summarize(normalizeAttempts([mod('m1', 'stack', 3, 5, 1)], []).attempts)
  assert.deepEqual([onlyModule.completed.total, onlyModule.aiPracticeAverage, onlyModule.moduleAverage], [1, null, 60])
  const onlyAi = summarize(normalizeAttempts([], [ai('a1', 1, 4, 1)]).attempts)
  assert.deepEqual([onlyAi.completed.total, onlyAi.moduleAverage, onlyAi.aiPracticeAverage], [1, null, 25])
  const none = summarize(normalizeAttempts([], []).attempts)
  assert.deepEqual(none.completed, { total: 0, module: 0, aiPractice: 0 })
  assert.equal(none.averageScore, null) // unavailable, not 0
  assert.deepEqual([none.recent, none.modules], [[], []])
})

test('a genuine 0% counts and averages as 0, not as missing', () => {
  const s = summarize(normalizeAttempts([], [ai('a1', 0, 5, 1), ai('a2', 5, 5, 2)]).attempts)
  assert.equal(s.completed.total, 2)
  assert.equal(s.averageScore, 50)
  assert.equal(s.recent[0].percentage, 0)
})

test('rows without a usable score are not counted and are reported; missing dates fall back truthfully', () => {
  const bad = { _id: 'x1', quizId: 'q', correct: 9, total: 3 } // impossible counts, no stored percentage
  const noDate = { _id: 'x2', quizId: 'q2', subject: 'dsa', correct: 1, total: 2, percentage: 50 }
  const { attempts, unscored } = normalizeAttempts([bad, noDate], [])
  assert.equal(unscored, 1)
  assert.equal(attempts.length, 1)
  assert.equal(attempts[0].takenAt, null) // no invented date
})

test('recent: most recent N, chronological (oldest -> newest); AI-only list excludes module quizzes', () => {
  const rows = Array.from({ length: 12 }, (_, i) => ai('a' + i, 3, 5, i + 1))
  const { attempts } = normalizeAttempts([mod('m1', 'stack', 5, 5, 20)], rows)
  const s = summarize(attempts)
  assert.equal(s.recent.length, 10)
  assert.deepEqual([s.recent[0].id, s.recent[9].id], ['ai:a3', 'module:m1'])
  assert.ok(s.recent.every((a, i, arr) => i === 0 || arr[i - 1].takenAt <= a.takenAt))
  assert.ok(s.recentAiPractice.every((a) => a.source === 'ai') && s.recentAiPractice.length === 10)
})

test('module aggregation: stable ids, both sources, adaptive excluded, no double counting', () => {
  const { attempts } = normalizeAttempts(
    [mod('m1', 'stack', 4, 5, 1)],
    [ai('a1', 5, 5, 2, { moduleId: 'stack', subjectId: 'dsa' }), ai('a2', 1, 5, 3, { moduleId: 'stack', subjectId: 'dsa', adaptive: { concept: 'LIFO', level: 'Easy' } }), ai('a3', 2, 5, 4)]
  )
  const s = summarize(attempts)
  assert.equal(s.completed.total, 4) // adaptive and unassigned attempts still count overall
  assert.equal(s.modules.length, 1) // a3 has no moduleId: never guessed into a module
  const m = s.modules[0]
  assert.deepEqual([m.moduleId, m.attempts, m.averagePercentage, m.latestPercentage], ['stack', 2, 90, 100]) // (80 + 100) / 2; the 20% adaptive drill is excluded
  assert.deepEqual([m.moduleQuiz, m.aiPractice], [{ attempts: 1, average: 80 }, { attempts: 1, average: 100 }])
})

test('Home / Progress average: module + AI Practice, normalised, each attempt once, 0% counts', () => {
  // The same stored rows presented twice (e.g. returned by two reads) must not be counted twice.
  const rows = [mod('m1', 'stack', 5, 5, 1), mod('m1', 'stack', 5, 5, 1)]
  const aiRows = [ai('a1', 0, 10, 2), ai('a1', 0, 10, 2), ai('a2', 14, 20, 3)]
  const s = summarize(normalizeAttempts(rows, aiRows).attempts)
  assert.deepEqual(s.completed, { total: 3, module: 1, aiPractice: 2 })
  assert.equal(s.averageScore, Math.round((100 + 0 + 70) / 3)) // 57 — not the 100% a module-only, latest-result read would show
})

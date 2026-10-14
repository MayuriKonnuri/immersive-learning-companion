// One shared read of a student's COMPLETED quizzes from both quiz systems, used by the Quizzes page,
// the Progress page and AI Tutor Progress so their counts and percentages can never disagree.
//
//   quizattempts     (QuizAttempt)     original module quizzes — the student's latest result per module quiz
//   practiceattempts (PracticeAttempt) submitted AI Practice quizzes — one row per submitted quiz
//   practicequizzes  (PracticeQuiz)    generated quiz definitions: NOT read here (a generated quiz is not a completed attempt)
//
// The two collections never describe the same attempt (different writers: PUT /api/progress/quizzes/:id
// vs POST /api/practice/quizzes/:id/attempt), and each has a unique index, so nothing is counted twice.
// Every query is scoped to the authenticated user.
const mongoose = require('mongoose')
const QuizAttempt = require('../../models/QuizAttempt')
const PracticeAttempt = require('../../models/PracticeAttempt')

const MAX_AI_ATTEMPTS_READ = 2000
const RECENT_LIMIT = 10

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

/**
 * The same rule for both systems: percentage = correct / total, rounded, from the raw counts.
 * The stored percentage is only a fallback for an old row whose counts are unusable.
 * Returns null when no valid score can be derived — such a row is not counted as a completed quiz.
 */
function normalizePercentage(correct, total, storedPercentage) {
  if (isNum(correct) && isNum(total) && total > 0 && correct >= 0 && correct <= total) return Math.round((correct / total) * 100)
  if (isNum(storedPercentage) && storedPercentage >= 0 && storedPercentage <= 100) return Math.round(storedPercentage)
  return null
}

const idTime = (doc) => (doc && doc._id && typeof doc._id.getTimestamp === 'function' ? doc._id.getTimestamp() : null)
const when = (...candidates) => candidates.find((d) => d instanceof Date && !Number.isNaN(d.getTime())) || null

const mean = (list) => (list.length ? Math.round(list.reduce((s, v) => s + v, 0) / list.length) : null)

/** Pure: turns raw rows from both collections into the normalized attempt list (newest first). */
function normalizeAttempts(moduleRows, aiRows) {
  const out = []
  let unscored = 0
  // One attempt is one row: a row that shows up twice (e.g. the same document returned by two reads) is counted once.
  const seenIds = new Set()
  const fresh = (source, row) => {
    const key = `${source}:${row && row._id}`
    if (row && row._id !== undefined && row._id !== null) {
      if (seenIds.has(key)) return false
      seenIds.add(key)
    }
    return true
  }
  moduleRows = moduleRows.filter((r) => fresh('module', r))
  aiRows = aiRows.filter((r) => fresh('ai', r))
  for (const r of moduleRows) {
    const percentage = normalizePercentage(r.correct, r.total, r.percentage)
    if (percentage === null) {
      unscored += 1
      continue
    }
    out.push({
      id: `module:${r._id}`, source: 'module', moduleId: r.quizId || '', subjectId: r.subject || '', name: '', percentage,
      correct: isNum(r.correct) ? r.correct : null, total: isNum(r.total) ? r.total : null, adaptive: false, difficulty: '',
      takenAt: when(r.takenAt, r.updatedAt, r.createdAt, idTime(r)),
    })
  }
  for (const r of aiRows) {
    const percentage = normalizePercentage(r.score, r.total, r.accuracy)
    if (percentage === null) {
      unscored += 1
      continue
    }
    out.push({
      id: `ai:${r._id}`, source: 'ai', moduleId: r.moduleId || '', subjectId: r.subjectId || '', name: r.topic || '', percentage,
      correct: isNum(r.score) ? r.score : null, total: isNum(r.total) ? r.total : null, adaptive: !!(r.adaptive && r.adaptive.concept), difficulty: r.difficulty || '',
      takenAt: when(r.createdAt, r.updatedAt, idTime(r)),
    })
  }
  const t = (a) => (a.takenAt ? a.takenAt.getTime() : 0)
  out.sort((a, b) => t(b) - t(a) || (a.id < b.id ? 1 : -1))
  return { attempts: out, unscored }
}

/** Pure: the summary the pages need, from the normalized list. */
function summarize(attempts, unscored = 0, recentLimit = RECENT_LIMIT) {
  const moduleList = attempts.filter((a) => a.source === 'module')
  const aiList = attempts.filter((a) => a.source === 'ai')
  const chronological = (list) => list.slice(0, recentLimit).reverse() // most recent N, oldest -> newest

  // Per-module figures: the module quiz result + regular AI Practice quizzes launched from that module.
  // Adaptive rounds are short concept drills, so they are counted overall but not in module averages.
  const byModule = new Map()
  for (const a of attempts) {
    if (!a.moduleId || a.adaptive) continue
    const g = byModule.get(a.moduleId) || { moduleId: a.moduleId, subjectId: '', all: [], module: [], ai: [], latest: a }
    if (!g.subjectId && a.subjectId) g.subjectId = a.subjectId
    g.all.push(a.percentage)
    g[a.source === 'module' ? 'module' : 'ai'].push(a.percentage)
    byModule.set(a.moduleId, g) // attempts are newest first, so `latest` is set by the first one seen
  }
  const modules = [...byModule.values()]
    .map((g) => ({
      moduleId: g.moduleId, subjectId: g.subjectId, attempts: g.all.length, averagePercentage: mean(g.all), latestPercentage: g.latest.percentage, latestTakenAt: g.latest.takenAt,
      moduleQuiz: { attempts: g.module.length, average: mean(g.module) }, aiPractice: { attempts: g.ai.length, average: mean(g.ai) },
    }))
    .sort((a, b) => (a.subjectId + a.moduleId).localeCompare(b.subjectId + b.moduleId))

  return {
    completed: { total: attempts.length, module: moduleList.length, aiPractice: aiList.length },
    averageScore: mean(attempts.map((a) => a.percentage)), // mean of every completed attempt's own percentage
    moduleAverage: mean(moduleList.map((a) => a.percentage)),
    aiPracticeAverage: mean(aiList.map((a) => a.percentage)),
    recent: chronological(attempts),
    recentAiPractice: chronological(aiList),
    modules,
    unscored,
  }
}

async function getQuizPerformance(userId) {
  const user = new mongoose.Types.ObjectId(String(userId))
  const [moduleRows, aiRows, aiTotal] = await Promise.all([
    QuizAttempt.find({ user }).lean(),
    PracticeAttempt.find({ user }).sort({ createdAt: -1 }).limit(MAX_AI_ATTEMPTS_READ).select('topic moduleId subjectId score total accuracy difficulty adaptive createdAt updatedAt').lean(),
    PracticeAttempt.countDocuments({ user }),
  ])
  const { attempts, unscored } = normalizeAttempts(moduleRows, aiRows)
  return { ...summarize(attempts, unscored), truncated: aiTotal > aiRows.length }
}

module.exports = { getQuizPerformance, normalizePercentage, normalizeAttempts, summarize }

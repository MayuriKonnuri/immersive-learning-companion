// AI Tutor progress (Section B of the Progress page): built only from what is stored —
// PracticeAttempt, Mastery, Mistake, StudyArtifact and TutorEvent. Every query is scoped to the
// authenticated user; nothing here calls the AI.
const mongoose = require('mongoose')
const PracticeAttempt = require('../../models/PracticeAttempt')
const Mastery = require('../../models/Mastery')
const Mistake = require('../../models/Mistake')
const StudyArtifact = require('../../models/StudyArtifact')
const TutorEvent = require('../../models/TutorEvent')
const { statusOf, backfillMastery } = require('./practiceService')
const { explainWeakConcept } = require('./weakAreas')
const { TOOLS } = require('./studyService')
const { getQuizPerformance } = require('./quizPerformanceService')

// ---- Transparent rules (also shown to the student) ---------------------------------------------
// A concept needs at least this many answered questions before it is called strong or weak.
const MIN_CONCEPT_QUESTIONS = 6
// A module needs at least this many submitted quizzes AND answered questions first.
const MIN_MODULE_ATTEMPTS = 2
const MIN_MODULE_QUESTIONS = 8
const STRONG_AT = 80 // % accuracy / mastery
const WEAK_BELOW = 60
const LEVEL_UP_AT = 85
const NEXT_LEVEL = { Easy: 'Medium', Medium: 'Hard', Mixed: 'Hard' }
const RECENT_LIMIT = 10

const pct = (c, t) => (t > 0 ? Math.round((c / t) * 100) : null)

/** 'insufficient' | 'strong' | 'developing' | 'needs-practice' for a module's pooled results. */
function classifyModule({ attempts, questions, accuracy }) {
  if (attempts < MIN_MODULE_ATTEMPTS || questions < MIN_MODULE_QUESTIONS || accuracy === null) return 'insufficient'
  if (accuracy >= STRONG_AT) return 'strong'
  if (accuracy < WEAK_BELOW) return 'needs-practice'
  return 'developing'
}

/** Same idea for a concept's mastery score (a recency-weighted average kept by the practice service). */
function classifyConcept({ mastery, questions }) {
  if (questions < MIN_CONCEPT_QUESTIONS) return 'insufficient'
  if (mastery >= STRONG_AT) return 'strong'
  if (mastery < WEAK_BELOW) return 'needs-practice'
  return 'developing'
}

/**
 * Simple data-driven suggestions (max 4), most useful first. Structured on purpose: the page writes the
 * sentence with the module's real title and links to the existing AI Practice setup.
 */
function buildRecommendations({ modules, concepts, frequentMistakes }) {
  const recs = []
  const seenConcepts = new Set()
  for (const m of [...modules].sort((a, b) => a.accuracy - b.accuracy)) {
    if (m.status === 'needs-practice') {
      recs.push({ kind: 'weak-module', moduleId: m.moduleId, subjectId: m.subjectId, accuracy: m.accuracy, attempts: m.attempts, suggestedDifficulty: m.accuracy < 50 ? 'Easy' : 'Medium' })
    }
  }
  for (const c of [...concepts].sort((a, b) => a.mastery - b.mastery)) {
    if (c.status === 'needs-practice') {
      seenConcepts.add(c.concept)
      recs.push({ kind: 'weak-concept', concept: c.concept, topic: c.topic, mastery: c.mastery, suggestedDifficulty: c.mastery < 40 ? 'Easy' : 'Medium' })
    }
  }
  for (const f of frequentMistakes) {
    if (f.count >= 3 && !seenConcepts.has(f.concept)) {
      seenConcepts.add(f.concept)
      recs.push({ kind: 'repeat-mistakes', concept: f.concept, topic: f.topic, count: f.count, suggestedDifficulty: 'Easy' })
    }
  }
  for (const m of modules) {
    const next = NEXT_LEVEL[m.lastDifficulty]
    if (m.status === 'strong' && m.accuracy >= LEVEL_UP_AT && next) {
      recs.push({ kind: 'level-up', moduleId: m.moduleId, subjectId: m.subjectId, accuracy: m.accuracy, attempts: m.attempts, fromDifficulty: m.lastDifficulty, suggestedDifficulty: next })
    }
  }
  return recs.slice(0, 4)
}

// Practice attempts are read once (newest first, only the small fields needed) and totalled here, so the
// numbers do not depend on how a particular database implements $group. Capped to keep this bounded.
const MAX_ATTEMPTS_READ = 2000

async function getAiTutorProgress(userId) {
  const user = new mongoose.Types.ObjectId(String(userId))
  const since7 = new Date(Date.now() - 7 * 24 * 3600 * 1000)

  // Mastery written before averaging existed is re-derived from the attempt history first (never deletes anything).
  await backfillMastery(userId).catch((e) => console.error('[progress] mastery backfill failed:', e && e.message))

  const [performance, attemptTotal, rows, masteryDocs, mistakeTotal, mistakeGroups, recentMistakes, artifactGroups, recentArtifacts, artifactTotal, eventRows] = await Promise.all([
    getQuizPerformance(userId), // shared with the Quizzes page: same attempts, same percentage rule
    PracticeAttempt.countDocuments({ user }),
    PracticeAttempt.find({ user }).sort({ createdAt: -1 }).limit(MAX_ATTEMPTS_READ).select('topic moduleId subjectId accuracy score total difficulty adaptive createdAt').lean(),
    Mastery.find({ user }).sort({ score: 1 }).limit(100).lean(),
    Mistake.countDocuments({ user }),
    Mistake.aggregate([{ $match: { user } }, { $group: { _id: { topic: '$topic', concept: '$concept' }, count: { $sum: 1 } } }]),
    Mistake.find({ user }).sort({ createdAt: -1 }).limit(6).lean(),
    StudyArtifact.aggregate([{ $match: { user } }, { $group: { _id: '$tool', count: { $sum: 1 } } }]),
    StudyArtifact.find({ user }).sort({ createdAt: -1 }).limit(5).select('tool title topic createdAt').lean(),
    StudyArtifact.countDocuments({ user }),
    TutorEvent.aggregate([{ $match: { user, createdAt: { $gte: since7 } } }, { $group: { _id: '$type', count: { $sum: 1 } } }]),
  ])

  // ---- Practice totals. "Submitted" = a PracticeAttempt row exists (generated-but-unsubmitted quizzes have none). ----
  const isAdaptive = (r) => !!(r.adaptive && r.adaptive.concept)
  let correct = 0
  let questions = 0
  let sumAcc = 0
  let best = null
  const byModule = new Map() // regular (non-adaptive) quizzes launched from a module card
  const byTopic = new Map() // regular quizzes with NO module id (general / material / older attempts) — never guessed into modules
  for (const r of rows) {
    correct += r.score
    questions += r.total
    sumAcc += r.accuracy
    best = best === null ? r.accuracy : Math.max(best, r.accuracy)
    if (isAdaptive(r)) continue // adaptive rounds are short concept drills: counted overall, not in module/topic figures
    const add = (map, key, extra) => {
      const g = map.get(key) || { attempts: 0, correct: 0, questions: 0, sumAcc: 0, latest: r, ...extra } // rows are newest first
      g.attempts += 1
      g.correct += r.score
      g.questions += r.total
      g.sumAcc += r.accuracy
      map.set(key, g)
    }
    if (r.moduleId) add(byModule, r.moduleId, { subjectId: r.subjectId || '' })
    else add(byTopic, r.topic)
  }
  const n = rows.length
  const practice = {
    attempts: attemptTotal,
    adaptiveAttempts: rows.filter(isAdaptive).length,
    questions,
    correct,
    accuracy: pct(correct, questions), // pooled: all correct answers / all questions
    averageScore: n ? Math.round(sumAcc / n) : null, // mean of each attempt's own percentage
    bestScore: best,
    latestAccuracy: n ? rows[0].accuracy : null,
    truncated: attemptTotal > n,
    recent: rows.slice(0, RECENT_LIMIT).map((a) => ({ id: String(a._id), topic: a.topic, moduleId: a.moduleId || '', subjectId: a.subjectId || '', accuracy: a.accuracy, score: a.score, total: a.total, difficulty: a.difficulty || '', adaptive: isAdaptive(a), takenAt: a.createdAt })),
  }

  const modules = [...byModule.entries()]
    .map(([moduleId, g]) => {
      const base = { moduleId, subjectId: g.subjectId, attempts: g.attempts, questions: g.questions, accuracy: pct(g.correct, g.questions), averageScore: Math.round(g.sumAcc / g.attempts), lastAccuracy: g.latest.accuracy, lastDifficulty: g.latest.difficulty || '', lastTakenAt: g.latest.createdAt }
      return { ...base, status: classifyModule(base) }
    })
    .sort((a, b) => (a.subjectId + a.moduleId).localeCompare(b.subjectId + b.moduleId))

  const otherTopics = [...byTopic.entries()]
    .map(([topic, g]) => ({ topic, attempts: g.attempts, questions: g.questions, accuracy: pct(g.correct, g.questions), averageScore: Math.round(g.sumAcc / g.attempts), lastTakenAt: g.latest.createdAt }))
    .sort((a, b) => b.attempts - a.attempts || new Date(b.lastTakenAt) - new Date(a.lastTakenAt))
    .slice(0, 8)

  // Concept Mastery = mean of the % scored on the concept in each completed attempt (see masteryMath.js).
  // A document counts only if it rests on at least one completed attempt: `attemptCount > 0`, or an older document
  // that has answered questions. The stored default of 0 on a brand-new document is never shown as a score.
  const concepts = masteryDocs
    .filter((m) => (typeof m.attemptCount === 'number' ? m.attemptCount > 0 : m.t > 0))
    .map((m) => {
      const row = { topic: m.topic, concept: m.concept, mastery: m.score, attempts: typeof m.attemptCount === 'number' ? m.attemptCount : null, questions: m.t, correct: m.c, stage: m.stage, last: m.last }
      const status = classifyConcept(row)
      return { ...row, status, label: status === 'insufficient' ? 'Getting started' : statusOf(m.score).label }
    })
  // Overall = plain mean of the concept masteries shown on the graph (every concept weighs the same).
  const overallMastery = concepts.length ? Math.round(concepts.reduce((s, c) => s + c.mastery, 0) / concepts.length) : null

  const frequentMistakes = mistakeGroups
    .map((g) => ({ topic: g._id.topic, concept: g._id.concept, count: g.count }))
    .sort((a, b) => b.count - a.count || String(a.concept).localeCompare(String(b.concept)))
    .slice(0, 5)
  // Which module each recent mistake came from, via its own attempt (owner-scoped); never guessed from the topic text.
  const attemptIds = [...new Set(recentMistakes.map((m) => String(m.attempt)))].map((id) => new mongoose.Types.ObjectId(id))
  const attemptModules = attemptIds.length ? await PracticeAttempt.find({ user, _id: { $in: attemptIds } }).select('moduleId subjectId').lean() : []
  const moduleOf = new Map(attemptModules.map((a) => [String(a._id), { moduleId: a.moduleId || '', subjectId: a.subjectId || '' }]))
  const mistakes = {
    total: mistakeTotal,
    frequent: frequentMistakes,
    recent: recentMistakes.map((m) => ({ id: String(m._id), q: m.q, topic: m.topic, concept: m.concept, subconcept: m.subconcept, student: m.student, correct: m.correct, whyWrong: m.whyWrong, whyRight: m.whyRight, takenAt: m.createdAt, ...(moduleOf.get(String(m.attempt)) || { moduleId: '', subjectId: '' }) })),
  }

  // "Areas to improve": a short, data-based explanation for each flagged concept (see weakAreas.js).
  const weak = concepts.filter((c) => c.status === 'needs-practice').slice(0, 6)
  const needsPracticeExplained = await Promise.all(
    weak.map(async (c) => {
      const [recentAttempts, concMistakes] = await Promise.all([
        PracticeAttempt.find({ user, byConcept: { $elemMatch: { topic: c.topic, concept: c.concept } } }).sort({ createdAt: -1 }).limit(4).select('byConcept').lean(),
        Mistake.find({ user, topic: c.topic, concept: c.concept }).sort({ createdAt: -1 }).limit(3).lean(),
      ])
      const history = recentAttempts
        .map((a) => a.byConcept.find((x) => x.topic === c.topic && x.concept === c.concept))
        .filter((x) => x && x.t > 0)
        .map((x) => ({ pct: (x.c / x.t) * 100 }))
      return { ...c, explanation: explainWeakConcept({ concept: c, history, mistakes: concMistakes }) }
    })
  )

  const study = {
    total: artifactTotal,
    byTool: artifactGroups.filter((g) => TOOLS[g._id]).map((g) => ({ tool: g._id, label: TOOLS[g._id].label, count: g.count })).sort((a, b) => b.count - a.count),
    recent: recentArtifacts.map((a) => ({ id: String(a._id), tool: a.tool, label: TOOLS[a.tool]?.label || a.tool, title: a.title, topic: a.topic, createdAt: a.createdAt })),
  }

  const ev = Object.fromEntries(eventRows.map((r) => [r._id, r.count]))
  const sevenDays = await PracticeAttempt.countDocuments({ user, createdAt: { $gte: since7 } })
  const activity = { days: 7, questionsAsked: ev.ask || 0, practiceQuizzes: sevenDays, studyResources: ev.study || 0 }

  return {
    practice,
    // Charts: completed quizzes from both systems, from the shared service (see quizPerformanceService.js).
    performance: { recentAiPractice: performance.recentAiPractice, modules: performance.modules, completed: performance.completed },
    modules,
    otherTopics,
    concepts,
    overallMastery,
    strengths: concepts.filter((c) => c.status === 'strong').sort((a, b) => b.mastery - a.mastery).slice(0, 6),
    needsPractice: needsPracticeExplained,
    mistakes,
    study,
    activity,
    recommendations: buildRecommendations({ modules, concepts, frequentMistakes }),
    rules: { minConceptQuestions: MIN_CONCEPT_QUESTIONS, minModuleAttempts: MIN_MODULE_ATTEMPTS, minModuleQuestions: MIN_MODULE_QUESTIONS, strongAt: STRONG_AT, weakBelow: WEAK_BELOW },
  }
}

module.exports = { getAiTutorProgress, classifyModule, classifyConcept, buildRecommendations, MIN_CONCEPT_QUESTIONS, MIN_MODULE_ATTEMPTS, MIN_MODULE_QUESTIONS }

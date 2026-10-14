const mongoose = require('mongoose')
const { httpError } = require('../middleware/errorMiddleware')
const practice = require('../services/tutor/practiceService')
const { toHttpError } = require('../services/tutor/errors')
const { parseQuestionCount, QUESTION_COUNT_MESSAGE } = require('../utils/questionCount')

const validIds = (docIds) => {
  if (docIds === undefined || docIds === null) return []
  if (!Array.isArray(docIds) || docIds.length > 20 || !docIds.every((i) => mongoose.isValidObjectId(i))) {
    throw httpError(400, 'Invalid materials selection.')
  }
  return docIds
}
const requireId = (id, what) => {
  if (!mongoose.isValidObjectId(id)) throw httpError(404, `${what} not found`)
}

// Stable ids from the frontend's module data (e.g. 'hybrid_topology', 'computer_networks').
const ID_RE = /^[a-z0-9_]{1,60}$/
const validModuleIds = ({ moduleId, subjectId }) => {
  if (moduleId === undefined && subjectId === undefined) return {}
  if (typeof moduleId !== 'string' || !ID_RE.test(moduleId) || (subjectId !== undefined && (typeof subjectId !== 'string' || !ID_RE.test(subjectId)))) {
    throw httpError(400, 'Invalid module.')
  }
  return { moduleId, subjectId: subjectId || '' }
}

const toQuizSummary = (q) => ({ id: q._id.toString(), topic: q.topic, mode: q.mode, difficulty: q.difficulty, n: q.questions.length, createdAt: q.createdAt, submitted: !!q.submittedAt })

// GET /api/practice/meta
const meta = (req, res) => res.json({ levels: practice.LEVELS, topics: practice.TOPICS })

// POST /api/practice/quizzes   body: { mode: 'topic'|'material', topic?, docIds?, difficulty?, n? (10-30, whole number) }
const createQuiz = async (req, res) => {
  const { mode, topic, docIds, difficulty, n } = req.body || {}
  const ids2 = validModuleIds(req.body || {})
  if (!['topic', 'material'].includes(mode)) throw httpError(400, 'Choose a topic-based or material-based quiz.')
  if (topic !== undefined && typeof topic !== 'string') throw httpError(400, 'Invalid topic.')
  const ids = validIds(docIds)
  if (mode === 'topic' && !String(topic || '').trim()) throw httpError(400, 'Enter a topic for your quiz.')
  if (mode === 'material' && !ids.length) throw httpError(400, 'Choose at least one material.')
  // New quizzes: 10, 20 or a custom whole number 10-30. 5, <10, >30, decimals and non-numbers are rejected here
  // (an omitted value means the default of 10); the service validates again as a backstop.
  let count
  try {
    count = parseQuestionCount(n)
  } catch {
    throw httpError(400, QUESTION_COUNT_MESSAGE)
  }
  try {
    const quiz = await practice.createQuiz(req.user.id, { mode, topic, docIds: ids, difficulty, n: count, ...ids2 })
    res.json({ quiz: practice.publicQuiz(quiz) })
  } catch (e) {
    throw toHttpError(e)
  }
}

// GET /api/practice/quizzes
const listQuizzes = async (req, res) => {
  res.json({ quizzes: (await practice.listQuizzes(req.user.id)).map(toQuizSummary) })
}

// GET /api/practice/quizzes/:id   (never includes correct answers)
const getQuiz = async (req, res) => {
  requireId(req.params.id, 'Quiz')
  const quiz = await practice.getQuiz(req.user.id, req.params.id)
  if (!quiz) throw httpError(404, 'Quiz not found')
  res.json({ quiz: practice.publicQuiz(quiz) })
}

// POST /api/practice/quizzes/:id/attempt   body: { answers: [index|null, ...], seconds }
const submitAttempt = async (req, res) => {
  requireId(req.params.id, 'Quiz')
  const { answers, seconds } = req.body || {}
  if (!Array.isArray(answers) || answers.length > 30) throw httpError(400, 'Invalid answers.')
  if (!answers.every((a) => a === null || Number.isInteger(a))) throw httpError(400, 'Invalid answers.')
  try {
    res.json(await practice.submitAttempt(req.user.id, req.params.id, answers, seconds))
  } catch (e) {
    if (e.message === 'default') throw httpError(404, 'Quiz not found')
    throw toHttpError(e)
  }
}

// GET /api/practice/attempts
const listAttempts = async (req, res) => {
  const attempts = await practice.listAttempts(req.user.id)
  res.json({ attempts: attempts.map((a) => ({ id: a._id.toString(), topic: a.topic, mode: a.mode, moduleId: a.moduleId || '', subjectId: a.subjectId || '', score: a.score, total: a.total, accuracy: a.accuracy, seconds: a.seconds, takenAt: a.createdAt })) })
}

// GET /api/practice/modules   (latest AI practice result per module)
const moduleStats = async (req, res) => res.json({ modules: await practice.moduleStats(req.user.id) })

// GET /api/practice/attempts/:id
const getAttempt = async (req, res) => {
  requireId(req.params.id, 'Result')
  const result = await practice.getAttempt(req.user.id, req.params.id)
  if (!result) throw httpError(404, 'Result not found')
  res.json(result)
}

// POST /api/practice/adaptive   body: { concept, topic?, docIds? }
const adaptive = async (req, res) => {
  const { concept, topic, docIds } = req.body || {}
  const moduleIds = validModuleIds(req.body || {})
  if (typeof concept !== 'string' || !concept.trim()) throw httpError(400, 'Choose a concept to practice.')
  try {
    res.json(await practice.adaptiveNext(req.user.id, { concept, topic: typeof topic === 'string' ? topic : undefined, docIds: validIds(docIds), ...moduleIds }))
  } catch (e) {
    throw toHttpError(e)
  }
}

module.exports = { meta, createQuiz, listQuizzes, getQuiz, submitAttempt, listAttempts, getAttempt, moduleStats, adaptive }

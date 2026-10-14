const ModuleProgress = require('../models/ModuleProgress')
const QuizAttempt = require('../models/QuizAttempt')
const { httpError } = require('../middleware/errorMiddleware')
const { getQuizPerformance } = require('../services/tutor/quizPerformanceService')

// Ids/keys come from frontend data files (e.g. "stack", "pushed"); keep them simple.
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/
const MAX_MILESTONES_PER_MODULE = 50

const calcPercentage = (count, total) => (total > 0 ? Math.min(100, Math.round((count / total) * 100)) : 0)

// Same shape the frontend progressStore already uses:
// { moduleId, subjectId, milestones: { key: true }, totalMilestones, percentage, updatedAt(ms) }
const toModuleEntry = (doc) => ({
  moduleId: doc.moduleId,
  subjectId: doc.subjectId,
  milestones: Object.fromEntries(doc.milestones.map((key) => [key, true])),
  totalMilestones: doc.totalMilestones,
  percentage: calcPercentage(doc.milestones.length, doc.totalMilestones),
  updatedAt: doc.updatedAt.getTime(),
})

// { quizId, subject, correct, total, percentage, takenAt(ms) }
const toQuizEntry = (doc) => ({
  quizId: doc.quizId,
  subject: doc.subject,
  correct: doc.correct,
  total: doc.total,
  percentage: doc.percentage,
  takenAt: doc.takenAt.getTime(),
})

// GET /api/progress
const getProgress = async (req, res) => {
  const [modules, quizzes] = await Promise.all([
    ModuleProgress.find({ user: req.user.id }),
    QuizAttempt.find({ user: req.user.id }),
  ])
  res.set('Cache-Control', 'no-store')
  res.json({ modules: modules.map(toModuleEntry), quizzes: quizzes.map(toQuizEntry) })
}

// POST /api/progress/modules/:moduleId/milestones
// Body: { milestone, subjectId, totalMilestones }. Milestones are only ever added.
const recordMilestone = async (req, res) => {
  const { moduleId } = req.params
  const { milestone, subjectId, totalMilestones } = req.body || {}

  if (!ID_PATTERN.test(moduleId)) throw httpError(400, 'Invalid module id.')
  if (typeof milestone !== 'string' || !ID_PATTERN.test(milestone)) throw httpError(400, 'Invalid milestone.')
  if (!Number.isInteger(totalMilestones) || totalMilestones < 1 || totalMilestones > MAX_MILESTONES_PER_MODULE) {
    throw httpError(400, 'Invalid total milestones.')
  }
  if (subjectId !== undefined && (typeof subjectId !== 'string' || !ID_PATTERN.test(subjectId))) {
    throw httpError(400, 'Invalid subject id.')
  }

  const filter = { user: req.user.id, moduleId }

  const existing = await ModuleProgress.findOne(filter).lean()
  if (existing && !existing.milestones.includes(milestone) && existing.milestones.length >= MAX_MILESTONES_PER_MODULE) {
    throw httpError(400, 'Too many milestones for this module.')
  }

  // $addToSet makes repeating the same milestone a harmless no-op.
  const update = { $addToSet: { milestones: milestone }, $set: { totalMilestones } }
  if (subjectId) update.$set.subjectId = subjectId
  const options = { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }

  let doc
  try {
    doc = await ModuleProgress.findOneAndUpdate(filter, update, options)
  } catch (error) {
    // Two first-time requests racing to create the same document: retry once.
    if (error.code !== 11000) throw error
    doc = await ModuleProgress.findOneAndUpdate(filter, update, options)
  }

  res.json(toModuleEntry(doc))
}

// PUT /api/progress/quizzes/:quizId
// Body: { subject, correct, total }. Percentage is calculated here, never trusted from the client.
const saveQuizAttempt = async (req, res) => {
  const { quizId } = req.params
  const { subject, correct, total } = req.body || {}

  if (!ID_PATTERN.test(quizId)) throw httpError(400, 'Invalid quiz id.')
  if (!Number.isInteger(total) || total <= 0 || total > 1000) throw httpError(400, 'Total must be a positive whole number.')
  if (!Number.isInteger(correct) || correct < 0) throw httpError(400, 'Correct must be zero or more.')
  if (correct > total) throw httpError(400, 'Correct cannot be greater than total.')
  if (subject !== undefined && (typeof subject !== 'string' || !ID_PATTERN.test(subject))) {
    throw httpError(400, 'Invalid subject.')
  }

  const filter = { user: req.user.id, quizId }
  const update = {
    $set: {
      subject: subject || '',
      correct,
      total,
      percentage: Math.round((correct / total) * 100),
      takenAt: new Date(),
    },
  }
  const options = { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }

  let doc
  try {
    doc = await QuizAttempt.findOneAndUpdate(filter, update, options)
  } catch (error) {
    if (error.code !== 11000) throw error
    doc = await QuizAttempt.findOneAndUpdate(filter, update, options)
  }

  res.json(toQuizEntry(doc))
}

// GET /api/progress/quiz-performance
// Completed quizzes from BOTH quiz systems (module quizzes + submitted AI Practice), for the signed-in student only.
const getQuizPerformanceSummary = async (req, res) => {
  res.set('Cache-Control', 'no-store')
  res.json(await getQuizPerformance(req.user.id))
}

module.exports = { getProgress, recordMilestone, saveQuizAttempt, getQuizPerformanceSummary }

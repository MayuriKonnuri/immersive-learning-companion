/**
 * practiceService
 * ----------------
 * AI practice quizzes (the migrated "Test & Practice"): generate, take, score, review.
 * Backend: /api/practice/*   (separate from the module quizzes' /api/progress data)
 */

import { api } from './apiClient'
import { PROGRESS_CHANGED_EVENT } from '../utils/progressStore'

export { friendlyTutorError } from './tutorService'

/** -> { levels, topics } */
export function getMeta() {
  return api.get('/api/practice/meta')
}

/** body: { mode: 'topic'|'material', topic?, docIds?, difficulty?, n? (whole number 10-30), moduleId?, subjectId? } -> quiz (no answers) */
export async function createQuiz(body) {
  const data = await api.post('/api/practice/quizzes', body)
  return data.quiz
}

/** body: { answers: [index|null...], seconds } -> { attempt, strengths, grow, topicPerformance, quizAdaptive } */
export async function submitAttempt(quizId, body) {
  const result = await api.post(`/api/practice/quizzes/${encodeURIComponent(quizId)}/attempt`, body)
  // A finished quiz changes the Home average, the Progress summary and the Concept Mastery graph: tell any mounted
  // screen to reload so the new numbers show without a manual refresh.
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PROGRESS_CHANGED_EVENT))
  return result
}

/** -> [{ id, topic, mode, score, total, accuracy, seconds, takenAt }], newest first */
export async function listAttempts() {
  const data = await api.get('/api/practice/attempts')
  return data.attempts || []
}

/** -> same shape as submitAttempt's result */
export function getAttempt(id) {
  return api.get(`/api/practice/attempts/${encodeURIComponent(id)}`)
}

/** Latest AI practice result per module (for the Quiz page cards). -> [{ moduleId, subjectId, score, total, accuracy, takenAt, attempts }] */
export async function getModuleStats() {
  const data = await api.get('/api/practice/modules')
  return data.modules || []
}

/** body: { concept, topic?, docIds?, moduleId?, subjectId? } -> { stage, level, explanation, sources, quiz } */
export function startAdaptive(body) {
  return api.post('/api/practice/adaptive', body)
}

export default { getMeta, createQuiz, submitAttempt, listAttempts, getAttempt, getModuleStats, startAdaptive }

/**
 * progressStore
 * --------------
 * Persistence for "how much has the student actually explored".
 *
 * WRITE-THROUGH CACHE: every function below is still synchronous and reads
 * localStorage, so Home / Progress / Quizzes / the module viewers work
 * unchanged. The cache is scoped to the signed-in user (keys end in
 * `:<userId>`), each write is also sent to the backend in the background,
 * and hydrateProgressFromServer() (called after login / session restore)
 * loads the saved progress and re-sends anything a failed write left behind.
 *
 * Two independent slices are stored:
 *
 *   MODULE PROGRESS  — keyed by moduleId (the same id used in
 *   arLabData.ts / searchIndex.js), each entry tracks which meaningful
 *   milestones the student has actually triggered inside that module's
 *   own viewer (push/pop, send data, traverse, etc — see
 *   src/data/moduleMilestones.js). Percentage = milestones reached /
 *   milestones possible for that module. Nothing here is random or
 *   pre-seeded; a module with no recorded milestones simply has no
 *   entry, and getModuleProgress() returns null for it.
 *
 *   QUIZ ATTEMPTS — keyed by quizId, the latest attempt's score is kept
 *   so "average quiz score" reflects real attempts only.
 *
 * Both slices fire a single `ilc:progress-changed` window event on every
 * write so any mounted screen (e.g. Home, already on screen in another
 * tab of a split view) can pick up the change without a manual refresh;
 * Home also just re-reads on mount, which covers the normal
 * "visit a module -> navigate back to Home" flow on its own.
 */

import { api } from '../services/apiClient'

const MODULE_PROGRESS_KEY = 'ilc_module_progress_v1'
const QUIZ_ATTEMPTS_KEY = 'ilc_quiz_attempts_v1'
export const PROGRESS_CHANGED_EVENT = 'ilc:progress-changed'

/** Fully explored, for "modules completed" purposes. */
export const COMPLETION_THRESHOLD = 100

const safeParse = (raw, fallback) => {
  if (!raw) return fallback
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : fallback
  } catch {
    return fallback
  }
}

// Which student the cache currently belongs to (set by AuthContext).
// With nobody signed in there is no cache: reads are empty, writes are skipped.
let currentUserId = null
const scopedKey = (base) => (currentUserId ? `${base}:${currentUserId}` : null)

export const setProgressUser = (userId) => {
  currentUserId = userId || null
}

/** Logout: drop this student's cached progress and forget who they were. */
export const clearProgressCache = () => {
  if (currentUserId && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(scopedKey(MODULE_PROGRESS_KEY))
      window.localStorage.removeItem(scopedKey(QUIZ_ATTEMPTS_KEY))
    } catch {
      /* ignore */
    }
  }
  currentUserId = null
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PROGRESS_CHANGED_EVENT))
}

const readJSON = (baseKey, fallback) => {
  const key = scopedKey(baseKey)
  if (!key || typeof window === 'undefined' || !window.localStorage) return fallback
  return safeParse(window.localStorage.getItem(key), fallback)
}

const writeJSON = (baseKey, value) => {
  const key = scopedKey(baseKey)
  if (!key || typeof window === 'undefined' || !window.localStorage) return
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage unavailable/full — progress just won't persist this time,
    // nothing in the UI depends on the write succeeding synchronously.
  }
  window.dispatchEvent(new Event(PROGRESS_CHANGED_EVENT))
}

// ---------------------------------------------------------------------
// MODULE PROGRESS
// ---------------------------------------------------------------------

/** Raw map: { [moduleId]: { subjectId, milestones: {key: true}, totalMilestones, percentage, updatedAt } } */
export const readModuleProgressMap = () => readJSON(MODULE_PROGRESS_KEY, {})

/**
 * Records one meaningful interaction milestone for a module (e.g.
 * "pushed", "sent_data", "traversed" — whatever that module's own
 * viewer reports via useModuleProgress). Re-recording an
 * already-reached milestone is a harmless no-op. Percentage is derived
 * purely from milestones actually reached vs. the total possible for
 * that module, so it always reflects real exploration.
 */
export const recordModuleMilestone = (moduleId, subjectId, milestoneKey, totalMilestones) => {
  if (!moduleId || !milestoneKey || !totalMilestones) return
  const map = readModuleProgressMap()
  const existing = map[moduleId] || { subjectId, milestones: {} }
  const isNewMilestone = !existing.milestones[milestoneKey]
  const milestones = { ...existing.milestones, [milestoneKey]: true }
  const percentage = Math.round(
    (Object.keys(milestones).length / totalMilestones) * 100
  )
  map[moduleId] = {
    subjectId: subjectId || existing.subjectId,
    milestones,
    totalMilestones,
    percentage: Math.min(100, percentage),
    updatedAt: Date.now(),
  }
  writeJSON(MODULE_PROGRESS_KEY, map)

  // Background save. A repeat of an already-saved milestone isn't re-sent,
  // and a failed send is repaired by the next hydrateProgressFromServer().
  if (isNewMilestone && currentUserId) {
    pushMilestone(moduleId, map[moduleId].subjectId, milestoneKey, totalMilestones).catch(() => {})
  }
}

const pushMilestone = (moduleId, subjectId, milestoneKey, totalMilestones) =>
  api.post(`/api/progress/modules/${encodeURIComponent(moduleId)}/milestones`, {
    milestone: milestoneKey,
    totalMilestones,
    ...(subjectId ? { subjectId } : {}),
  })

/** Single module's stored progress, or null if never interacted with. */
export const getModuleProgress = (moduleId) => {
  const map = readModuleProgressMap()
  return map[moduleId] || null
}

/** Every module the student has touched, most recently updated first. */
export const getAllModuleProgress = () => {
  const map = readModuleProgressMap()
  return Object.entries(map)
    .map(([moduleId, entry]) => ({ moduleId, ...entry }))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
}

// ---------------------------------------------------------------------
// QUIZ ATTEMPTS
// ---------------------------------------------------------------------

/** Raw map: { [quizId]: { subject, correct, total, percentage, takenAt } } */
export const readQuizAttempts = () => readJSON(QUIZ_ATTEMPTS_KEY, {})

/** Records (or overwrites, with the latest) an attempt at a given quiz. */
export const recordQuizAttempt = (quizId, subject, correct, total) => {
  if (!quizId || !total) return
  const attempts = readQuizAttempts()
  attempts[quizId] = {
    subject: subject || attempts[quizId]?.subject,
    correct,
    total,
    percentage: Math.round((correct / total) * 100),
    takenAt: Date.now(),
  }
  writeJSON(QUIZ_ATTEMPTS_KEY, attempts)

  // Once the server has the result, tell mounted screens again: Home / Progress read the average from the server,
  // and the first event (fired by writeJSON above) can arrive before this request has finished.
  if (currentUserId) {
    pushQuizAttempt(quizId, attempts[quizId])
      .then(() => {
        if (typeof window !== 'undefined') window.dispatchEvent(new Event(PROGRESS_CHANGED_EVENT))
      })
      .catch(() => {})
  }
}

// The server recalculates the percentage itself; only the raw result is sent.
const pushQuizAttempt = (quizId, attempt) =>
  api.put(`/api/progress/quizzes/${encodeURIComponent(quizId)}`, {
    ...(attempt.subject ? { subject: attempt.subject } : {}),
    correct: attempt.correct,
    total: attempt.total,
  })

/** { average: number|null, count } — average is null when nothing's been attempted yet. */
export const getQuizStats = () => {
  const attempts = Object.values(readQuizAttempts())
  if (attempts.length === 0) return { average: null, count: 0 }
  const total = attempts.reduce((sum, a) => sum + a.percentage, 0)
  return { average: Math.round(total / attempts.length), count: attempts.length }
}

// ---------------------------------------------------------------------
// BACKEND SYNC
// ---------------------------------------------------------------------

/**
 * Loads this student's saved progress from the backend into the cache
 * (call after login / session restore). Anything that exists only locally
 * (a background save that failed earlier) is kept and re-sent, so the next
 * hydration repairs failed writes. Fires PROGRESS_CHANGED_EVENT so mounted
 * screens refresh.
 */
export const hydrateProgressFromServer = async () => {
  const userAtStart = currentUserId
  if (!userAtStart) return

  const data = await api.get('/api/progress')
  if (currentUserId !== userAtStart) return // signed out / switched user meanwhile

  const modules = {}
  for (const entry of data.modules || []) {
    const { moduleId, ...rest } = entry
    modules[moduleId] = rest
  }
  const quizzes = {}
  for (const entry of data.quizzes || []) {
    const { quizId, ...rest } = entry
    quizzes[quizId] = rest
  }

  const repairs = []

  // Milestones are only ever added, so merging = union of server + local.
  const localModules = readModuleProgressMap()
  for (const [moduleId, local] of Object.entries(localModules)) {
    const merged = modules[moduleId] || {
      subjectId: local.subjectId,
      milestones: {},
      totalMilestones: local.totalMilestones,
      updatedAt: local.updatedAt,
    }
    let changed = false
    for (const key of Object.keys(local.milestones || {})) {
      if (!merged.milestones[key]) {
        merged.milestones[key] = true
        changed = true
        repairs.push(() => pushMilestone(moduleId, merged.subjectId, key, merged.totalMilestones))
      }
    }
    if (changed) {
      merged.percentage = Math.min(
        100,
        Math.round((Object.keys(merged.milestones).length / merged.totalMilestones) * 100)
      )
      merged.updatedAt = Math.max(merged.updatedAt || 0, local.updatedAt || 0)
    }
    modules[moduleId] = merged
  }

  // Quizzes keep one latest attempt: a newer local attempt wins and is re-sent.
  const localQuizzes = readQuizAttempts()
  for (const [quizId, local] of Object.entries(localQuizzes)) {
    const server = quizzes[quizId]
    if (!server || (local.takenAt || 0) > (server.takenAt || 0)) {
      quizzes[quizId] = local
      repairs.push(() => pushQuizAttempt(quizId, local))
    }
  }

  writeJSON(MODULE_PROGRESS_KEY, modules)
  writeJSON(QUIZ_ATTEMPTS_KEY, quizzes)

  // Re-send leftovers one by one in the background; failures wait for next time.
  ;(async () => {
    for (const send of repairs) {
      try {
        await send()
      } catch {
        /* retried on the next hydration */
      }
    }
  })()
}

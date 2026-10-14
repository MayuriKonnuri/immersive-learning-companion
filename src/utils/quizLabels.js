import { AR_LAB_SUBJECTS } from '../data/arLabData'

/**
 * Names for quizzes/modules, resolved from the stable module ids in arLabData — never guessed from text.
 */
const MODULES = {}
const SUBJECTS = {}
AR_LAB_SUBJECTS.forEach((s) => {
  SUBJECTS[s.id] = s.title
  s.concepts.forEach((c) => {
    MODULES[c.id] = { id: c.id, title: c.title, subjectId: s.id, subjectTitle: s.title }
  })
})

export const getModule = (id) => MODULES[id] || null
export const getSubjectTitle = (id) => SUBJECTS[id] || null
export const ALL_MODULES = Object.values(MODULES)

export const TYPE_LABEL = { module: 'Module Quiz', ai: 'AI Practice' }

const prettify = (id) => String(id || '').replace(/[_-]+/g, ' ').trim()

/** Readable name of one completed attempt (from the shared quiz-performance service). */
export function attemptLabel(a) {
  const m = a.moduleId && MODULES[a.moduleId]
  if (m) return m.title
  if (a.source === 'ai') return a.name || 'AI Practice quiz' // general topic / material quizzes keep their own topic
  return prettify(a.moduleId) || 'Module quiz'
}

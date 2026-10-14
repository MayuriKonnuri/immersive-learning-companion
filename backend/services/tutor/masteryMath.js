// Concept Mastery calculation — pure functions (no database, no network), unit-tested in test/mastery.test.js.
//
// THE RULE (documented once, used everywhere):
//   Concept Mastery of a concept = the ARITHMETIC MEAN of the percentage scored on that concept in each
//   valid, completed practice attempt, rounded to a whole percent.
//
//   - One attempt's score for a concept = correct / answered-questions-on-that-concept * 100, so quizzes of
//     different lengths are normalised to a percentage BEFORE averaging (a 7/10 and a 14/20 both are 70%).
//   - Every attempt weighs the same, whatever its length: 0% then 70% -> 35%; 0%, 70%, 80% -> 50%.
//   - A genuine 0% is a real score. "No attempts" is represented by `attempts: 0` and a null score — never
//     by a default zero.
//   - An attempt counts once: the attempts are keyed by their id, so a duplicate request, a retry or a
//     result-page reload that presents the same attempt again cannot change the average.
//   - The adaptive-practice ladder (stage / needExplain on the Mastery document) decides which difficulty to
//     offer next. It is separate state and never feeds into this percentage.

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

/** Percent for one concept in one attempt, or null when the numbers are unusable (not counted). */
function conceptPercentage(correct, total) {
  if (!isNum(correct) || !isNum(total) || total <= 0 || correct < 0 || correct > total) return null
  return (correct / total) * 100
}

/**
 * entries: [{ id, correct, total }] — one per completed attempt that touched the concept.
 * Duplicate ids and unusable entries are ignored. Rounds only once, at the end.
 * -> { score: number|null, attempts, correct, total }
 */
function averageMastery(entries) {
  const seen = new Set()
  const pcts = []
  let correct = 0
  let total = 0
  for (const e of Array.isArray(entries) ? entries : []) {
    if (!e) continue
    const key = e.id === undefined || e.id === null ? null : String(e.id)
    if (key !== null && seen.has(key)) continue
    const pct = conceptPercentage(e.correct, e.total)
    if (pct === null) continue
    if (key !== null) seen.add(key)
    pcts.push(pct)
    correct += e.correct
    total += e.total
  }
  if (!pcts.length) return { score: null, attempts: 0, correct: 0, total: 0 }
  return { score: Math.round(pcts.reduce((s, v) => s + v, 0) / pcts.length), attempts: pcts.length, correct, total }
}

/**
 * Pulls one concept's entries out of stored PracticeAttempt rows (each has byConcept: [{ topic, concept, c, t }]).
 * Only the given student's rows are considered; incomplete rows (no byConcept) contribute nothing.
 */
function entriesForConcept(attempts, userId, topic, concept) {
  const out = []
  for (const a of Array.isArray(attempts) ? attempts : []) {
    if (!a || String(a.user) !== String(userId)) continue
    for (const c of Array.isArray(a.byConcept) ? a.byConcept : []) {
      if (c && c.topic === topic && c.concept === concept) out.push({ id: a._id, correct: c.c, total: c.t })
    }
  }
  return out
}

module.exports = { conceptPercentage, averageMastery, entriesForConcept }

// Short, evidence-based explanations for "Areas to improve" — pure functions (no database, no network),
// unit-tested in test/weakAreas.test.js.
//
// Every sentence is built from numbers and text that were actually stored for the student: their concept
// mastery, how many quizzes and questions it rests on, their latest vs previous result, and the questions they
// really missed (with the explanation saved when they were marked). Nothing is generated or guessed here, and a
// concept without enough evidence gets no explanation at all (the caller only asks about concepts that already
// passed the "enough answered questions" rule).

const clip = (text, n) => {
  const t = String(text || '').replace(/\s+/g, ' ').trim()
  return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

/**
 * concept:  { concept, topic, mastery, attempts, questions, correct }
 * history:  [{ pct }] newest first — the % scored on this concept in each of the latest attempts
 * mistakes: [{ q, student, correct, whyWrong }] newest first — real missed questions on this concept
 * -> { summary, reasons: string[], example: { q, yourAnswer, correctAnswer, whyWrong }|null }  (null = nothing to say)
 */
function explainWeakConcept({ concept, history = [], mistakes = [] }) {
  const { mastery, attempts, questions, correct } = concept
  if (typeof mastery !== 'number' || !(questions > 0)) return null

  const summary = `You answered ${correct} of ${plural(questions, 'question', 'questions')} on ${concept.concept} correctly across ${plural(attempts || history.length || 1, 'quiz', 'quizzes')} — an average of ${mastery}%.`
  const reasons = []

  const pcts = history.map((h) => h.pct).filter((v) => typeof v === 'number')
  if (pcts.length >= 2) {
    const [latest, previous] = pcts
    if (latest > previous) reasons.push(`Your latest result (${Math.round(latest)}%) is better than the one before (${Math.round(previous)}%), but the average still includes the lower earlier score${pcts.length > 2 ? 's' : ''}, so keep practising to raise it.`)
    else if (latest < previous) reasons.push(`Your latest result (${Math.round(latest)}%) dropped from the one before (${Math.round(previous)}%), so this idea is not settled yet.`)
    else reasons.push(`Your last two results were both ${Math.round(latest)}%, so this idea has not improved yet.`)
  } else if (pcts.length === 1) {
    reasons.push(`Your only result so far is ${Math.round(pcts[0])}%.`)
  }

  const missed = mistakes.filter((m) => m && m.q)
  if (missed.length >= 2) reasons.push(`You have missed ${missed.length} recent questions on this concept, which points to a gap in the idea itself rather than a one-off slip.`)

  const top = missed[0]
  const example = top
    ? { q: clip(top.q, 140), yourAnswer: top.student ? clip(top.student, 80) : null, correctAnswer: clip(top.correct, 80), whyWrong: top.whyWrong ? clip(top.whyWrong, 180) : '' }
    : null

  return { summary, reasons, example }
}

module.exports = { explainWeakConcept, clip }

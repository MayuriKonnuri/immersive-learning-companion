const test = require('node:test')
const assert = require('node:assert/strict')
const { explainWeakConcept } = require('../services/tutor/weakAreas')

const concept = { concept: 'Big Data', topic: 'DSA', mastery: 35, attempts: 2, questions: 20, correct: 7 }

test('explanation is built only from stored numbers and missed questions', () => {
  const r = explainWeakConcept({ concept, history: [{ pct: 70 }, { pct: 0 }], mistakes: [{ q: 'What is the V for velocity?', student: 'Volume', correct: 'Speed of data', whyWrong: 'Volume is size, not speed.' }, { q: 'Another', student: null, correct: 'X', whyWrong: '' }] })
  assert.match(r.summary, /7 of 20 questions on Big Data/)
  assert.match(r.summary, /35%/)
  assert.ok(r.reasons.some((x) => /70%/.test(x) && /0%/.test(x) && /better/.test(x)))
  assert.ok(r.reasons.some((x) => /missed 2 recent questions/.test(x)))
  assert.equal(r.example.correctAnswer, 'Speed of data')
})

test('no invented evidence: no mistakes -> no example; one result -> says so; unusable data -> null', () => {
  const r = explainWeakConcept({ concept: { ...concept, attempts: 1 }, history: [{ pct: 40 }], mistakes: [] })
  assert.equal(r.example, null)
  assert.deepEqual(r.reasons, ['Your only result so far is 40%.'])
  assert.equal(explainWeakConcept({ concept: { concept: 'x', mastery: null, questions: 0 } }), null)
})

test('a drop is described as a drop', () => {
  const r = explainWeakConcept({ concept, history: [{ pct: 20 }, { pct: 60 }] })
  assert.ok(r.reasons[0].includes('dropped'))
})

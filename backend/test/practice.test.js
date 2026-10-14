// Pure-logic tests for Study Tools / practice quizzes (no database, no network).
const test = require('node:test')
const assert = require('node:assert/strict')
const { validate, statusOf, publicQuiz } = require('../services/tutor/practiceService')
const { TOOLS, toolList } = require('../services/tutor/studyService')
const { toHttpError } = require('../services/tutor/errors')

const q = (over = {}) => ({ q: 'What is a stack?', options: ['A', 'B', 'C', 'D'], answer: 1, topic: 'DSA', concept: 'Stacks', subconcept: 'LIFO', difficulty: 'Easy', explanation: 'x', ...over })

test('validate: keeps good questions, drops malformed / duplicate / out-of-range answers', () => {
  const out = validate([q(), q({ q: 'WHAT IS A STACK?' }), q({ q: 'b', answer: 9 }), q({ q: 'c', options: ['only one'] }), { nope: 1 }, q({ q: 'd', answer: '2' })], 10)
  assert.deepEqual(out.map((x) => x.q), ['What is a stack?', 'd'])
  assert.equal(out[1].answer, 2)
})

test('validate: accepts {questions:[...]}, caps at n, forces difficulty, fills metadata defaults', () => {
  const out = validate({ questions: [q({ topic: '', concept: '', subconcept: '', difficulty: 'Hard' }), q({ q: 'two' }), q({ q: 'three' })] }, 2, 'Easy')
  assert.equal(out.length, 2)
  assert.equal(out[0].difficulty, 'Easy')
  assert.equal(out[0].topic, 'General CS')
  assert.equal(out[0].subconcept, 'Core idea')
  assert.throws(() => validate([], 5), /bad/)
  assert.throws(() => validate('nonsense', 5), /bad/)
})

test('publicQuiz never exposes answers or explanations', () => {
  const pub = publicQuiz({ _id: { toString: () => 'abc' }, topic: 't', mode: 'topic', difficulty: 'Easy', createdAt: new Date(), questions: [q()] })
  assert.equal(JSON.stringify(pub).includes('answer'), false)
  assert.equal(JSON.stringify(pub).includes('explanation'), false)
  assert.deepEqual(pub.questions[0], { q: 'What is a stack?', options: ['A', 'B', 'C', 'D'] })
})

test('statusOf thresholds and study tool list', () => {
  assert.equal(statusOf(10).label, 'Needs Practice')
  assert.equal(statusOf(95).label, 'Mastered')
  assert.deepEqual(toolList().map((t) => t.id), Object.keys(TOOLS).filter((k) => !TOOLS[k].jd)) // study materials: the five classic tools
  assert.equal(toolList().length, 5)
  assert.equal(toolList('jd').length, Object.keys(TOOLS).length) // a Company JD also gets its own tools, listed first
  assert.deepEqual(toolList('jd').slice(0, 2).map((t) => t.id), ['jd_skills', 'jd_plan'])
})

test('toHttpError: setup problems never reach students; others get friendly status codes', () => {
  const nokey = toHttpError(Error('nokey'))
  assert.equal(nokey.status, 503)
  assert.doesNotMatch(nokey.message, /GEMINI|\.env/)
  assert.equal(toHttpError(Error('quota')).status, 429)
  assert.equal(toHttpError(Error('nodoc')).status, 400)
  assert.equal(toHttpError(Error('something internal')).status, 500)
  assert.doesNotMatch(toHttpError(Error('something internal')).message, /internal/)
})

// Tests for the new-quiz length rule (10, 20 or custom 10-30 whole numbers).
const test = require('node:test')
const assert = require('node:assert/strict')
const { parseQuestionCount, isValidQuestionCount, MIN_QUESTIONS, MAX_QUESTIONS, DEFAULT_QUESTIONS } = require('../utils/questionCount')

test('accepts 10, 20 and any whole number 10-30', () => {
  assert.deepEqual([MIN_QUESTIONS, MAX_QUESTIONS, DEFAULT_QUESTIONS], [10, 30, 10])
  for (const n of [10, 11, 15, 20, 25, 29, 30]) assert.equal(parseQuestionCount(n), n)
})

test('omitting the count falls back to the default of 10', () => {
  assert.equal(parseQuestionCount(undefined), 10)
})

test('rejects 5, values below 10 and above 30', () => {
  for (const n of [5, 1, 0, 9, 31, 100, -10]) assert.throws(() => parseQuestionCount(n), /count/, String(n))
})

test('rejects decimals and non-numbers (numeric strings, null, booleans, arrays, objects, NaN, Infinity)', () => {
  for (const n of [10.5, 19.99, '10', '20', '', null, true, false, [], [10], {}, NaN, Infinity, -Infinity]) {
    assert.throws(() => parseQuestionCount(n), /count/, String(n))
    assert.equal(isValidQuestionCount(n), false)
  }
})

// The one rule for how many questions a NEW AI Practice quiz may have.
// Shared by the HTTP controller and the quiz service so the limits can never drift apart.
// (The frontend mirrors these numbers in src/components/quiz/PracticeSetup.jsx.)
//
// Allowed: any whole number from 10 through 30 (the UI offers 10, 20 and "Custom").
// Rejected: 5, anything below 10 or above 30, decimals, numeric strings, booleans, null,
// arrays/objects, NaN/Infinity. Only an omitted value (undefined) falls back to the default.

const MIN_QUESTIONS = 10
const MAX_QUESTIONS = 30
const DEFAULT_QUESTIONS = 10
const QUESTION_COUNT_MESSAGE = `Choose 10 or 20 questions, or a custom whole number from ${MIN_QUESTIONS} to ${MAX_QUESTIONS}.`

const isValidQuestionCount = (n) => typeof n === 'number' && Number.isInteger(n) && n >= MIN_QUESTIONS && n <= MAX_QUESTIONS

/** -> the validated number, DEFAULT_QUESTIONS when omitted; throws Error('count') for anything invalid. */
function parseQuestionCount(n) {
  if (n === undefined) return DEFAULT_QUESTIONS
  if (!isValidQuestionCount(n)) throw Error('count')
  return n
}

module.exports = { MIN_QUESTIONS, MAX_QUESTIONS, DEFAULT_QUESTIONS, QUESTION_COUNT_MESSAGE, isValidQuestionCount, parseQuestionCount }

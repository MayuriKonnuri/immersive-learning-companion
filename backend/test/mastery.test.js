// Pure-logic tests for Concept Mastery averaging (no database, no network).
const test = require('node:test')
const assert = require('node:assert/strict')
const { conceptPercentage, averageMastery, entriesForConcept } = require('../services/tutor/masteryMath')

const e = (id, correct, total) => ({ id, correct, total })

test('first attempt at 0% is a genuine 0, not "no data"', () => {
  const r = averageMastery([e('a1', 0, 10)])
  assert.equal(r.score, 0)
  assert.equal(r.attempts, 1)
  assert.equal(averageMastery([]).score, null) // no attempts -> null, never a default zero
})

test('0% then 70% -> 35%', () => {
  assert.equal(averageMastery([e('a1', 0, 10), e('a2', 7, 10)]).score, 35)
})

test('0%, 70%, 80% -> 50% (three or more attempts)', () => {
  assert.equal(averageMastery([e('a1', 0, 10), e('a2', 7, 10), e('a3', 8, 10)]).score, 50)
  assert.equal(averageMastery([e('a1', 0, 10), e('a2', 7, 10), e('a3', 8, 10), e('a4', 10, 10)]).score, 63) // 250/4 = 62.5 -> 63
})

test('different quiz lengths are normalised to percentages before averaging', () => {
  // 7/10 = 70% and 8/20 = 40% -> mean 55, NOT pooled 15/30 = 50 and not a weighted-by-length figure
  const r = averageMastery([e('a1', 7, 10), e('a2', 8, 20)])
  assert.equal(r.score, 55)
  assert.equal(r.correct, 15)
  assert.equal(r.total, 30)
  assert.equal(conceptPercentage(14, 20), conceptPercentage(7, 10)) // same percentage, whatever the length
})

test('rounds once at the end (no compounding of rounded values)', () => {
  // 1/3 = 33.33.., 2/3 = 66.66.. -> mean exactly 50 (rounding each first would give 33 + 67 = 50 too, but 1/3,1/3,2/3 would differ)
  assert.equal(averageMastery([e('a', 1, 3), e('b', 1, 3), e('c', 2, 3)]).score, 44) // (33.33+33.33+66.67)/3 = 44.44
})

test('a duplicate submission / retry / reload presenting the same attempt does not change the average', () => {
  const once = averageMastery([e('a1', 0, 10), e('a2', 7, 10)])
  const retried = averageMastery([e('a1', 0, 10), e('a2', 7, 10), e('a2', 7, 10), e('a1', 0, 10)])
  assert.deepEqual(retried, once)
  assert.equal(retried.score, 35)
})

test('incomplete / unusable entries are not counted', () => {
  const r = averageMastery([e('a1', 0, 10), e('bad1', 3, 0), e('bad2', undefined, 10), e('bad3', 12, 10), e('bad4', -1, 10), null, undefined, e('a2', 7, 10)])
  assert.equal(r.score, 35)
  assert.equal(r.attempts, 2)
  assert.deepEqual(averageMastery(undefined), { score: null, attempts: 0, correct: 0, total: 0 })
  assert.equal(conceptPercentage(NaN, 10), null)
})

test('entriesForConcept: only that student, only that topic + concept; attempts without concept data add nothing', () => {
  const attempts = [
    { _id: 1, user: 'u1', byConcept: [{ topic: 'DSA', concept: 'Big Data', c: 0, t: 5 }, { topic: 'DSA', concept: 'Stacks', c: 4, t: 5 }] },
    { _id: 2, user: 'u2', byConcept: [{ topic: 'DSA', concept: 'Big Data', c: 5, t: 5 }] }, // another student
    { _id: 3, user: 'u1', byConcept: [{ topic: 'DSA', concept: 'Big Data', c: 7, t: 10 }] },
    { _id: 4, user: 'u1' }, // no byConcept (older / incomplete row)
    { _id: 5, user: 'u1', byConcept: [{ topic: 'Other', concept: 'Big Data', c: 5, t: 5 }] }, // same concept name, different topic
  ]
  const mine = entriesForConcept(attempts, 'u1', 'DSA', 'Big Data')
  assert.deepEqual(mine.map((x) => x.id), [1, 3])
  assert.equal(averageMastery(mine).score, 35) // (0% + 70%) / 2
  assert.equal(averageMastery(entriesForConcept(attempts, 'u2', 'DSA', 'Big Data')).score, 100) // isolation
  assert.equal(averageMastery(entriesForConcept(attempts, 'nobody', 'DSA', 'Big Data')).score, null)
})

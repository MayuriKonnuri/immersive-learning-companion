// Run with: node --test src/utils/recency.test.js   (pure logic, no browser)
import test from 'node:test'
import assert from 'node:assert/strict'
import { newestFirst } from './recency.js'

test('newest first, nothing dropped, input untouched', () => {
  const input = [{ id: 'a', uploadedAtMs: 100 }, { id: 'c', uploadedAtMs: 300 }, { id: 'b', uploadedAtMs: 200 }]
  const out = newestFirst(input)
  assert.deepEqual(out.map((x) => x.id), ['c', 'b', 'a'])
  assert.equal(out.length, input.length)
  assert.deepEqual(input.map((x) => x.id), ['a', 'c', 'b'])
})

test('items without a timestamp keep their relative order after dated ones', () => {
  const out = newestFirst([{ id: 'x' }, { id: 'y', uploadedAtMs: 5 }, { id: 'z' }])
  assert.deepEqual(out.map((i) => i.id), ['y', 'x', 'z'])
})

test('preview + View all slices of the same sorted list never lose items', () => {
  const sorted = newestFirst([{ id: 1, uploadedAtMs: 1 }, { id: 2, uploadedAtMs: 2 }, { id: 3, uploadedAtMs: 3 }])
  assert.deepEqual(sorted.slice(0, 1).map((i) => i.id), [3]) // collapsed preview = newest only
  assert.deepEqual(sorted.map((i) => i.id), [3, 2, 1]) // View all = complete collection
})

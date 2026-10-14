// Service-level tests that run the REAL practiceService / rag / controller code against small in-memory fakes of the
// Mongoose models (no MongoDB, no Gemini, no network). They prove the logic around the database — idempotent
// mastery, legacy backfill, user isolation, selected-document scope, request validation — NOT real MongoDB behaviour
// (unique indexes, concurrent writes, GridFS). Those still need a run against a real database.
const test = require('node:test')
const assert = require('node:assert/strict')
const Module = require('module')

// ---------- in-memory fakes ----------
const match = (doc, filter) =>
  Object.entries(filter).every(([k, v]) => {
    if (k === '$or') return v.some((f) => match(doc, f))
    if (k === 'byConcept') return (doc.byConcept || []).some((c) => c.topic === v.$elemMatch.topic && c.concept === v.$elemMatch.concept)
    if (k === '_id' && v && v.$in) return v.$in.map(String).includes(String(doc._id))
    if (v && typeof v === 'object' && '$exists' in v) return (doc[k] !== undefined) === v.$exists
    if (v && typeof v === 'object' && '$lte' in v) return doc[k] !== undefined && doc[k] <= v.$lte
    return String(doc[k]) === String(v)
  })

let seq = 0
const store = { mastery: [], attempts: [], materials: [] }

class FakeMastery {
  constructor(f) {
    Object.assign(this, { score: 0, c: 0, t: 0, stage: 0, needExplain: false }, f)
    this._isNew = true
  }
  async save() {
    if (this._isNew) {
      if (store.mastery.some((m) => m.user === this.user && m.topic === this.topic && m.concept === this.concept)) throw Object.assign(Error('dup'), { code: 11000 })
      this._id = ++seq
      store.mastery.push(this)
      this._isNew = false
    }
    return this
  }
  static async findOne(filter) {
    return store.mastery.find((m) => match(m, filter)) || null
  }
  static async find(filter) {
    return store.mastery.filter((m) => match(m, filter))
  }
  static async updateOne(filter, update) {
    const d = store.mastery.find((m) => match(m, filter))
    if (d) Object.assign(d, update.$set)
    return { matchedCount: d ? 1 : 0 }
  }
}
const query = (rows) => ({ select: () => query(rows), sort: () => query(rows), limit: () => query(rows), lean: async () => rows })
const FakeAttempt = { find: (filter) => query(store.attempts.filter((a) => match(a, filter))) }
const FakeMaterial = {
  find: async (filter) => store.materials.filter((m) => String(m.user) === String(filter.user) && filter._id.$in.map(String).includes(String(m._id))),
}
const stubModel = {}
const fakes = {
  mongoose: {
    isValidObjectId: (x) => typeof x === 'string' && /^[a-f0-9]{24}$/.test(x),
    Types: { ObjectId: class { constructor(v) { this.v = v } toString() { return this.v } } },
  },
}
const models = { Mastery: FakeMastery, PracticeAttempt: FakeAttempt, Material: FakeMaterial, PracticeQuiz: stubModel, Mistake: stubModel, TutorEvent: stubModel, MaterialChunk: stubModel, StudyArtifact: stubModel, Message: stubModel, Conversation: stubModel }

const origLoad = Module._load
Module._load = function (request, parent, isMain) {
  if (fakes[request]) return fakes[request]
  const m = /models\/(\w+)$/.exec(request)
  if (m && models[m[1]]) return models[m[1]]
  return origLoad.apply(this, arguments)
}
test.after(() => {
  Module._load = origLoad
})

const practice = require('../services/tutor/practiceService')
const rag = require('../services/tutor/rag')
const controller = require('../controllers/practiceController')

const reset = () => {
  store.mastery.length = 0
  store.attempts.length = 0
  store.materials.length = 0
}
const addAttempt = (user, c, t, concept = 'Big Data', topic = 'Data') => {
  const a = { _id: ++seq, user, byConcept: [{ topic, concept, c, t }] }
  store.attempts.push(a)
  return a
}
const mastery = (user, concept = 'Big Data', topic = 'Data') => store.mastery.find((m) => m.user === user && m.topic === topic && m.concept === concept)

test('first attempt at 0% is stored as a real 0 with attemptCount 1', async () => {
  reset()
  addAttempt('u1', 0, 10)
  await practice.updateMastery('u1', 'Data', 'Big Data', 0, 10, false, 0)
  assert.equal(mastery('u1').score, 0)
  assert.equal(mastery('u1').attemptCount, 1)
})

test('second attempt at 70% -> 35%; third at 80% -> 50%', async () => {
  reset()
  addAttempt('u1', 0, 10)
  await practice.updateMastery('u1', 'Data', 'Big Data', 0, 10, false, 0)
  addAttempt('u1', 7, 10)
  await practice.updateMastery('u1', 'Data', 'Big Data', 7, 10, false, 0)
  assert.equal(mastery('u1').score, 35)
  assert.equal(mastery('u1').attemptCount, 2)
  addAttempt('u1', 8, 10)
  await practice.updateMastery('u1', 'Data', 'Big Data', 8, 10, false, 0)
  assert.equal(mastery('u1').score, 50)
  assert.equal(mastery('u1').attemptCount, 3)
})

test('different quiz lengths are normalised (7/10 and 8/20 -> 55%)', async () => {
  reset()
  addAttempt('u1', 7, 10)
  await practice.updateMastery('u1', 'Data', 'Big Data', 7, 10, false, 0)
  addAttempt('u1', 8, 20)
  await practice.updateMastery('u1', 'Data', 'Big Data', 8, 20, false, 0)
  assert.equal(mastery('u1').score, 55)
  assert.equal(mastery('u1').t, 30)
})

test('duplicate request / retry / reload: recomputing the same attempts never changes the result', async () => {
  reset()
  addAttempt('u1', 0, 10)
  addAttempt('u1', 7, 10)
  for (let i = 0; i < 4; i++) await practice.updateMastery('u1', 'Data', 'Big Data', 7, 10, false, 0)
  assert.equal(store.mastery.length, 1) // one document, no duplicates
  assert.equal(mastery('u1').score, 35)
  assert.equal(mastery('u1').attemptCount, 2)
  assert.equal(mastery('u1').t, 20)
})

test('a slower, staler recomputation cannot overwrite a result that saw more attempts', async () => {
  reset()
  addAttempt('u1', 0, 10)
  await practice.updateMastery('u1', 'Data', 'Big Data', 0, 10, false, 0)
  Object.assign(mastery('u1'), { score: 50, attemptCount: 3 }) // a later writer already saved 3 attempts
  await practice.updateMastery('u1', 'Data', 'Big Data', 0, 10, false, 0) // stale: sees only 1
  assert.equal(mastery('u1').score, 50)
  assert.equal(mastery('u1').attemptCount, 3)
})

test("user isolation: one student's attempts never touch another's mastery", async () => {
  reset()
  addAttempt('u1', 0, 10)
  addAttempt('u1', 7, 10)
  addAttempt('u2', 10, 10)
  await practice.updateMastery('u1', 'Data', 'Big Data', 7, 10, false, 0)
  await practice.updateMastery('u2', 'Data', 'Big Data', 10, 10, false, 0)
  assert.equal(mastery('u1').score, 35)
  assert.equal(mastery('u2').score, 100)
  assert.equal(store.mastery.length, 2)
})

test('the adaptive ladder still moves, separately from the average', async () => {
  reset()
  addAttempt('u1', 2, 10)
  await practice.updateMastery('u1', 'Data', 'Big Data', 2, 10, false, 0) // 20% -> back to stage 0 + explanation
  assert.equal(mastery('u1').stage, 0)
  assert.equal(mastery('u1').needExplain, true)
  addAttempt('u1', 9, 10)
  await practice.updateMastery('u1', 'Data', 'Big Data', 9, 10, true, 0) // adaptive success at level 0 -> stage 1
  assert.equal(mastery('u1').stage, 1)
  assert.equal(mastery('u1').score, 55) // mean(20, 90), not influenced by the ladder
})

test('no attempts / legacy documents: backfill re-derives from history, leaves orphans untouched', async () => {
  reset()
  addAttempt('u1', 0, 10)
  addAttempt('u1', 7, 10)
  const legacy = new FakeMastery({ user: 'u1', topic: 'Data', concept: 'Big Data', score: 90, c: 7, t: 20 }) // old weighted formula, no attemptCount
  await legacy.save()
  const orphan = new FakeMastery({ user: 'u1', topic: 'Data', concept: 'Gone', score: 66, c: 4, t: 6 }) // its attempts no longer exist
  await orphan.save()
  const fixed = await practice.backfillMastery('u1')
  assert.equal(fixed, 1)
  assert.equal(mastery('u1').score, 35)
  assert.equal(mastery('u1').attemptCount, 2)
  assert.equal(mastery('u1', 'Gone').score, 66) // untouched
  assert.equal(mastery('u1', 'Gone').attemptCount, undefined)
  assert.equal(await practice.backfillMastery('nobody'), 0)
})

test('question count: the controller and the service both reject 5, <10, >30, decimals and non-numbers', async () => {
  const call = (n) => controller.createQuiz({ body: { mode: 'topic', topic: 'Stacks', n }, user: { id: 'u1' } }, { json() { throw Error('should not generate') } })
  for (const n of [5, 9, 31, 10.5, '10', null, true]) await assert.rejects(call(n), (e) => e.status === 400 && /10/.test(e.message), String(n))
  for (const n of [5, 9, 31, 10.5, '10']) await assert.rejects(practice.createQuiz('u1', { mode: 'topic', topic: 'Stacks', n }), /count/, `service ${n}`)
})

test('selected-document scope: one JD alone is fine; a JD mixed with notes or another JD is refused; foreign ids are ignored', async () => {
  reset()
  const id = (n) => String(n).padStart(24, 'a')
  const mat = (n, user, category) => store.materials.push({ _id: id(n), user, category, processingStatus: 'processed', originalName: `f${n}` })
  mat(1, 'u1', 'company_jd')
  mat(2, 'u1', 'company_jd')
  mat(3, 'u1', undefined) // legacy study file
  mat(4, 'u2', 'company_jd') // someone else's JD
  assert.equal((await rag.readyMaterials('u1', [id(1)])).length, 1)
  await assert.rejects(rag.readyMaterials('u1', [id(1), id(2)]), /scope/)
  await assert.rejects(rag.readyMaterials('u1', [id(1), id(3)]), /scope/)
  assert.equal((await rag.readyMaterials('u1', [id(3)])).length, 1)
  assert.equal((await rag.readyMaterials('u1', [id(4)])).length, 0) // not u1's: simply doesn't exist for u1
  assert.equal((await rag.readyMaterials('u1', [id(1), id(4)])).length, 1) // the foreign id is ignored, never retrieved
})

// Pure-logic tests for the AI Tutor progress rules (no database, no network).
const test = require('node:test')
const assert = require('node:assert/strict')
const { classifyModule, classifyConcept, buildRecommendations } = require('../services/tutor/progressService')

test('classifyModule: needs enough attempts AND questions before judging', () => {
  assert.equal(classifyModule({ attempts: 1, questions: 20, accuracy: 10 }), 'insufficient') // one attempt is never "weak"
  assert.equal(classifyModule({ attempts: 3, questions: 5, accuracy: 10 }), 'insufficient')
  assert.equal(classifyModule({ attempts: 2, questions: 10, accuracy: null }), 'insufficient')
  assert.equal(classifyModule({ attempts: 2, questions: 10, accuracy: 59 }), 'needs-practice')
  assert.equal(classifyModule({ attempts: 2, questions: 10, accuracy: 60 }), 'developing')
  assert.equal(classifyModule({ attempts: 2, questions: 10, accuracy: 79 }), 'developing')
  assert.equal(classifyModule({ attempts: 2, questions: 10, accuracy: 80 }), 'strong')
})

test('classifyConcept: needs 6 answered questions; boundaries', () => {
  assert.equal(classifyConcept({ mastery: 0, questions: 5 }), 'insufficient')
  assert.equal(classifyConcept({ mastery: 0, questions: 6 }), 'needs-practice')
  assert.equal(classifyConcept({ mastery: 59, questions: 6 }), 'needs-practice')
  assert.equal(classifyConcept({ mastery: 60, questions: 6 }), 'developing')
  assert.equal(classifyConcept({ mastery: 80, questions: 6 }), 'strong')
})

test('buildRecommendations: structured, deduplicated, capped at 4, nothing for thin data', () => {
  assert.deepEqual(buildRecommendations({ modules: [], concepts: [], frequentMistakes: [] }), [])
  const modules = [
    { moduleId: 'stack', subjectId: 'dsa', accuracy: 40, attempts: 3, status: 'needs-practice', lastDifficulty: 'Easy' },
    { moduleId: 'bus_topology', subjectId: 'computer_networks', accuracy: 92, attempts: 2, status: 'strong', lastDifficulty: 'Medium' },
    { moduleId: 'queue', subjectId: 'dsa', accuracy: 90, attempts: 2, status: 'strong', lastDifficulty: 'Hard' },
    { moduleId: 'deque', subjectId: 'dsa', accuracy: 70, attempts: 2, status: 'developing', lastDifficulty: 'Easy' },
  ]
  const concepts = [{ concept: 'LIFO', topic: 'DSA', mastery: 30, status: 'needs-practice' }, { concept: 'Hubs', topic: 'Computer Networks', mastery: 90, status: 'strong' }]
  const recs = buildRecommendations({ modules, concepts, frequentMistakes: [{ concept: 'LIFO', topic: 'DSA', count: 5 }, { concept: 'Pointers', topic: 'DSA', count: 3 }, { concept: 'Edge', topic: 'DSA', count: 2 }] })
  assert.deepEqual(recs.map((r) => r.kind), ['weak-module', 'weak-concept', 'repeat-mistakes', 'level-up'])
  assert.equal(recs[0].suggestedDifficulty, 'Easy') // accuracy < 50
  assert.equal(recs[2].concept, 'Pointers') // LIFO already covered; 2 mistakes is not "frequent"
  assert.deepEqual([recs[3].moduleId, recs[3].suggestedDifficulty], ['bus_topology', 'Hard']) // queue is already Hard -> no level-up
  assert.ok(buildRecommendations({ modules, concepts, frequentMistakes: [] }).length <= 4)
})

// Pure-logic tests for the Company JD category rules (no database, no network).
const test = require('node:test')
const assert = require('node:assert/strict')
const { parseCategoryFields, categoryFilter, scopeAllowed, categoryOf, isStudy, cleanLabel } = require('../utils/materialCategory')

test('a Company JD needs company and role; labels are cleaned and bounded', () => {
  assert.deepEqual(parseCategoryFields({ category: 'company_jd', company: '  Acme \n Corp ', role: 'SDE' }), { ok: true, category: 'company_jd', company: 'Acme Corp', role: 'SDE' })
  for (const bad of [{ company: '', role: 'SDE' }, { company: 'Acme', role: '   ' }, { company: undefined, role: undefined }]) {
    assert.equal(parseCategoryFields({ category: 'company_jd', ...bad }).ok, false)
  }
  assert.equal(cleanLabel('x'.repeat(500)).length, 120)
})

test('categories: default study, unknown values rejected, study drops company/role', () => {
  assert.deepEqual(parseCategoryFields({}), { ok: true, category: 'study', company: '', role: '' })
  assert.deepEqual(parseCategoryFields({ category: 'study', company: 'Acme', role: 'SDE' }), { ok: true, category: 'study', company: '', role: '' })
  for (const bad of ['jd', 'COMPANY_JD', 5, {}, ['company_jd']]) assert.equal(parseCategoryFields({ category: bad, company: 'a', role: 'b' }).ok, false)
})

test('legacy files with no category field are study materials', () => {
  assert.equal(categoryOf({}), 'study')
  assert.equal(categoryOf({ category: undefined }), 'study')
  assert.equal(isStudy({ originalName: 'old.pdf' }), true)
  assert.equal(isStudy({ category: 'company_jd' }), false)
  assert.deepEqual(categoryFilter('study'), { category: { $ne: 'company_jd' } }) // matches files without the field
  assert.deepEqual(categoryFilter('company_jd'), { category: 'company_jd' })
  assert.deepEqual(categoryFilter(undefined), {})
})

test('selected-document scope: one JD alone, or study materials — never a JD mixed with anything else', () => {
  const jd = { category: 'company_jd' }
  const jd2 = { category: 'company_jd' }
  const notes = {}
  assert.equal(scopeAllowed([jd]), true)
  assert.equal(scopeAllowed([notes, { category: 'study' }]), true)
  assert.equal(scopeAllowed([]), true)
  assert.equal(scopeAllowed([jd, jd2]), false) // two JDs would blend companies
  assert.equal(scopeAllowed([jd, notes]), false)
})

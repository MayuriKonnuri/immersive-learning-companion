// Material categories — pure helpers (no database), unit-tested in test/companyJd.test.js.
//
//   'study'       ordinary learning files (class notes, textbooks, PDFs, PPTs ...)
//   'company_jd'  a company job description, kept with its company name and role
//
// BACKWARD COMPATIBILITY: materials saved before categories existed have no `category` field at all.
// They are treated as 'study' everywhere (see `isStudy`) and are never rewritten, so no migration is needed.

const STUDY = 'study'
const COMPANY_JD = 'company_jd'
const CATEGORIES = [STUDY, COMPANY_JD]
const MAX_LABEL = 120

/** Collapses whitespace/control characters and bounds the length. */
const cleanLabel = (value) =>
  String(value === undefined || value === null ? '' : value)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_LABEL)

const categoryOf = (material) => (material && material.category === COMPANY_JD ? COMPANY_JD : STUDY)
const isJd = (material) => categoryOf(material) === COMPANY_JD
const isStudy = (material) => !isJd(material)

/**
 * Validates the category fields of an upload / edit.
 * -> { ok: true, category, company, role } | { ok: false, message }
 * A Company JD needs a company name and a role; study materials ignore (and clear) them.
 * A category that is not a string, or not one of CATEGORIES, is rejected rather than guessed.
 */
function parseCategoryFields({ category, company, role }, fallbackCategory = STUDY) {
  let cat = fallbackCategory
  if (category !== undefined && category !== null && category !== '') {
    if (typeof category !== 'string' || !CATEGORIES.includes(category)) return { ok: false, message: 'Choose Study Materials or Company JDs.' }
    cat = category
  }
  if (cat === STUDY) return { ok: true, category: STUDY, company: '', role: '' }
  const c = cleanLabel(company)
  const r = cleanLabel(role)
  if (!c || !r) return { ok: false, message: 'Enter the company name and the job role for this job description.' }
  return { ok: true, category: COMPANY_JD, company: c, role: r }
}

/** Mongo filter fragment for a list request: 'company_jd' | 'study' (matches legacy files without the field) | all. */
function categoryFilter(category) {
  if (category === COMPANY_JD) return { category: COMPANY_JD }
  if (category === STUDY) return { category: { $ne: COMPANY_JD } }
  return {}
}

/**
 * A request may use ONE Company JD, or any number of study materials — never a JD together with anything else.
 * `owned` = the requester's materials among the requested ids. -> true when the combination is allowed.
 */
const scopeAllowed = (owned) => {
  const jds = owned.filter(isJd).length
  return jds === 0 || owned.length === 1
}

module.exports = { STUDY, COMPANY_JD, CATEGORIES, MAX_LABEL, cleanLabel, categoryOf, isJd, isStudy, parseCategoryFields, categoryFilter, scopeAllowed }

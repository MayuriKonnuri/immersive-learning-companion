// Study Tools: summary, notes, ... generated from the student's own materials via the shared RAG.
// Ported from the AI Tutor project's study.js (JSON store -> MongoDB, anonymous owner -> signed-in user).
// Every query is scoped by `user`.
const mongoose = require('mongoose')
const StudyArtifact = require('../../models/StudyArtifact')
const PracticeQuiz = require('../../models/PracticeQuiz')
const TutorEvent = require('../../models/TutorEvent')
const { ai } = require('./aiService')
const { retrieve, leadingChunks, ctxText, sourcesOf, readyMaterials } = require('./rag')

const TOOLS = {
  summary: { label: 'Summary', hint: 'main ideas overview', p: 'Write a clear, well-structured summary in markdown: a 2-3 sentence overview, then the key points as short bullets.' },
  trick: { label: 'Short Trick', hint: 'definitions formulas steps', p: 'Give memorable short tricks, mnemonics, analogies and shortcuts to remember the key ideas. Each trick: name, the trick, and what it helps remember. Markdown.' },
  revision: { label: 'Quick Revision', hint: 'key points formulas pitfalls', p: 'Write a one-page quick revision sheet: key definitions, formulas/complexities, common pitfalls and a last-minute checklist. Dense, scannable markdown bullets.' },
  notes: { label: 'Structured Notes', hint: 'concepts definitions examples', p: 'Write structured study notes in markdown with headings and subheadings, definitions, short examples and (where relevant) small code blocks.' },
  exam: { label: 'Exam-Focused Points', hint: 'important exam questions definitions differences', p: 'List the exam-focused points: most likely questions, must-know definitions, important differences/comparisons, and 5 sample short-answer questions with brief model answers. Markdown.' },
}

// Company JD tools: used from the Company JDs area of My Materials, on ONE selected job description.
// They run through the same retrieval, saving and caching as every other Study Tool.
Object.assign(TOOLS, {
  jd_skills: {
    jd: true,
    label: 'Skills & Eligibility',
    hint: 'required skills eligibility responsibilities qualifications experience tools technologies',
    p: 'Analyse this job description and write markdown with these sections: **Role overview** (company, role, one or two lines), **Required skills** (technical and soft skills as short bullets), **Tools & technologies**, **Eligibility criteria** (education, experience, CGPA/percentage cut-offs, graduation year, location or any other condition), **Responsibilities**, and **Nice to have**. Use ONLY what the job description says. If a section is not covered by it, write "Not stated in the job description" instead of guessing.',
  },
  jd_plan: {
    jd: true,
    label: 'Preparation Plan',
    hint: 'required skills technologies responsibilities qualifications',
    p: 'Create a targeted placement preparation plan for this job description in markdown: a short list of the skills to prioritise (taken from the job description), then a week-by-week plan (assume 4 weeks unless the job description implies otherwise) with concrete topics, practice tasks and revision checkpoints, then a final-week revision checklist and 5 likely interview or test question areas. Base the priorities ONLY on the skills and requirements the job description states; label any general advice as "General advice".',
  },
})

const isJdDoc = (d) => !!d && d.category === 'company_jd'

/** Study Tools list. Ordinary Study Materials get the five classic tools; a Company JD (scope 'jd') also gets its own tools first. */
const toolList = (scope) =>
  Object.entries(TOOLS)
    .filter(([, t]) => (scope === 'jd' ? true : !t.jd))
    .sort(([, a], [, b]) => (scope === 'jd' ? Number(!!b.jd) - Number(!!a.jd) : 0))
    .map(([id, t]) => ({ id, label: t.label, hint: t.hint, jd: !!t.jd }))

/**
 * Creates (or returns the saved) study resource.
 * Throws short codes: 'default' (bad input), 'nodoc' (material not ready / not yours), 'empty', plus AI errors.
 */
async function generate(userId, { tool, topic, docIds, regen }) {
  const T = TOOLS[tool]
  if (!T) throw Error('default')
  topic = String(topic || '').trim().slice(0, 120)
  const ids = Array.isArray(docIds) ? docIds : []
  const docs = ids.length ? await readyMaterials(userId, ids) : []
  if (ids.length && !docs.length) throw Error('nodoc')
  // Company JD tools only make sense on exactly one job description.
  if (T.jd && !(docs.length === 1 && isJdDoc(docs[0]))) throw Error('scope')
  if (!topic && docs.length === 1 && isJdDoc(docs[0])) topic = `${docs[0].role} at ${docs[0].company}`.slice(0, 120)
  if (!topic && !docs.length) throw Error('default')

  const key = docs.map((d) => String(d._id)).sort().join(',')
  let art = await StudyArtifact.findOne({ user: userId, tool, topic, key })
  if (art && !regen) return art

  let src = ''
  let sources = []
  if (docs.length) {
    const matIds = docs.map((d) => d._id)
    const seen = new Set()
    const chosen = []
    for (const q of T.jd ? [T.hint, 'requirements and qualifications', 'responsibilities'] : [`${topic} ${T.hint}`, topic || 'key concepts', 'definitions and examples']) {
      for (const c of await retrieve(userId, matIds, q, 8)) {
        const cid = String(c._id)
        if (!seen.has(cid) && chosen.length < 14) {
          seen.add(cid)
          chosen.push(c)
        }
      }
    }
    if (!chosen.length) chosen.push(...(await leadingChunks(userId, matIds, 12)))
    if (!chosen.length) throw Error('empty')
    src = ctxText(chosen)
    sources = sourcesOf(chosen)
  }

  const prompt = `Topic: ${topic || 'the uploaded material'}\n${
    src
      ? `Base the answer ONLY on this uploaded material (do not add facts that are not in it; you may clarify):\n${src.slice(0, 22000)}\n`
      : 'Use your general computer-science knowledge.\n'
  }Task: ${T.p}`
  const content = await ai.generate(prompt, T.jd ? 'You are a careful placement-preparation mentor. Stay faithful to the job description; never invent requirements. Do not generate images.' : 'You are a friendly, precise Computer Science tutor. Do not generate images.')
  const title = `${T.label}: ${topic || docs.map((d) => d.originalName).join(', ')}`.slice(0, 90)

  if (art) {
    art.content = content
    art.sources = sources
    art.title = art.title || title
    await art.save()
  } else {
    art = await StudyArtifact.create({ user: userId, tool, topic, key, materials: docs.map((d) => d._id), title, content, sources })
  }
  await TutorEvent.create({ user: userId, type: 'study', tool })
  return art
}

/** Saved resources, newest first; optionally only those built from one material. */
async function listArtifacts(userId, materialId) {
  const filter = { user: userId }
  if (materialId) filter.materials = new mongoose.Types.ObjectId(materialId)
  return StudyArtifact.find(filter).sort({ createdAt: -1 }).limit(100)
}

async function renameArtifact(userId, id, title) {
  const next = String(title || '').trim().slice(0, 90)
  if (!next) return null
  return StudyArtifact.findOneAndUpdate({ _id: id, user: userId }, { $set: { title: next } }, { returnDocument: 'after' })
}

async function deleteArtifact(userId, id) {
  const r = await StudyArtifact.deleteOne({ _id: id, user: userId })
  return r.deletedCount > 0
}

/**
 * Called when a Material is deleted: resources made from it go with it (their citations would
 * point at a file that no longer exists); quizzes keep their history but forget the material link.
 */
async function removeMaterialData(userId, materialId) {
  await StudyArtifact.deleteMany({ user: userId, materials: materialId })
  await PracticeQuiz.updateMany({ user: userId, materials: materialId }, { $pull: { materials: materialId } })
}

module.exports = { TOOLS, toolList, generate, listArtifacts, renameArtifact, deleteArtifact, removeMaterialData }

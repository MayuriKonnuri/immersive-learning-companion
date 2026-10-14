// Test & Practice: AI quiz generation, scoring, mistake analysis, mastery and adaptive practice.
// Ported from the AI Tutor project's quiz.js (JSON store -> MongoDB, anonymous owner -> signed-in user).
// Every query is scoped by `user`.
const mongoose = require('mongoose')
const PracticeQuiz = require('../../models/PracticeQuiz')
const PracticeAttempt = require('../../models/PracticeAttempt')
const Mistake = require('../../models/Mistake')
const Mastery = require('../../models/Mastery')
const TutorEvent = require('../../models/TutorEvent')
const { ai } = require('./aiService')
const { retrieve, leadingChunks, ctxText, readyMaterials } = require('./rag')
const { averageMastery, entriesForConcept } = require('./masteryMath')
const { parseQuestionCount, DEFAULT_QUESTIONS } = require('../../utils/questionCount')

const JD = 'company_jd'
const isJd = (d) => !!d && d.category === JD

const LEVELS = ['Easy', 'Medium', 'Hard']
const TOPICS = ['DSA', 'Algorithms', 'DBMS', 'Operating Systems', 'Computer Networks', 'OOP', 'Computer Architecture', 'AI/ML', 'Theory of Computation', 'Software Engineering', 'Cybersecurity']
const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
const norm = (s) => String(s || '').trim().slice(0, 80)

function validate(raw, n, forceLevel) {
  const arr = Array.isArray(raw) ? raw : raw?.questions
  if (!Array.isArray(arr)) throw Error('bad')
  const seen = new Set()
  const out = []
  for (const x of arr) {
    if (!x || typeof x.q !== 'string' || !Array.isArray(x.options)) continue
    const options = x.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 6)
    const answer = Number.isInteger(x.answer) ? x.answer : parseInt(x.answer)
    if (options.length < 2 || !(answer >= 0 && answer < options.length) || seen.has(x.q.toLowerCase())) continue
    seen.add(x.q.toLowerCase())
    out.push({
      q: x.q.trim(),
      options,
      answer,
      topic: norm(x.topic) || 'General CS',
      concept: norm(x.concept) || norm(x.topic) || 'General',
      subconcept: norm(x.subconcept) || 'Core idea',
      difficulty: forceLevel || (LEVELS.includes(x.difficulty) ? x.difficulty : 'Medium'),
      explanation: String(x.explanation || '').slice(0, 600),
    })
  }
  if (!out.length) throw Error('bad')
  return out.slice(0, n)
}

/** Quiz as the student sees it: no correct answers or explanations. */
const publicQuiz = (q) => ({
  id: q._id.toString(),
  topic: q.topic,
  mode: q.mode,
  moduleId: q.moduleId || '',
  subjectId: q.subjectId || '',
  difficulty: q.difficulty,
  createdAt: q.createdAt,
  adaptive: q.adaptive || null,
  questions: q.questions.map((x) => ({ q: x.q, options: x.options })),
})

async function createQuiz(userId, { mode, topic, docIds, difficulty, n, concept, adaptive, moduleId, subjectId }) {
  n = parseQuestionCount(n) // 10-30 whole numbers only (throws Error('count'); the controller rejects first, this is the backstop)
  difficulty = ['Easy', 'Medium', 'Hard', 'Mixed'].includes(difficulty) ? difficulty : 'Mixed'
  topic = String(topic || concept || '').trim().slice(0, 120)
  let src = ''
  let docs = []
  let jd = null
  if (mode === 'material') {
    docs = await readyMaterials(userId, docIds)
    if (!docs.length) throw Error('nodoc')
    const matIds = docs.map((d) => d._id)
    const seen = new Set()
    const chosen = []
    jd = docs.length === 1 && isJd(docs[0]) ? docs[0] : null // readyMaterials already refuses a JD mixed with anything else
    const queries = jd
      ? [topic || 'required skills and qualifications', 'responsibilities and duties', 'tools technologies and programming languages', 'eligibility and experience requirements']
      : [topic || 'key concepts and definitions', 'important concepts', 'examples and applications', 'processes and differences']
    for (const q of queries) {
      for (const c of await retrieve(userId, matIds, q, 8)) {
        const cid = String(c._id)
        if (!seen.has(cid) && chosen.length < 16) {
          seen.add(cid)
          chosen.push(c)
        }
      }
    }
    if (!chosen.length) chosen.push(...(await leadingChunks(userId, matIds, 12)))
    if (!chosen.length) throw Error('empty')
    src = ctxText(chosen)
  } else if (!topic) throw Error('default')

  // Use the student's mistake history to target misconceptions for this concept.
  let hint = ''
  if (concept) {
    const ms = (await Mistake.find({ user: userId, concept }).sort({ createdAt: -1 }).limit(4).lean()).reverse().map((m) => m.q)
    if (ms.length) hint = `\nThe student previously struggled with these questions on this concept (target the same underlying ideas, but do NOT repeat them): ${ms.join(' | ')}`
  }
  const focus = moduleId && !adaptive ? ` Stay strictly on this one module; do not cover the rest of its subject.` : ''
  const jdFocus = jd ? ` These questions prepare a student for the role \"${jd.role}\" at ${jd.company} (placement preparation). Test the technical skills, tools, concepts and requirements named in the job description — not trivia about the company.` : ''
  const prompt = `Create exactly ${n} multiple-choice questions on "${topic || 'the material'}".${focus}${jdFocus} Difficulty: ${difficulty}${difficulty === 'Mixed' ? ' (mix of easy, medium, hard)' : ''}. Each question has 4 options (True/False questions may have 2) and exactly one correct answer; vary the position of the correct answer.${hint}\n${
    src ? `Base the questions ONLY on this uploaded material:\n${src.slice(0, 22000)}\n` : ''
  }Each question needs metadata. "topic" is the broad area, preferably one of: ${TOPICS.join(', ')}. "concept" is the specific concept and "subconcept" a finer part of it (short names). "explanation" is a 1-2 sentence reason the correct answer is right.\nJSON only: [{"q":"","options":["","","",""],"answer":0,"topic":"","concept":"","subconcept":"","difficulty":"Easy|Medium|Hard","explanation":""}]`
  const questions = validate(await ai.json(prompt, 'You write accurate, unambiguous Computer Science exam questions.'), n, difficulty === 'Mixed' ? null : difficulty)

  return PracticeQuiz.create({
    user: userId,
    mode: mode === 'material' ? 'material' : 'topic',
    topic: topic || (jd ? `${jd.role} at ${jd.company}`.slice(0, 80) : docs.map((d) => d.originalName).join(', ').slice(0, 80)),
    moduleId: moduleId || '',
    subjectId: subjectId || '',
    materials: docs.map((d) => d._id),
    difficulty,
    adaptive: adaptive || undefined,
    questions,
  })
}

const getQuiz = (userId, id) => (mongoose.isValidObjectId(id) ? PracticeQuiz.findOne({ _id: id, user: userId }) : null)

const listQuizzes = (userId) => PracticeQuiz.find({ user: userId }).sort({ createdAt: -1 }).limit(50)

const statusOf = (m) =>
  m < 30 ? { icon: '🌱', label: 'Needs Practice' } : m < 50 ? { icon: '💪', label: 'Keep Practicing' } : m < 70 ? { icon: '🚀', label: 'Improving' } : m < 82 ? { icon: '🎯', label: 'Almost Mastered' } : m < 94 ? { icon: '🏆', label: 'Strong' } : { icon: '✨', label: 'Mastered' }

/**
 * Concept Mastery for one concept, derived from the student's completed attempts (see masteryMath.js).
 * Reads the stored PracticeAttempt rows (one per submitted quiz, unique per user + quiz) — so the result
 * is the same however many times it is recomputed.
 */
async function masteryFromAttempts(userId, topic, concept) {
  const attempts = await PracticeAttempt.find({ user: userId, byConcept: { $elemMatch: { topic, concept } } })
    .select('user byConcept')
    .lean()
  return averageMastery(entriesForConcept(attempts, userId, topic, concept))
}

/**
 * Stores the averaged mastery (score / totals / attemptCount) and moves the adaptive ladder.
 * `c`/`t` are THIS attempt's result on the concept and only drive the ladder; the mastery score itself is
 * the mean over every completed attempt, never a blend with the ladder.
 */
async function updateMastery(userId, topic, concept, c, t, adaptive, level, retry = true) {
  try {
    const avg = await masteryFromAttempts(userId, topic, concept) // includes the attempt that was just saved
    let m = await Mastery.findOne({ user: userId, topic, concept })
    if (!m) m = new Mastery({ user: userId, topic, concept })
    const frac = t > 0 ? (c / t) * 100 : 0
    m.last = new Date()
    if (adaptive) {
      // advance the ladder only on success; step back on struggle
      if (frac >= 70) m.stage = Math.min(3, Math.max(m.stage, level + 1))
      else {
        m.stage = Math.max(0, level - 1)
        m.needExplain = true
      }
    } else if (frac < 60) {
      m.stage = 0
      m.needExplain = true
    }
    await m.save()
    if (avg.attempts) {
      // Guarded write: a slower, staler recomputation can never overwrite one that already saw more attempts.
      await Mastery.updateOne(
        { user: userId, topic, concept, $or: [{ attemptCount: { $exists: false } }, { attemptCount: { $lte: avg.attempts } }] },
        { $set: { score: avg.score, c: avg.correct, t: avg.total, attemptCount: avg.attempts } }
      )
    }
    return m
  } catch (e) {
    // Two quizzes finishing at the same moment can both try to create the same concept: retry once on the unique index.
    if (retry && e && e.code === 11000) return updateMastery(userId, topic, concept, c, t, adaptive, level, false)
    throw e
  }
}

/**
 * Older Mastery documents (written by the previous weighted formula) have no attemptCount. Re-derive them
 * from the attempt history so every concept on the graph follows the same averaging rule. Never deletes
 * anything; a concept whose attempts no longer exist keeps its stored values untouched.
 */
async function backfillMastery(userId) {
  const legacy = await Mastery.find({ user: userId, attemptCount: { $exists: false } })
  if (!legacy.length) return 0
  const attempts = await PracticeAttempt.find({ user: userId }).select('user byConcept').lean()
  let fixed = 0
  for (const m of legacy) {
    const avg = averageMastery(entriesForConcept(attempts, userId, m.topic, m.concept))
    if (!avg.attempts) continue
    await Mastery.updateOne({ _id: m._id, user: userId, attemptCount: { $exists: false } }, { $set: { score: avg.score, c: avg.correct, t: avg.total, attemptCount: avg.attempts } })
    fixed++
  }
  return fixed
}

/** Scores a quiz, explains the mistakes, stores the attempt + mistakes + mastery. A quiz can be submitted once. */
async function submitAttempt(userId, quizId, answers, seconds) {
  const peek = await getQuiz(userId, quizId)
  if (!peek) throw Error('default')
  if (!Array.isArray(answers)) throw Error('default')
  // Claim the quiz atomically so a double-click cannot count the same attempt twice.
  const qz = await PracticeQuiz.findOneAndUpdate({ _id: peek._id, user: userId, submittedAt: null }, { $set: { submittedAt: new Date() } }, { returnDocument: 'after' })
  if (!qz) {
    const e = Error('That quiz has already been submitted.')
    e.status = 409
    e.expose = true
    throw e
  }
  try {
    const picked = qz.questions.map((_, i) => (Number.isInteger(answers[i]) ? answers[i] : null))
    const total = qz.questions.length
    const byConcept = new Map()
    const byTopic = new Map()
    const wrong = []
    qz.questions.forEach((x, i) => {
      const ok = picked[i] === x.answer
      const tc = byTopic.get(x.topic) || byTopic.set(x.topic, { topic: x.topic, c: 0, t: 0 }).get(x.topic)
      const ck = x.topic + '||' + x.concept
      const cc = byConcept.get(ck) || byConcept.set(ck, { topic: x.topic, concept: x.concept, c: 0, t: 0, subs: new Map() }).get(ck)
      const sc = cc.subs.get(x.subconcept) || cc.subs.set(x.subconcept, { name: x.subconcept, c: 0, t: 0 }).get(x.subconcept)
      tc.t++
      cc.t++
      sc.t++
      if (ok) {
        tc.c++
        cc.c++
        sc.c++
      } else wrong.push(i)
    })

    // Mistake analysis; material-based tests also use the student's own material for context.
    let analysis = []
    if (wrong.length) {
      let extra = ''
      if (qz.mode === 'material' && qz.materials.length) {
        try {
          const cs = await retrieve(userId, qz.materials, wrong.map((i) => qz.questions[i].q).join(' ').slice(0, 600), 6)
          if (cs.length) extra = `\nRelevant excerpts from the student's material (cite only if truly used):\n${ctxText(cs).slice(0, 8000)}`
        } catch {
          /* explanations still work without it */
        }
      }
      try {
        const r = await ai.json(
          `A student answered some quiz questions incorrectly. For EACH, explain kindly and clearly.${extra}\n${JSON.stringify(
            wrong.map((i) => {
              const x = qz.questions[i]
              return { i, q: x.q, options: x.options, studentAnswer: x.options[picked[i]] ?? '(not answered)', correctAnswer: x.options[x.answer], concept: x.concept }
            })
          )}\nJSON only: [{"i":0,"whyWrong":"why the student's answer is incorrect","whyRight":"why the correct answer is correct","concept":"underlying concept explained simply","example":"a simple example","trick":"memory trick or empty string"}]`,
          'You are a patient CS tutor who explains mistakes without judgement.'
        )
        if (Array.isArray(r)) analysis = r
      } catch {
        /* fall back to the stored explanations */
      }
    }
    const review = wrong.map((i) => {
      const x = qz.questions[i]
      const a = analysis.find((z) => z && z.i === i) || {}
      return {
        i, q: x.q, options: x.options, studentAnswer: picked[i], correctAnswer: x.answer, topic: x.topic, concept: x.concept, subconcept: x.subconcept,
        whyWrong: a.whyWrong || 'This option doesn’t match the idea being tested here.',
        whyRight: a.whyRight || x.explanation || '',
        conceptNote: a.concept || '', example: a.example || '', trick: a.trick || '',
      }
    })

    const score = total - wrong.length
    const secs = clamp(Math.round(+seconds) || 0, 0, 86400)
    const conceptList = [...byConcept.values()].map((c) => ({ ...c, subs: [...c.subs.values()] }))
    const attempt = await PracticeAttempt.create({
      user: userId, quiz: qz._id, topic: qz.topic, mode: qz.mode, difficulty: qz.difficulty || '', moduleId: qz.moduleId || '', subjectId: qz.subjectId || '', materials: qz.materials,
      answers: picked, seconds: secs, score, total, accuracy: Math.round((score / total) * 100), byTopic: [...byTopic.values()], byConcept: conceptList, review, adaptive: qz.adaptive || undefined,
    })
    // From here the attempt is saved and the quiz stays "submitted": a failure below must not reopen the quiz,
    // or a retry would create a second attempt and duplicate mistakes. The attempt itself is the record of truth.
    try {
      if (review.length) {
        await Mistake.insertMany(
          review.map((r) => ({
            user: userId, attempt: attempt._id, quiz: qz._id, topic: r.topic, concept: r.concept, subconcept: r.subconcept, q: r.q,
            student: r.options[r.studentAnswer] ?? null, correct: r.options[r.correctAnswer], whyWrong: r.whyWrong, whyRight: r.whyRight,
          }))
        )
      }
      const lvl = qz.adaptive ? LEVELS.indexOf(qz.adaptive.level) : 0
      for (const c of conceptList) await updateMastery(userId, c.topic, c.concept, c.c, c.t, qz.adaptive && qz.adaptive.concept === c.concept, lvl)
      await TutorEvent.create({ user: userId, type: 'test', correct: score, total })
    } catch (bookkeeping) {
      console.error('[practice] attempt saved but follow-up records failed:', bookkeeping && bookkeeping.message)
    }
    return resultOf(attempt)
  } catch (e) {
    if (e && e.code === 11000) {
      // A simultaneous submit already saved this quiz's attempt: keep it submitted and report the conflict.
      const conflict = Error('That quiz has already been submitted.')
      conflict.status = 409
      conflict.expose = true
      throw conflict
    }
    await PracticeQuiz.updateOne({ _id: qz._id, user: userId }, { $set: { submittedAt: null } }).catch(() => {})
    throw e
  }
}

/** The attempt + the summaries the results screen shows. */
function resultOf(attempt) {
  const a = attempt.toObject ? attempt.toObject() : attempt
  return {
    attempt: { ...a, id: a._id.toString(), _id: undefined, __v: undefined, user: undefined, quiz: String(a.quiz), materials: (a.materials || []).map(String) },
    strengths: a.byConcept.filter((c) => c.c / c.t >= 0.8).map((c) => c.concept),
    grow: a.byConcept.filter((c) => c.c / c.t < 0.6).map((c) => c.concept),
    topicPerformance: a.byTopic.map((t) => ({ topic: t.topic, pct: Math.round((t.c / t.t) * 100), c: t.c, t: t.t })),
    quizAdaptive: a.adaptive || null,
  }
}

const getAttempt = async (userId, id) => {
  if (!mongoose.isValidObjectId(id)) return null
  const a = await PracticeAttempt.findOne({ _id: id, user: userId })
  return a ? resultOf(a) : null
}

const listAttempts = (userId) =>
  PracticeAttempt.find({ user: userId }).sort({ createdAt: -1 }).limit(50).select('topic mode moduleId subjectId score total accuracy seconds createdAt').lean()

/**
 * Latest regular (non-adaptive) practice result per module, for the Quiz page's module cards.
 * -> [{ moduleId, subjectId, score, total, accuracy, takenAt, attempts }]
 */
async function moduleStats(userId) {
  const rows = await PracticeAttempt.find({ user: userId, moduleId: { $ne: '' } })
    .sort({ createdAt: -1 })
    .limit(500)
    .select('moduleId subjectId score total accuracy adaptive createdAt')
    .lean()
  const by = new Map()
  for (const a of rows) {
    if (a.adaptive) continue // adaptive rounds are short concept drills, not the module's quiz
    const cur = by.get(a.moduleId)
    if (cur) cur.attempts++
    else by.set(a.moduleId, { moduleId: a.moduleId, subjectId: a.subjectId, score: a.score, total: a.total, accuracy: a.accuracy, takenAt: a.createdAt, attempts: 1 })
  }
  return [...by.values()]
}

/** Adaptive practice: Explanation -> Easy -> Medium -> Hard, driven by stored mastery. */
async function adaptiveNext(userId, { concept, topic, docIds, moduleId, subjectId }) {
  concept = norm(concept)
  if (!concept) throw Error('default')
  const filter = { user: userId, concept }
  if (topic) filter.topic = norm(topic)
  const m = await Mastery.findOne(filter)
  const stage = m ? m.stage || 0 : 0
  const needExplain = !m || stage === 0 || m.needExplain
  const docs = Array.isArray(docIds) && docIds.length ? await readyMaterials(userId, docIds) : []
  let explanation = null
  let sources = []
  if (needExplain) {
    let src = ''
    if (docs.length) {
      const cs = await retrieve(userId, docs.map((d) => d._id), concept, 5)
      if (cs.length) {
        src = ctxText(cs)
        sources = cs.map((c) => ({ name: c.name, page: c.page }))
      }
    }
    const prev = (await Mistake.find({ user: userId, concept }).sort({ createdAt: -1 }).limit(3).lean()).reverse().map((x) => `${x.q} (student chose: ${x.student ?? 'n/a'})`)
    explanation = await ai.generate(
      `Explain the concept "${concept}" simply for a student who is still learning it: intuition, a small worked example, and one memory trick. Keep it short and encouraging.${
        prev.length ? `\nThey recently got these wrong, so clear up the misconception behind them: ${prev.join(' | ')}` : ''
      }${src ? `\nPrefer this uploaded material where relevant:\n${src}` : ''}`,
      'You are a friendly CS tutor.'
    )
    if (m) {
      m.needExplain = false
      await m.save()
    }
  }
  const lv = Math.min(2, stage)
  const quiz = await createQuiz(userId, {
    mode: docs.length ? 'material' : 'topic',
    topic: concept,
    concept,
    docIds: docs.map((d) => String(d._id)),
    difficulty: LEVELS[lv],
    n: DEFAULT_QUESTIONS, // adaptive rounds follow the same 10-30 rule as every other new quiz
    adaptive: { concept, level: LEVELS[lv] },
    moduleId,
    subjectId,
  })
  return { stage, level: LEVELS[lv], explanation, sources, quiz: publicQuiz(quiz) }
}

module.exports = { LEVELS, TOPICS, validate, statusOf, publicQuiz, backfillMastery, masteryFromAttempts, updateMastery, createQuiz, getQuiz, listQuizzes, submitAttempt, getAttempt, listAttempts, moduleStats, adaptiveNext }

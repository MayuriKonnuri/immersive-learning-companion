const mongoose = require('mongoose')

/**
 * One submitted practice quiz: score, per-topic / per-concept results and the
 * reviewed (wrong) questions with explanations. Kept for the AI Tutor progress section.
 * Arrays (not objects keyed by topic) so topic names can contain any characters.
 */
const practiceAttemptSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    quiz: { type: mongoose.Schema.Types.ObjectId, ref: 'PracticeQuiz', required: true },
    topic: { type: String, default: '' },
    // Set when the quiz was launched from a module card (stable ids from the frontend's module data).
    moduleId: { type: String, default: '' },
    subjectId: { type: String, default: '' },
    mode: { type: String, default: 'topic' },
    difficulty: { type: String, default: '' }, // the quiz's difficulty (empty on attempts saved before this field existed)
    materials: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Material' }],
    answers: [{ type: Number, default: null }],
    seconds: { type: Number, default: 0 },
    score: { type: Number, required: true },
    total: { type: Number, required: true },
    accuracy: { type: Number, required: true },
    byTopic: [{ _id: false, topic: String, c: Number, t: Number }],
    byConcept: [{ _id: false, topic: String, concept: String, c: Number, t: Number, subs: [{ _id: false, name: String, c: Number, t: Number }] }],
    review: { type: [mongoose.Schema.Types.Mixed], default: [] },
    adaptive: { type: { concept: String, level: String }, default: undefined, _id: false },
  },
  { timestamps: true }
)

practiceAttemptSchema.index({ user: 1, createdAt: -1 })
practiceAttemptSchema.index({ quiz: 1 })
// One submitted attempt per quiz — enforced by the database, so even two simultaneous submits cannot both be saved.
// (A different key from the plain quiz index above, so it can be added to an existing database without dropping anything.)
practiceAttemptSchema.index({ user: 1, quiz: 1 }, { unique: true })
practiceAttemptSchema.index({ user: 1, moduleId: 1, createdAt: -1 })

module.exports = mongoose.model('PracticeAttempt', practiceAttemptSchema)

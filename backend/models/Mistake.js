const mongoose = require('mongoose')

/** A question a student got wrong in a practice quiz (feeds adaptive practice and the future progress section). */
const mistakeSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    attempt: { type: mongoose.Schema.Types.ObjectId, ref: 'PracticeAttempt', required: true },
    quiz: { type: mongoose.Schema.Types.ObjectId, ref: 'PracticeQuiz', required: true },
    topic: String,
    concept: String,
    subconcept: String,
    q: String,
    student: { type: String, default: null },
    correct: String,
    whyWrong: String,
    whyRight: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } }
)

mistakeSchema.index({ user: 1, concept: 1, createdAt: -1 })

module.exports = mongoose.model('Mistake', mistakeSchema)

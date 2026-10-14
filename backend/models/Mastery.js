const mongoose = require('mongoose')

/**
 * Concept Mastery of one concept for one student.
 *   score        = arithmetic mean of the % scored on this concept in each completed practice attempt
 *                  (see services/tutor/masteryMath.js). It is a stored RESULT, always recomputed from the
 *                  PracticeAttempt history, so repeating a request can never double-count an attempt.
 *   attemptCount = how many completed attempts the score averages. Left UNSET on documents written before
 *                  this field existed (they are re-derived from the attempt history on the next progress
 *                  read), and > 0 on every current one — so a real 0% is never mistaken for "no data".
 *   stage / needExplain = the adaptive-practice ladder (which difficulty to offer next); separate state.
 */
const masterySchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    topic: { type: String, required: true },
    concept: { type: String, required: true },
    score: { type: Number, default: 0 }, // mean of per-attempt percentages (meaningful only when attemptCount > 0)
    attemptCount: { type: Number, min: 0 }, // intentionally no default: unset = written before averaging existed
    c: { type: Number, default: 0 }, // total correct answers across those attempts
    t: { type: Number, default: 0 }, // total questions across those attempts
    stage: { type: Number, default: 0 }, // 0 Easy, 1 Medium, 2+ Hard
    needExplain: { type: Boolean, default: false },
    last: { type: Date, default: Date.now },
  },
  { timestamps: true }
)

masterySchema.index({ user: 1, topic: 1, concept: 1 }, { unique: true })

module.exports = mongoose.model('Mastery', masterySchema)

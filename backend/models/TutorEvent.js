const mongoose = require('mongoose')

/**
 * One AI Tutor activity event (a question asked, and later study/test events).
 * Recorded now so the AI Tutor progress section can be built from real data.
 */
const tutorEventSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['ask', 'study', 'test'], required: true },
    tool: { type: String },
    correct: { type: Number },
    total: { type: Number },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
)

tutorEventSchema.index({ user: 1, createdAt: -1 })

module.exports = mongoose.model('TutorEvent', tutorEventSchema)

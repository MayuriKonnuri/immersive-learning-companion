const mongoose = require('mongoose')

// Only the latest result per user + quiz is kept. Questions/answers stay in the frontend.
const quizAttemptSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    quizId: { type: String, required: true },
    subject: { type: String, default: '' },
    correct: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 1 },
    percentage: { type: Number, required: true, min: 0, max: 100 },
    takenAt: { type: Date, required: true },
  },
  { timestamps: true }
)

quizAttemptSchema.index({ user: 1, quizId: 1 }, { unique: true })

module.exports = mongoose.model('QuizAttempt', quizAttemptSchema)

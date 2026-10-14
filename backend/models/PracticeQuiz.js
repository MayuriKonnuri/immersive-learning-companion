const mongoose = require('mongoose')

/**
 * An AI-generated practice quiz (the original "Test & Practice" test).
 * Correct answers stay on the server until the quiz is submitted.
 * Separate from QuizAttempt, which keeps the module QUIZ_BANK results that Home reads.
 */
const questionSchema = new mongoose.Schema(
  {
    q: { type: String, required: true },
    options: [{ type: String }],
    answer: { type: Number, required: true },
    topic: { type: String, default: 'General CS' },
    concept: { type: String, default: 'General' },
    subconcept: { type: String, default: 'Core idea' },
    difficulty: { type: String, default: 'Medium' },
    explanation: { type: String, default: '' },
  },
  { _id: false }
)

const practiceQuizSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    mode: { type: String, enum: ['topic', 'material'], default: 'topic' },
    topic: { type: String, default: '' },
    // Set when the quiz was launched from a module card (stable ids from the frontend's module data).
    moduleId: { type: String, default: '' },
    subjectId: { type: String, default: '' },
    materials: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Material' }],
    difficulty: { type: String, default: 'Mixed' },
    adaptive: { type: { concept: String, level: String }, default: undefined, _id: false },
    questions: [questionSchema],
    submittedAt: { type: Date, default: null }, // a quiz can be submitted once
  },
  { timestamps: true }
)

practiceQuizSchema.index({ user: 1, createdAt: -1 })

module.exports = mongoose.model('PracticeQuiz', practiceQuizSchema)

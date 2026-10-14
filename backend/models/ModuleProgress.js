const mongoose = require('mongoose')

// Percentage is NOT stored: it is calculated from milestones / totalMilestones.
const moduleProgressSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    moduleId: { type: String, required: true },
    subjectId: { type: String, default: '' },
    milestones: { type: [String], default: [] },
    totalMilestones: { type: Number, required: true, min: 1 },
  },
  { timestamps: true, collection: 'moduleprogress' }
)

moduleProgressSchema.index({ user: 1, moduleId: 1 }, { unique: true })

module.exports = mongoose.model('ModuleProgress', moduleProgressSchema)

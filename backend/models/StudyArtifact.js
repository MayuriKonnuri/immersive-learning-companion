const mongoose = require('mongoose')

/**
 * One generated study resource (summary, notes, ...) for a student, built from
 * their own Material(s) via the Phase 1 RAG index. The uploaded file itself is
 * never copied: `materials` only references Material ids.
 * `key` = sorted material ids joined by ',' -> the same tool + topic + materials
 * reuses the saved resource instead of generating it again (as in the original).
 */
const studyArtifactSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    tool: { type: String, required: true },
    topic: { type: String, default: '' },
    key: { type: String, default: '' },
    materials: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Material' }],
    title: { type: String, required: true, maxlength: 90 },
    content: { type: String, required: true },
    sources: [{ _id: false, name: String, pages: [Number], unit: String }],
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, ret) => ({
        id: ret._id.toString(),
        tool: ret.tool,
        topic: ret.topic,
        materials: (ret.materials || []).map(String),
        title: ret.title,
        content: ret.content,
        sources: ret.sources || [],
        createdAt: ret.createdAt,
        updatedAt: ret.updatedAt,
      }),
    },
  }
)

studyArtifactSchema.index({ user: 1, tool: 1, topic: 1, key: 1 })
studyArtifactSchema.index({ user: 1, materials: 1, createdAt: -1 })

module.exports = mongoose.model('StudyArtifact', studyArtifactSchema)

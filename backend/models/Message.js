const mongoose = require('mongoose')

/** One chat message. `docIds` are the Materials the student attached to a user message. */
const messageSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', required: true },
    role: { type: String, enum: ['user', 'assistant'], required: true },
    text: { type: String, required: true, maxlength: 60000 },
    docIds: { type: [mongoose.Schema.Types.ObjectId], default: undefined },
    // Assistant messages only: which uploaded files/pages the answer was grounded in.
    sources: {
      type: [{ _id: false, name: String, pages: [Number], unit: String }],
      default: undefined,
    },
    followups: { type: [String], default: undefined },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, ret) => ({
        id: ret._id.toString(),
        role: ret.role,
        text: ret.text,
        docIds: ret.docIds ? ret.docIds.map((d) => d.toString()) : undefined,
        sources: ret.sources || [],
        followups: ret.followups || [],
        createdAt: ret.createdAt,
      }),
    },
  }
)

messageSchema.index({ conversation: 1, createdAt: 1 })
messageSchema.index({ user: 1, createdAt: -1 })

module.exports = mongoose.model('Message', messageSchema)

const mongoose = require('mongoose')

/** One AI Tutor chat thread. Messages live in the Message collection. */
const conversationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 80 },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, ret) => ({
        id: ret._id.toString(),
        title: ret.title,
        createdAt: ret.createdAt,
        updatedAt: ret.updatedAt,
      }),
    },
  }
)

// "My conversations, most recently active first" is the main query.
conversationSchema.index({ user: 1, updatedAt: -1 })

module.exports = mongoose.model('Conversation', conversationSchema)

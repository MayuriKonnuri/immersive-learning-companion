const mongoose = require('mongoose')

/**
 * One searchable passage of a processed Material (the RAG index).
 * `v` is the Gemini embedding (768 numbers); it is null when embeddings were
 * unavailable and keyword search is used instead. Never sent to the client.
 */
const materialChunkSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    material: { type: mongoose.Schema.Types.ObjectId, ref: 'Material', required: true },
    name: { type: String, required: true }, // file name, used in citations
    page: { type: Number, required: true }, // page / slide / section number
    text: { type: String, required: true },
    v: { type: [Number], default: undefined },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
)

// Retrieval always filters by owner AND material.
materialChunkSchema.index({ user: 1, material: 1 })

module.exports = mongoose.model('MaterialChunk', materialChunkSchema)

const mongoose = require('mongoose')

/**
 * Metadata for an uploaded study material. The file itself lives in GridFS
 * (collections fs.files / fs.chunks) and is referenced by `fileId`.
 *
 * `processingStatus` tracks the AI Tutor (RAG) indexing of the file:
 *   processing -> processed | failed          ('uploaded' = stored, not indexed yet,
 *   e.g. files saved before the AI Tutor backend existed; POST /:id/reprocess indexes them)
 * `processingError` is a short code (e.g. 'empty', 'extract', 'nokey', 'index'), not a message.
 */
const materialSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    originalName: { type: String, required: true, trim: true, maxlength: 255 },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true, min: 0 },
    fileId: { type: mongoose.Schema.Types.ObjectId, required: true },
    processingStatus: {
      type: String,
      enum: ['uploaded', 'processing', 'processed', 'failed'],
      default: 'uploaded',
    },
    processingError: { type: String, default: null },
    pages: { type: Number, default: 0 }, // pages / slides / sections found
    chunkCount: { type: Number, default: 0 }, // searchable passages indexed
    semantic: { type: Boolean, default: false }, // true = embeddings stored, false = keyword search only
    // Category inside My Materials. NO default on purpose: files saved before categories existed simply have no
    // value and are treated as 'study' (utils/materialCategory.js). A Company JD also keeps its company + role.
    category: { type: String, enum: ['study', 'company_jd'] },
    company: { type: String, trim: true, maxlength: 120 },
    role: { type: String, trim: true, maxlength: 120 },
  },
  {
    timestamps: true,
    toJSON: {
      // fileId and user stay server-side; they are never sent to the client.
      transform: (doc, ret) => ({
        id: ret._id.toString(),
        originalName: ret.originalName,
        mimeType: ret.mimeType,
        size: ret.size,
        processingStatus: ret.processingStatus,
        processingError: ret.processingError || null,
        pages: ret.pages || 0,
        chunkCount: ret.chunkCount || 0,
        semantic: !!ret.semantic,
        category: ret.category === 'company_jd' ? 'company_jd' : 'study',
        company: ret.category === 'company_jd' ? ret.company || '' : '',
        role: ret.category === 'company_jd' ? ret.role || '' : '',
        uploadedAt: ret.createdAt,
        updatedAt: ret.updatedAt,
      }),
    },
  }
)

// "My materials, newest first" is the main query.
materialSchema.index({ user: 1, createdAt: -1 })
materialSchema.index({ user: 1, category: 1, createdAt: -1 })

module.exports = mongoose.model('Material', materialSchema)

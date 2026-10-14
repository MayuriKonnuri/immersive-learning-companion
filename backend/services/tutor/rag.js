
 // Database-backed RAG pipeline: extract -> clean -> chunk -> embed -> store -> retrieve.
// Ported from the AI Tutor project. A "document" there is a Material here:
// bytes stay in GridFS, status lives on the Material, passages live in MaterialChunk.
const mongoose = require('mongoose')
const Material = require('../../models/Material')
const MaterialChunk = require('../../models/MaterialChunk')
const { ai } = require('./aiService')
const { extractPages } = require('./extract')
const { chunkPages, rankChunks, ctxText, sourcesOf } = require('./ragCore')
const { scopeAllowed } = require('../../utils/materialCategory')

const MAX_CHUNKS_PER_FILE = 1500
const KNOWN_ERRORS = ['empty', 'extract', 'unsupported', 'nopdf', 'nokey']

async function processMaterial(materialId, buffer) {
  try {
    const material = await Material.findOneAndUpdate(
      { _id: materialId },
      { $set: { processingStatus: 'processing', processingError: null } },
      { returnDocument: 'after' }
    )
    if (!material) return

    const pages = await extractPages(material.originalName, buffer)
    const chunks = chunkPages(pages).slice(0, MAX_CHUNKS_PER_FILE)
    if (!chunks.length) throw Error('empty')

    let vectors = null
    try {
      vectors = await ai.embedMany(chunks.map((c) => c.text))
    } catch (e) {
      console.error('[tutor] embedding failed:', e.stack || e.message)
      if (e.message === 'nokey') throw e
      vectors = null // Fall back to keyword search if embeddings are unavailable.
    }

    await MaterialChunk.deleteMany({
      material: material._id,
      user: material.user,
    })

    await MaterialChunk.insertMany(
      chunks.map((c, i) => ({
        user: material.user,
        material: material._id,
        name: material.originalName,
        page: c.page,
        text: c.text,
        v: vectors ? vectors[i].map((x) => +x.toFixed(4)) : undefined,
      })),
      { ordered: false }
    )

    const updated = await Material.updateOne(
      { _id: material._id },
      {
        $set: {
          processingStatus: 'processed',
          processingError: null,
          pages: pages.length,
          chunkCount: chunks.length,
          semantic: !!vectors,
        },
      }
    )

    if (!updated.matchedCount) {
      await MaterialChunk.deleteMany({ material: material._id })
    }
  } catch (e) {
    const code = KNOWN_ERRORS.includes(e.message) ? e.message : 'index'

    if (code === 'index') {
      console.error('[tutor] indexing failed:', e.stack || e.message)
    }

    await Material.updateOne(
      { _id: materialId },
      { $set: { processingStatus: 'failed', processingError: code } }
    ).catch((updateError) => {
      console.error('[tutor] failed to update material status:', updateError.message)
    })
  }
}

const toObjectIds = (ids) =>
  (Array.isArray(ids) ? ids : [])
    .filter((i) => mongoose.isValidObjectId(i))
    .map((i) => new mongoose.Types.ObjectId(i))

const readyMaterials = async (userId, ids) => {
  const objectIds = toObjectIds(ids)
  if (!objectIds.length) return []

  const owned = await Material.find({ _id: { $in: objectIds }, user: userId })
  if (!scopeAllowed(owned)) throw Error('scope')

  return owned.filter((m) => m.processingStatus === 'processed')
}

const queryVectors = new Map()

async function queryVector(q) {
  if (queryVectors.has(q)) return queryVectors.get(q)

  const v = await ai.embed(q)
  queryVectors.set(q, v)

  if (queryVectors.size > 200) {
    queryVectors.delete(queryVectors.keys().next().value)
  }

  return v
}

async function retrieve(userId, materialIds, query, k = 6) {
  const ids = toObjectIds(materialIds.map(String))
  if (!ids.length) return []

  const pool = await MaterialChunk.find({
    user: userId,
    material: { $in: ids },
  }).lean()

  if (!pool.length) return []

  let qv = null

  if (pool.some((c) => c.v && c.v.length)) {
    try {
      qv = await queryVector(query)
    } catch (e) {
      console.error('[tutor] query embedding failed:', e.stack || e.message)
      if (e.message === 'nokey') throw e
    }
  }

  return rankChunks(pool, query, qv, k)
}

async function leadingChunks(userId, materialIds, limit = 12) {
  const ids = toObjectIds(materialIds.map(String))
  if (!ids.length) return []

  return MaterialChunk.find({
    user: userId,
    material: { $in: ids },
  })
    .sort({ material: 1, page: 1, _id: 1 })
    .limit(limit)
    .lean()
}

module.exports = {
  processMaterial,
  readyMaterials,
  retrieve,
  leadingChunks,
  ctxText,
  sourcesOf,
  toObjectIds,
}

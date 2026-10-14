const path = require('path')
const mongoose = require('mongoose')
const Material = require('../models/Material')
const { getBucket } = require('../config/gridfs')
const MaterialChunk = require('../models/MaterialChunk')
const { httpError } = require('../middleware/errorMiddleware')
const { FILE_TYPES, UNSUPPORTED_TYPE_MESSAGE, validateUpload } = require('../utils/fileTypes')
const { processMaterial } = require('../services/tutor/rag')
const { removeMaterialData } = require('../services/tutor/studyService')
const { CATEGORIES, parseCategoryFields, categoryFilter } = require('../utils/materialCategory')

// File types, MIME types and content checks live in utils/fileTypes.js (and must match
// src/utils/fileValidation.js on the frontend).

// Upload size limit (MB). Override with MAX_UPLOAD_MB in backend/.env.
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB) > 0 ? Number(process.env.MAX_UPLOAD_MB) : 20
const MAX_UPLOAD_BYTES = Math.round(MAX_UPLOAD_MB * 1024 * 1024)

// Keep just a safe base name: no folders, no control characters, bounded length.
const cleanFilename = (value) =>
  path
    .basename(String(value || '').replace(/\\/g, '/'))
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 255)

const toObjectId = (id) => {
  if (!mongoose.isValidObjectId(id)) throw httpError(404, 'Material not found')
  return id
}

// Always scoped to the signed-in user, so another user's id simply "doesn't exist".
const findOwnedMaterial = async (id, userId) => {
  const material = await Material.findOne({ _id: toObjectId(id), user: userId })
  if (!material) throw httpError(404, 'Material not found')
  return material
}

const writeToGridFs = (buffer, filename, metadata) =>
  new Promise((resolve, reject) => {
    const stream = getBucket().openUploadStream(filename, { metadata })
    stream.once('error', reject)
    stream.once('finish', () => resolve(stream.id))
    stream.end(buffer)
  })

const removeFromGridFs = async (fileId) => {
  try {
    await getBucket().delete(fileId)
  } catch (error) {
    // Already gone is fine; anything else should surface.
    if (!/FileNotFound|File not found/i.test(`${error.code || ''} ${error.message || ''}`)) throw error
  }
}

// POST /api/materials   (multipart/form-data: file, optional originalName; optional category = 'study' | 'company_jd',
// and company + role, which a Company JD requires). Company JDs use this same pipeline: same GridFS file,
// same extraction / indexing — only the category, company and role are extra metadata.
const uploadMaterial = async (req, res) => {
  const file = req.file
  if (!file) throw httpError(400, 'No file uploaded.')

  // The browser also sends the name as a plain text field, which keeps non-English
  // filenames intact; fall back to the multipart filename.
  const originalName = cleanFilename(
    typeof req.body?.originalName === 'string' && req.body.originalName ? req.body.originalName : file.originalname
  )
  const extension = path.extname(originalName).slice(1).toLowerCase()
  if (!originalName || !FILE_TYPES[extension]) throw httpError(400, UNSUPPORTED_TYPE_MESSAGE)
  const check = validateUpload(extension, file.mimetype, file.buffer)
  if (!check.ok) throw httpError(400, check.message)

  // Check the category fields BEFORE anything is stored, so a rejected request leaves no orphan file behind.
  const fields = parseCategoryFields({ category: req.body?.category, company: req.body?.company, role: req.body?.role })
  if (!fields.ok) throw httpError(400, fields.message)

  const userId = req.user.id // from the verified JWT only
  const fileId = await writeToGridFs(file.buffer, originalName, {
    user: new mongoose.Types.ObjectId(userId),
    originalName,
    mimeType: check.mime,
  })

  let material
  try {
    material = await Material.create({
      user: userId,
      originalName,
      mimeType: check.mime,
      size: file.size,
      fileId,
      category: fields.category,
      ...(fields.category === 'company_jd' ? { company: fields.company, role: fields.role } : {}),
      processingStatus: 'processing', // AI Tutor indexing starts right after the response
    })
  } catch (error) {
    // Don't leave an orphaned file behind if the metadata could not be saved.
    await removeFromGridFs(fileId).catch(() => {})
    throw error
  }

  res.status(201).json({ material })

  // Index the file for the AI Tutor in the background. Failures are recorded on the
  // material (processingStatus 'failed' + processingError); they never affect the upload.
  setImmediate(() => processMaterial(material._id, file.buffer))
}

// GET /api/materials?category=study|company_jd
// 'study' also matches files saved before categories existed (they have no category field).
const listMaterials = async (req, res) => {
  const { category } = req.query
  if (category !== undefined && !CATEGORIES.includes(category)) throw httpError(400, 'Invalid category.')
  const materials = await Material.find({ user: req.user.id, ...categoryFilter(category) }).sort({ createdAt: -1 })
  res.json({ materials })
}

// PATCH /api/materials/:id   body: { category?, company?, role? }
// Edits only this material's own metadata (never the file, its chunks or anything else): rename the company/role
// of a JD, or move a file between Study Materials and Company JDs. Owner-scoped like every other route.
const updateMaterialDetails = async (req, res) => {
  const material = await findOwnedMaterial(req.params.id, req.user.id)
  const body = req.body || {}
  const current = material.category === 'company_jd' ? 'company_jd' : 'study'
  const fields = parseCategoryFields(
    {
      category: body.category,
      company: body.company !== undefined ? body.company : material.company,
      role: body.role !== undefined ? body.role : material.role,
    },
    current
  )
  if (!fields.ok) throw httpError(400, fields.message)
  material.category = fields.category
  material.company = fields.category === 'company_jd' ? fields.company : undefined
  material.role = fields.category === 'company_jd' ? fields.role : undefined
  await material.save()
  res.json({ material })
}

// GET /api/materials/:id
const getMaterial = async (req, res) => {
  const material = await findOwnedMaterial(req.params.id, req.user.id)
  res.json({ material })
}

// GET /api/materials/:id/download
const downloadMaterial = async (req, res, next) => {
  const material = await findOwnedMaterial(req.params.id, req.user.id)

  const asciiName = material.originalName.replace(/[^\x20-\x7e]|["\\]/g, '_')
  res.set({
    'Content-Type': material.mimeType,
    'Content-Length': String(material.size),
    'Content-Disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(material.originalName)}`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  })

  const stream = getBucket().openDownloadStream(material.fileId)
  stream.once('error', (error) => {
    if (!res.headersSent) {
      res.removeHeader('Content-Length')
      res.removeHeader('Content-Disposition')
      return next(error.code === 'ENOENT' || /FileNotFound/.test(error.message) ? httpError(404, 'File not found') : error)
    }
    res.destroy(error)
  })
  stream.pipe(res)
}

const readFromGridFs = (fileId) =>
  new Promise((resolve, reject) => {
    const parts = []
    const stream = getBucket().openDownloadStream(fileId)
    stream.on('data', (chunk) => parts.push(chunk))
    stream.once('error', reject)
    stream.once('end', () => resolve(Buffer.concat(parts)))
  })

// POST /api/materials/:id/reprocess
// (Re)indexes a file for the AI Tutor: for files that failed, or that were uploaded
// before indexing existed (processingStatus 'uploaded').
const reprocessMaterial = async (req, res) => {
  const material = await findOwnedMaterial(req.params.id, req.user.id)
  if (material.processingStatus === 'processing') throw httpError(409, 'This file is already being processed.')

  let buffer
  try {
    buffer = await readFromGridFs(material.fileId)
  } catch (error) {
    throw httpError(404, 'File not found')
  }

  material.processingStatus = 'processing'
  material.processingError = null
  await material.save()
  res.json({ material })
  setImmediate(() => processMaterial(material._id, buffer))
}

// DELETE /api/materials/:id
const deleteMaterial = async (req, res) => {
  const material = await findOwnedMaterial(req.params.id, req.user.id)
  await removeFromGridFs(material.fileId)
  await MaterialChunk.deleteMany({ material: material._id, user: req.user.id })
  await removeMaterialData(req.user.id, material._id) // study resources made from it; quiz links
  await Material.deleteOne({ _id: material._id, user: req.user.id })
  res.json({ success: true })
}

module.exports = {
  MAX_UPLOAD_MB,
  MAX_UPLOAD_BYTES,
  uploadMaterial,
  listMaterials,
  getMaterial,
  downloadMaterial,
  reprocessMaterial,
  updateMaterialDetails,
  deleteMaterial,
}

const mongoose = require('mongoose')
const { httpError } = require('../middleware/errorMiddleware')
const studyService = require('../services/tutor/studyService')
const { toHttpError } = require('../services/tutor/errors')

const validIds = (docIds) => {
  if (docIds === undefined || docIds === null) return []
  if (!Array.isArray(docIds) || docIds.length > 20 || !docIds.every((i) => mongoose.isValidObjectId(i))) {
    throw httpError(400, 'Invalid materials selection.')
  }
  return docIds
}
const requireId = (id) => {
  if (!mongoose.isValidObjectId(id)) throw httpError(404, 'Study resource not found')
}

// GET /api/study/tools?scope=jd   (scope=jd adds the Company JD tools)
const tools = (req, res) => res.json({ tools: studyService.toolList(req.query.scope === 'jd' ? 'jd' : undefined) })

// POST /api/study   body: { tool, topic?, docIds?, regen? }
const create = async (req, res) => {
  const { tool, topic, docIds, regen } = req.body || {}
  if (!studyService.TOOLS[tool]) throw httpError(400, 'Choose a study tool.')
  if (topic !== undefined && typeof topic !== 'string') throw httpError(400, 'Invalid topic.')
  const ids = validIds(docIds)
  if (!String(topic || '').trim() && !ids.length) throw httpError(400, 'Choose a material or enter a topic.')
  if (studyService.TOOLS[tool].jd && ids.length !== 1) throw httpError(400, 'Select one Company JD for this tool.')
  try {
    const artifact = await studyService.generate(req.user.id, { tool, topic, docIds: ids, regen: !!regen })
    res.json({ artifact })
  } catch (e) {
    throw toHttpError(e)
  }
}

// GET /api/study/artifacts?material=<materialId>
const list = async (req, res) => {
  const material = req.query.material
  if (material !== undefined && !mongoose.isValidObjectId(material)) throw httpError(400, 'Invalid material.')
  res.json({ artifacts: await studyService.listArtifacts(req.user.id, material) })
}

// PATCH /api/study/artifacts/:id   body: { title }
const rename = async (req, res) => {
  requireId(req.params.id)
  const artifact = await studyService.renameArtifact(req.user.id, req.params.id, req.body?.title)
  if (!artifact) throw httpError(404, 'Study resource not found')
  res.json({ artifact })
}

// DELETE /api/study/artifacts/:id
const remove = async (req, res) => {
  requireId(req.params.id)
  if (!(await studyService.deleteArtifact(req.user.id, req.params.id))) throw httpError(404, 'Study resource not found')
  res.json({ success: true })
}

module.exports = { tools, create, list, rename, remove }

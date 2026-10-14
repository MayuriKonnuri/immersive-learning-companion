const { getAiTutorProgress } = require('../services/tutor/progressService')

// GET /api/progress/ai-tutor
// The student comes ONLY from the verified JWT (req.user.id); no id from the query or body is ever used.
const aiTutorProgress = async (req, res) => {
  res.set('Cache-Control', 'no-store') // always the latest results after a quiz
  res.json(await getAiTutorProgress(req.user.id))
}

module.exports = { aiTutorProgress }

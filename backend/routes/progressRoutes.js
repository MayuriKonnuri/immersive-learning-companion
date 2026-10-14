const express = require('express')
const { getProgress, recordMilestone, saveQuizAttempt, getQuizPerformanceSummary } = require('../controllers/progressController')
const { aiTutorProgress } = require('../controllers/aiProgressController')
const { protect } = require('../middleware/authMiddleware')

const router = express.Router()

router.get('/', protect, getProgress)
router.get('/ai-tutor', protect, aiTutorProgress)
router.get('/quiz-performance', protect, getQuizPerformanceSummary)
router.post('/modules/:moduleId/milestones', protect, recordMilestone)
router.put('/quizzes/:quizId', protect, saveQuizAttempt)

module.exports = router

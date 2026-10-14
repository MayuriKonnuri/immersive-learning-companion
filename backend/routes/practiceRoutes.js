const express = require('express')
const c = require('../controllers/practiceController')
const { protect } = require('../middleware/authMiddleware')

const router = express.Router()

// Every route requires a valid JWT; ownership is enforced inside the services.
router.get('/meta', protect, c.meta)
router.post('/quizzes', protect, c.createQuiz)
router.get('/quizzes', protect, c.listQuizzes)
router.get('/quizzes/:id', protect, c.getQuiz)
router.post('/quizzes/:id/attempt', protect, c.submitAttempt)
router.get('/modules', protect, c.moduleStats)
router.get('/attempts', protect, c.listAttempts)
router.get('/attempts/:id', protect, c.getAttempt)
router.post('/adaptive', protect, c.adaptive)

module.exports = router

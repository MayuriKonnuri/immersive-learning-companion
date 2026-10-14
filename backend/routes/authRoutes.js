const express = require('express')
const { signup, login, getMe, updateMe, changePassword } = require('../controllers/authController')
const { protect } = require('../middleware/authMiddleware')

const router = express.Router()

// Public
router.post('/signup', signup)
router.post('/login', login)

// Protected (identity comes from the verified JWT)
router.get('/me', protect, getMe)
router.patch('/me', protect, updateMe)
router.post('/change-password', protect, changePassword)

module.exports = router

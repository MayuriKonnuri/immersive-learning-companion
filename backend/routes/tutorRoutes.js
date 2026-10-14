const express = require('express')
const {
  listConversations,
  getConversation,
  renameConversation,
  deleteConversation,
  chat,
} = require('../controllers/tutorController')
const { protect } = require('../middleware/authMiddleware')

const router = express.Router()

// Every route requires a valid JWT; ownership is enforced inside the services.
router.post('/chat', protect, chat)
router.get('/conversations', protect, listConversations)
router.get('/conversations/:id', protect, getConversation)
router.patch('/conversations/:id', protect, renameConversation)
router.delete('/conversations/:id', protect, deleteConversation)

module.exports = router

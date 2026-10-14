const express = require('express')
const { createTicket, getMyTickets } = require('../controllers/supportController')
const { protect } = require('../middleware/authMiddleware')

const router = express.Router()

router.post('/tickets', protect, createTicket)
router.get('/tickets', protect, getMyTickets)

module.exports = router

const express = require('express')
const { tools, create, list, rename, remove } = require('../controllers/studyController')
const { protect } = require('../middleware/authMiddleware')

const router = express.Router()

// Every route requires a valid JWT; ownership is enforced inside the services.
router.get('/tools', protect, tools)
router.post('/', protect, create)
router.get('/artifacts', protect, list)
router.patch('/artifacts/:id', protect, rename)
router.delete('/artifacts/:id', protect, remove)

module.exports = router

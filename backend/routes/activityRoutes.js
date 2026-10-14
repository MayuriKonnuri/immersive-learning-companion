const express = require('express')
const { recordActivity, getActivity } = require('../controllers/activityController')
const { protect } = require('../middleware/authMiddleware')

const router = express.Router()

router.get('/', protect, getActivity)
router.post('/', protect, recordActivity)

module.exports = router

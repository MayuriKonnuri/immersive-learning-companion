const express = require('express')

const router = express.Router()

// GET /api/health — quick check that the backend is up.
router.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'Backend is running',
  })
})

module.exports = router

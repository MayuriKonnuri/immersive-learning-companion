const express = require('express')
const multer = require('multer')
const {
  MAX_UPLOAD_MB,
  MAX_UPLOAD_BYTES,
  uploadMaterial,
  listMaterials,
  getMaterial,
  downloadMaterial,
  reprocessMaterial,
  updateMaterialDetails,
  deleteMaterial,
} = require('../controllers/materialController')
const { protect } = require('../middleware/authMiddleware')
const { httpError } = require('../middleware/errorMiddleware')

const router = express.Router()

// Files are held in memory (size-limited) and then streamed into GridFS.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 8 },
})

// Turns multer's errors into the project's JSON errors.
const receiveFile = (req, res, next) => {
  upload.single('file')(req, res, (error) => {
    if (!error) return next()
    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        return next(httpError(413, `File is too large. Maximum size is ${MAX_UPLOAD_MB} MB.`))
      }
      return next(httpError(400, 'Invalid upload.'))
    }
    next(error)
  })
}

// Every route requires a valid JWT; ownership is enforced in the controller.
router.post('/', protect, receiveFile, uploadMaterial)
router.get('/', protect, listMaterials)
router.get('/:id', protect, getMaterial)
router.get('/:id/download', protect, downloadMaterial)
router.post('/:id/reprocess', protect, reprocessMaterial)
router.patch('/:id', protect, updateMaterialDetails)
router.delete('/:id', protect, deleteMaterial)

module.exports = router

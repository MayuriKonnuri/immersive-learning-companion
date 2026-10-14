require('dotenv').config()

const express = require('express')
const cors = require('cors')
const connectDB = require('./config/db')
const healthRoutes = require('./routes/healthRoutes')
const authRoutes = require('./routes/authRoutes')
const supportRoutes = require('./routes/supportRoutes')
const progressRoutes = require('./routes/progressRoutes')
const materialRoutes = require('./routes/materialRoutes')
const activityRoutes = require('./routes/activityRoutes')
const tutorRoutes = require('./routes/tutorRoutes')
const studyRoutes = require('./routes/studyRoutes')
const practiceRoutes = require('./routes/practiceRoutes')
const Material = require('./models/Material')
const { notFound, errorHandler } = require('./middleware/errorMiddleware')

const app = express()

// Allow the Vite frontend (http://localhost:3000 by default) to call this API.
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:3000' }))
app.use(express.json())

app.use('/api/health', healthRoutes)
app.use('/api/auth', authRoutes)
app.use('/api/support', supportRoutes)
app.use('/api/progress', progressRoutes)
app.use('/api/materials', materialRoutes)
app.use('/api/activity', activityRoutes)
app.use('/api/tutor', tutorRoutes)
app.use('/api/study', studyRoutes)
app.use('/api/practice', practiceRoutes)

// Must stay AFTER all routes: unknown routes -> JSON 404, errors -> JSON.
app.use(notFound)
app.use(errorHandler)

const PORT = process.env.PORT || 5000

// Start listening only after the database connection succeeds.
const startServer = async () => {
  try {
    // Tokens cannot be signed or verified without this, so stop early with a clear message.
    if (!process.env.JWT_SECRET) {
      throw new Error('JWT_SECRET is not set. Add it to backend/.env')
    }
    await connectDB()
    // A file still marked 'processing' at startup was interrupted by a restart; mark it
    // failed so it can be re-indexed (POST /api/materials/:id/reprocess) instead of hanging.
    await Material.updateMany(
      { processingStatus: 'processing' },
      { $set: { processingStatus: 'failed', processingError: 'index' } }
    )
    app.listen(PORT, () => {
      console.log(`Backend running on http://localhost:${PORT}`)
    })
  } catch (error) {
    console.error(`Failed to start backend: ${error.message}`)
    process.exit(1)
  }
}

startServer()

const mongoose = require('mongoose')

/**
 * connectDB
 * ----------
 * Connects Mongoose to MongoDB using the MONGO_URI environment variable.
 * Throws a clear error if the variable is missing or the connection fails,
 * so server.js can stop instead of running without a database.
 */
const connectDB = async () => {
  const uri = process.env.MONGO_URI

  if (!uri) {
    throw new Error('MONGO_URI is not set. Add it to backend/.env')
  }

  const connection = await mongoose.connect(uri, {
    // Fail fast with a readable error instead of hanging for 30 seconds.
    serverSelectionTimeoutMS: 10000,
  })

  console.log(`MongoDB connected: ${connection.connection.host}`)
}

module.exports = connectDB

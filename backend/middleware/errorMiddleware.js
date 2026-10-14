/**
 * Error middleware
 * ----------------
 * Makes sure the API always answers with JSON ({ "message": "..." })
 * instead of Express's default HTML error pages.
 */

// Small helper so controllers can write: throw httpError(400, 'Name is required')
const httpError = (status, message) => {
  const error = new Error(message)
  error.status = status
  error.expose = true // message was written on purpose and is safe to show
  return error
}

// Runs when no route matched the request.
// Example: GET /api/something-that-does-not-exist -> 404 { "message": "Route not found" }
const notFound = (req, res, next) => {
  res.status(404).json({ message: 'Route not found' })
}

// Runs when any route or middleware throws / calls next(error).
// Express recognises it as an error handler because it has 4 arguments.
const errorHandler = (err, req, res, next) => {
  // If the response has already started, let Express close the connection.
  if (res.headersSent) {
    return next(err)
  }

  // Invalid JSON in the request body is the client's mistake, not a server crash.
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Invalid JSON in request body' })
  }

  // Mongoose / MongoDB errors that are really the client's fault.
  // Only generic messages are sent so no database internals leak.
  if (err.code === 11000) {
    return res.status(409).json({ message: 'That record already exists' })
  }
  if (err.name === 'ValidationError') {
    return res.status(400).json({ message: 'Invalid data' })
  }
  if (err.name === 'CastError') {
    return res.status(400).json({ message: 'Invalid value' })
  }

  const status = err.status || err.statusCode || 500

  // Unexpected server errors are logged for the developer but never detailed to
  // the client. Errors raised on purpose with httpError (e.g. 400 "Full name
  // is required.") keep their own safe message.
  if (status >= 500 && !err.expose) {
    console.error(err)
    return res.status(status).json({ message: 'Internal server error' })
  }

  res.status(status).json({ message: err.message || 'Request failed' })
}

module.exports = { httpError, notFound, errorHandler }

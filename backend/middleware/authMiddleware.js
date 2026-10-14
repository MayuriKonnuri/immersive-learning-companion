const jwt = require('jsonwebtoken')
const mongoose = require('mongoose')
const User = require('../models/User')
const { httpError } = require('./errorMiddleware')

/**
 * protect
 * -------
 * Requires "Authorization: Bearer <token>". On success it sets
 * req.user = { id } from the VERIFIED token, after confirming that account
 * still exists (so a deleted student's old token cannot create orphan records).
 * Controllers must use req.user.id and never a userId from the body, query
 * string or URL.
 */
const protect = async (req, res, next) => {
  const [scheme, token] = (req.headers.authorization || '').split(' ')

  if (!scheme || scheme.toLowerCase() !== 'bearer' || !token) {
    throw httpError(401, 'Authentication required')
  }

  let payload
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] })
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw httpError(401, 'Session expired. Please sign in again.')
    }
    throw httpError(401, 'Invalid authentication token')
  }

  if (!payload.sub || !mongoose.isValidObjectId(payload.sub)) {
    throw httpError(401, 'Invalid authentication token')
  }

  if (!(await User.exists({ _id: payload.sub }))) {
    throw httpError(401, 'Authentication required')
  }

  req.user = { id: payload.sub }
  next()
}

module.exports = { protect }

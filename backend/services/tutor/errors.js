// Maps the tutor services' short error codes to a clean HTTP error (JSON routes).
const { MSG } = require('./aiService')
const { httpError } = require('../../middleware/errorMiddleware')

const STATUS = { nokey: 503, key: 503, model: 503, quota: 429, timeout: 504, net: 502, bad: 502, nodoc: 400, scope: 400, count: 400, empty: 400, unsupported: 400, extract: 400, big: 400 }
// Setup problems are for the developer's console, not for students.
const UNAVAILABLE = 'The AI Tutor is not available right now. Please try again later.'

function toHttpError(e) {
  if (e && e.expose) return e // already an httpError
  const code = e && e.message
  if (['nokey', 'key', 'model'].includes(code)) return httpError(503, UNAVAILABLE)
  if (STATUS[code]) return httpError(STATUS[code], MSG[code])
  console.error('[tutor] request failed:', code)
  return httpError(500, MSG.default)
}

module.exports = { toHttpError }

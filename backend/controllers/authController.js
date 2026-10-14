const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const User = require('../models/User')
const { httpError } = require('../middleware/errorMiddleware')

const SALT_ROUNDS = 10
// Compared against when the email is unknown, so "no such user" and "wrong
// password" take about the same time.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', SALT_ROUNDS)

// ---- Validation (mirrors src/utils/validators.js on the frontend) ----------

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

const isValidEmail = (value) =>
  typeof value === 'string' && value.trim().length <= 254 && EMAIL_PATTERN.test(value.trim())

// At least 6 chars, one uppercase letter, one number, one special character.
// Max 72 because bcrypt ignores anything beyond 72 bytes.
const PASSWORD_ERROR =
  'Password must be at least 6 characters and include an uppercase letter, number, and special character.'
const isStrongPassword = (value) =>
  typeof value === 'string' &&
  value.length >= 6 &&
  /[A-Z]/.test(value) &&
  /[0-9]/.test(value) &&
  /[^A-Za-z0-9]/.test(value)

// Optional profile text fields: must be a string if present.
const cleanOptionalText = (value, label, maxLength) => {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') throw httpError(400, `${label} must be text.`)
  const trimmed = value.trim()
  if (trimmed.length > maxLength) throw httpError(400, `${label} is too long.`)
  return trimmed
}

const cleanName = (value) => {
  if (typeof value !== 'string' || !value.trim()) throw httpError(400, 'Full name is required.')
  if (value.trim().length > 100) throw httpError(400, 'Full name is too long.')
  return value.trim()
}

const checkNewPassword = (password) => {
  if (typeof password === 'string' && password.length > 72) {
    throw httpError(400, 'Password must be at most 72 characters.')
  }
  if (!isStrongPassword(password)) throw httpError(400, PASSWORD_ERROR)
}

// ---- JWT ---------------------------------------------------------------------

const signToken = (user) =>
  jwt.sign({}, process.env.JWT_SECRET, {
    subject: user._id.toString(),
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    algorithm: 'HS256',
  })

const sendAuthResponse = (res, status, user) => {
  res.status(status).json({ token: signToken(user), user })
}

// ---- POST /api/auth/signup ---------------------------------------------------

const signup = async (req, res) => {
  const { name, email, password, college, course, year } = req.body || {}

  const cleanedName = cleanName(name)
  if (!isValidEmail(email)) throw httpError(400, 'Please enter a valid email address.')
  checkNewPassword(password)

  const normalizedEmail = email.trim().toLowerCase()

  if (await User.exists({ email: normalizedEmail })) {
    throw httpError(409, 'An account with this email already exists.')
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS)

  let user
  try {
    user = await User.create({
      name: cleanedName,
      email: normalizedEmail,
      passwordHash,
      college: cleanOptionalText(college, 'College', 150),
      course: cleanOptionalText(course, 'Course', 150),
      year: cleanOptionalText(year, 'Year', 50),
    })
  } catch (error) {
    // Two signups with the same email at the same moment.
    if (error.code === 11000) throw httpError(409, 'An account with this email already exists.')
    throw error
  }

  sendAuthResponse(res, 201, user)
}

// ---- POST /api/auth/login ----------------------------------------------------

const login = async (req, res) => {
  const { email, password } = req.body || {}

  // Must be strings so an object like { "$ne": "" } can never reach the query.
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
    throw httpError(401, 'Invalid email or password.')
  }

  const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+passwordHash')

  const matches = await bcrypt.compare(password, user?.passwordHash || DUMMY_HASH)
  if (!user || !user.passwordHash || !matches) {
    throw httpError(401, 'Invalid email or password.')
  }

  sendAuthResponse(res, 200, user)
}

// ---- GET /api/auth/me --------------------------------------------------------

const getMe = async (req, res) => {
  const user = await User.findById(req.user.id)
  if (!user) throw httpError(401, 'Authentication required')
  res.json({ user })
}

// ---- PATCH /api/auth/me ------------------------------------------------------
// Only these four fields are ever read from the body. Everything else
// (email, id, passwordHash, timestamps) is ignored.

const updateMe = async (req, res) => {
  const body = req.body || {}

  const user = await User.findById(req.user.id)
  if (!user) throw httpError(401, 'Authentication required')

  if (body.name !== undefined) user.name = cleanName(body.name)
  if (body.college !== undefined) user.college = cleanOptionalText(body.college, 'College', 150)
  if (body.course !== undefined) user.course = cleanOptionalText(body.course, 'Course', 150)
  if (body.year !== undefined) user.year = cleanOptionalText(body.year, 'Year', 50)

  await user.save()
  res.json({ user })
}

// ---- POST /api/auth/change-password ------------------------------------------

const changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body || {}

  const user = await User.findById(req.user.id).select('+passwordHash')
  if (!user) throw httpError(401, 'Authentication required')

  if (typeof currentPassword !== 'string' || !currentPassword) {
    throw httpError(400, 'Please enter your current password.')
  }

  // 400 (not 401) on purpose: the session itself is still valid.
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw httpError(400, 'Current password is incorrect.')
  }

  checkNewPassword(newPassword)
  if (newPassword === currentPassword) {
    throw httpError(400, 'New password must be different from your current password.')
  }

  user.passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS)
  await user.save()

  res.json({ success: true, message: 'Password changed successfully.' })
}

module.exports = { signup, login, getMe, updateMe, changePassword }

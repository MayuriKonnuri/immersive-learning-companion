const User = require('../models/User')
const { httpError } = require('../middleware/errorMiddleware')

/**
 * Active Days and Daily Streak, stored per student on their own User record
 * (User.activeDates = the set of calendar days they used the app).
 *
 *  - Active Days   = number of DIFFERENT calendar days with activity.
 *  - Daily Streak  = consecutive calendar days with activity, ending today
 *                    (or yesterday, if the student hasn't opened the app yet today).
 *
 * A "calendar day" is always the India date (Asia/Kolkata, IST), worked out by
 * the SERVER from its own clock. The browser's date and the server's own time
 * zone are never used, so a day changes at midnight IST for everyone and a
 * client cannot invent or back-date an active day.
 */

const TIME_ZONE = 'Asia/Kolkata'
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const MS_PER_DAY = 24 * 60 * 60 * 1000

// 'en-CA' formats dates as YYYY-MM-DD.
const istDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

// The current India calendar date as 'YYYY-MM-DD'.
const getTodayIST = (now = new Date()) => istDateFormatter.format(now)

// 'YYYY-MM-DD' -> whole number of days since 1970-01-01, or null if not a real date.
const toDayNumber = (value) => {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return null
  const [year, month, day] = value.split('-').map(Number)
  const time = Date.UTC(year, month - 1, day)
  const check = new Date(time)
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null
  return Math.round(time / MS_PER_DAY)
}

// Pure calculation, exported for testing.
const calculateActivity = (dates, todayNumber) => {
  const days = new Set()
  for (const value of dates || []) {
    const n = toDayNumber(value)
    // Dates after today (bad data) are ignored.
    if (n !== null && n <= todayNumber) days.add(n)
  }

  let cursor = days.has(todayNumber) ? todayNumber : days.has(todayNumber - 1) ? todayNumber - 1 : null
  let currentStreak = 0
  while (cursor !== null && days.has(cursor)) {
    currentStreak += 1
    cursor -= 1
  }

  return { activeDays: days.size, currentStreak, activeToday: days.has(todayNumber) }
}

const loadActivity = async (userId, todayNumber) => {
  const user = await User.findById(userId).select('+activeDates')
  if (!user) throw httpError(401, 'Authentication required')
  return calculateActivity(user.activeDates, todayNumber)
}

// POST /api/activity
// Marks today (India date) as an active day for the signed-in student.
// Repeating it on the same day changes nothing. No date is read from the request.
const recordActivity = async (req, res) => {
  const today = getTodayIST()

  // $addToSet: a day is stored once, however many times the student logs in or refreshes.
  await User.updateOne({ _id: req.user.id }, { $addToSet: { activeDates: today } })
  res.json(await loadActivity(req.user.id, toDayNumber(today)))
}

// GET /api/activity   (read-only)
const getActivity = async (req, res) => {
  res.json(await loadActivity(req.user.id, toDayNumber(getTodayIST())))
}

module.exports = { recordActivity, getActivity, calculateActivity, toDayNumber, getTodayIST }

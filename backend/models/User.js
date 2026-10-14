const mongoose = require('mongoose')

/** One User collection; students sign in with email + password (JWT). */
const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    // select:false -> never loaded unless a query asks for it with .select('+passwordHash')
    passwordHash: { type: String, select: false },
    college: { type: String, trim: true, default: '', maxlength: 150 },
    course: { type: String, trim: true, default: '', maxlength: 150 },
    year: { type: String, trim: true, default: '', maxlength: 50 },
    // Calendar days (India time, Asia/Kolkata, as 'YYYY-MM-DD') on which this student used the app.
    // Powers Active Days and Daily Streak. select:false -> only loaded by the activity API.
    activeDates: { type: [String], default: [], select: false },
  },
  {
    timestamps: true,
    toJSON: {
      // Whitelist: only these fields can ever reach the frontend, and the
      // public identifier is `id` (not `_id`).
      transform: (doc, ret) => ({
        id: ret._id.toString(),
        name: ret.name,
        email: ret.email,
        college: ret.college,
        course: ret.course,
        year: ret.year,
        createdAt: ret.createdAt,
        updatedAt: ret.updatedAt,
      }),
    },
  }
)

module.exports = mongoose.model('User', userSchema)

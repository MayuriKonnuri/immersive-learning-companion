const mongoose = require('mongoose')

const supportTicketSchema = new mongoose.Schema(
  {
    ticketId: { type: String, required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    category: {
      type: String,
      required: true,
      enum: ['AR/3D Visualization', 'AI Tutor', 'Quiz', 'Progress Tracking', 'Account', 'Other'],
    },
    module: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    // Staff change status/adminResponse directly in MongoDB for now.
    status: { type: String, enum: ['Open', 'In Progress', 'Resolved', 'Closed'], default: 'Open' },
    adminResponse: { type: String, default: '' },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, ret) => ({
        ticketId: ret.ticketId,
        userId: ret.user.toString(),
        category: ret.category,
        module: ret.module,
        description: ret.description,
        status: ret.status,
        adminResponse: ret.adminResponse,
        createdAt: ret.createdAt,
        updatedAt: ret.updatedAt,
      }),
    },
  }
)

module.exports = mongoose.model('SupportTicket', supportTicketSchema)

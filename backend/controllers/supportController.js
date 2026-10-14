const crypto = require('crypto')
const SupportTicket = require('../models/SupportTicket')
const { httpError } = require('../middleware/errorMiddleware')

const CATEGORIES = SupportTicket.schema.path('category').enumValues

// No 0/O/1/I so ticket IDs are easy to read out loud. Example: ILC-7K3F9Q
const ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const makeTicketId = () => {
  let id = ''
  for (let i = 0; i < 6; i += 1) id += ID_CHARS[crypto.randomInt(ID_CHARS.length)]
  return `ILC-${id}`
}

// POST /api/support/tickets
const createTicket = async (req, res) => {
  const { category, module: moduleName, description } = req.body || {}

  if (typeof category !== 'string' || !CATEGORIES.includes(category)) {
    throw httpError(400, 'Please select a valid category.')
  }
  if (typeof moduleName !== 'string' || !moduleName.trim() || moduleName.trim().length > 150) {
    throw httpError(400, 'Please select a module.')
  }
  if (typeof description !== 'string' || !description.trim()) {
    throw httpError(400, 'Please describe the problem.')
  }
  if (description.trim().length > 2000) {
    throw httpError(400, 'Description is too long (2000 characters maximum).')
  }

  // The user always comes from the verified JWT, never from the request body.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const ticket = await SupportTicket.create({
        ticketId: makeTicketId(),
        user: req.user.id,
        category,
        module: moduleName.trim(),
        description: description.trim(),
      })
      return res.status(201).json(ticket)
    } catch (error) {
      if (error.code !== 11000) throw error // only retry on a ticketId collision
    }
  }
  throw new Error('Could not generate a unique ticket ID')
}

// GET /api/support/tickets  -> only the signed-in user's tickets, newest first
const getMyTickets = async (req, res) => {
  const tickets = await SupportTicket.find({ user: req.user.id }).sort({ createdAt: -1 })
  res.json(tickets)
}

module.exports = { createTicket, getMyTickets }

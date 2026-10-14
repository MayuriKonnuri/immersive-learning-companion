const mongoose = require('mongoose')
const { httpError } = require('../middleware/errorMiddleware')
const { MSG } = require('../services/tutor/aiService')
const chatService = require('../services/tutor/chatService')

// Short error codes from the tutor services -> student-friendly message.
const messageFor = (e) => MSG[e.message] || MSG.default

const requireConversationId = (id) => {
  if (!mongoose.isValidObjectId(id)) throw httpError(404, 'Conversation not found')
}

// GET /api/tutor/conversations?q=
const listConversations = async (req, res) => {
  const conversations = await chatService.listConversations(req.user.id, req.query.q)
  res.json({ conversations })
}

// GET /api/tutor/conversations/:id
const getConversation = async (req, res) => {
  requireConversationId(req.params.id)
  const messages = await chatService.getMessages(req.user.id, req.params.id)
  if (!messages) throw httpError(404, 'Conversation not found')
  res.json({ messages })
}

// PATCH /api/tutor/conversations/:id   body: { title }
const renameConversation = async (req, res) => {
  requireConversationId(req.params.id)
  const conversation = await chatService.renameConversation(req.user.id, req.params.id, req.body?.title)
  if (!conversation) throw httpError(404, 'Conversation not found')
  res.json({ conversation })
}

// DELETE /api/tutor/conversations/:id
const deleteConversation = async (req, res) => {
  requireConversationId(req.params.id)
  if (!(await chatService.deleteConversation(req.user.id, req.params.id))) {
    throw httpError(404, 'Conversation not found')
  }
  res.json({ success: true })
}

// POST /api/tutor/chat   body: { convId?, text, docIds?, regen? }
// Answers as a Server-Sent Events stream: each event is "data: <json>\n\n".
// (The browser reads it with fetch + a stream reader, because EventSource cannot send the JWT header.)
const chat = async (req, res) => {
  const { convId, text, docIds, regen } = req.body || {}

  // Cheap validation first, so these come back as ordinary JSON errors.
  if (convId !== undefined && convId !== null && !mongoose.isValidObjectId(convId)) {
    throw httpError(400, 'Invalid conversation.')
  }
  if (regen) {
    if (!convId) throw httpError(400, 'Nothing to regenerate.')
  } else if (typeof text !== 'string' || !text.trim()) {
    throw httpError(400, 'Please type a question.')
  }
  if (docIds !== undefined && (!Array.isArray(docIds) || docIds.length > 20)) {
    throw httpError(400, 'Invalid materials selection.')
  }

  res.status(200).set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  res.flushHeaders()

  // If the browser goes away, stop writing — the answer is still saved to the conversation.
  const emit = (event) => {
    if (!res.writableEnded && !res.destroyed) res.write(`data: ${JSON.stringify(event)}\n\n`)
  }

  try {
    await chatService.chat(req.user.id, { convId, text, docIds, regen: !!regen }, emit)
  } catch (e) {
    if (!MSG[e.message]) console.error('[tutor] chat failed:', e.message)
    emit({ error: messageFor(e) })
  }
  res.end()
}

module.exports = { listConversations, getConversation, renameConversation, deleteConversation, chat }

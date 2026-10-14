// AI Chat: persistent conversations, streaming, RAG-grounded answers.
// Ported from the AI Tutor project (JSON-file store -> MongoDB, anonymous owner -> signed-in user).
// Every query below is scoped by `user`, so one student can never read another's chats.
const mongoose = require('mongoose')
const Conversation = require('../../models/Conversation')
const Message = require('../../models/Message')
const TutorEvent = require('../../models/TutorEvent')
const { ai } = require('./aiService')
const { retrieve, sourcesOf, readyMaterials, toObjectIds } = require('./rag')
const { SYSTEM, trimHist, groundedSystem, toGeminiHistory } = require('./chatCore')

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const findOwnedConversation = (userId, id) =>
  mongoose.isValidObjectId(id) ? Conversation.findOne({ _id: id, user: userId }) : null

/** Conversations, most recently active first. `q` searches titles and message text. */
async function listConversations(userId, q = '') {
  const filter = { user: userId }
  const term = String(q || '').trim().slice(0, 100)
  if (term) {
    const re = new RegExp(escapeRegex(term), 'i')
    const matchedIds = await Message.find({ user: userId, text: re }).limit(500).distinct('conversation')
    filter.$or = [{ title: re }, { _id: { $in: matchedIds } }]
  }
  return Conversation.find(filter).sort({ updatedAt: -1 }).limit(200)
}

/** Messages of one conversation (oldest first), or null if it isn't the student's. */
async function getMessages(userId, conversationId) {
  const conv = await findOwnedConversation(userId, conversationId)
  if (!conv) return null
  return Message.find({ conversation: conv._id, user: userId }).sort({ createdAt: 1 })
}

async function renameConversation(userId, conversationId, title) {
  const conv = await findOwnedConversation(userId, conversationId)
  if (!conv) return null
  const next = String(title || '').trim().slice(0, 80)
  if (next) conv.title = next
  await conv.save()
  return conv
}

async function deleteConversation(userId, conversationId) {
  const conv = await findOwnedConversation(userId, conversationId)
  if (!conv) return false
  await Message.deleteMany({ conversation: conv._id, user: userId })
  await Conversation.deleteOne({ _id: conv._id, user: userId })
  return true
}

// Last 16 messages of a conversation, oldest first.
const recentMessages = async (userId, conversationId) =>
  (await Message.find({ conversation: conversationId, user: userId }).sort({ createdAt: -1 }).limit(16).lean()).reverse()

/**
 * One chat turn. Streams through `emit` events shaped like the AI Tutor project's:
 *   { conv } | { d: "token" } | { done: 1, conv, msg } | { followups, msgId } | { title, convId }
 * Throws short error codes (see aiService MSG) before/while streaming; the controller reports them.
 */
async function chat(userId, { convId, text, docIds, regen }, emit) {
  let conv = convId ? await findOwnedConversation(userId, convId) : null
  let isNew = false
  let question
  let attached = Array.isArray(docIds) ? docIds : []

  if (!conv) {
    // Unknown / foreign conversation id behaves like "start a new chat" (same as the original).
    if (regen || !String(text || '').trim()) throw Error('default')
    conv = await Conversation.create({ user: userId, title: String(text).trim().slice(0, 48) })
    isNew = true
  }

  if (regen) {
    const last = await Message.findOne({ conversation: conv._id, user: userId }).sort({ createdAt: -1 })
    if (last && last.role === 'assistant') await Message.deleteOne({ _id: last._id })
    const lastUser = await Message.findOne({ conversation: conv._id, user: userId }).sort({ createdAt: -1 })
    if (!lastUser || lastUser.role !== 'user') throw Error('default')
    question = lastUser.text
    attached = lastUser.docIds && lastUser.docIds.length ? lastUser.docIds.map(String) : attached
  } else {
    question = String(text || '').trim().slice(0, 8000)
    if (!question) throw Error('default')
    const ids = toObjectIds(attached)
    await Message.create({
      user: userId,
      conversation: conv._id,
      role: 'user',
      text: question,
      docIds: ids.length ? ids : undefined,
    })
  }

  await Conversation.updateOne({ _id: conv._id }, { $set: { updatedAt: new Date() } })
  emit({ conv: conv.toJSON() })

  let system = SYSTEM
  let sources = []
  const selected = attached.length ? await readyMaterials(userId, attached) : []
  if (attached.length && !selected.length) throw Error('nodoc')
  if (selected.length) {
    const chunks = await retrieve(userId, selected.map((m) => m._id), question, 8)
    sources = sourcesOf(chunks)
    system = groundedSystem(chunks)
    // readyMaterials guarantees a JD is the ONLY selected document, so this can never describe a mixed context.
    if (selected.length === 1 && selected[0].category === 'company_jd') {
      system += `\n\nThe attached document is a company job description for the role "${selected[0].role}" at ${selected[0].company}. Answer as a placement-preparation mentor: ground what you say about the role, required skills, eligibility and responsibilities in the excerpts, and if the job description does not say something, say so instead of guessing.`
    }
  }

  const history = trimHist(await recentMessages(userId, conv._id))
  const reply = await ai.stream(toGeminiHistory(history), system, (d) => emit({ d }))

  const assistant = await Message.create({
    user: userId,
    conversation: conv._id,
    role: 'assistant',
    text: reply,
    sources,
  })
  await Conversation.updateOne({ _id: conv._id }, { $set: { updatedAt: new Date() } })
  await TutorEvent.create({ user: userId, type: 'ask' })
  emit({ done: 1, conv: conv.toJSON(), msg: assistant.toJSON() })

  // Non-blocking extras (failures are ignored): follow-up questions, then an AI title for new chats.
  try {
    const f = await ai.json(
      `Student asked: ${question.slice(0, 500)}\nTutor answered: ${reply.slice(0, 1500)}\nGive 3 short natural follow-up questions the student might ask next. JSON only: ["...","...","..."]`,
      null
    )
    if (Array.isArray(f)) {
      const followups = f.filter((x) => typeof x === 'string').slice(0, 3)
      await Message.updateOne({ _id: assistant._id }, { $set: { followups } })
      emit({ followups, msgId: assistant._id.toString() })
    }
  } catch {
    /* follow-ups are optional */
  }
  if (isNew) {
    try {
      const title = (
        await ai.generate(`Give a 3-5 word title, no quotes, for a chat that starts with: ${question.slice(0, 300)}`, null, false, true)
      )
        .trim()
        .replace(/^["']|["']$/g, '')
        .slice(0, 50)
      if (title) {
        await Conversation.updateOne({ _id: conv._id }, { $set: { title } })
        emit({ title, convId: conv._id.toString() })
      }
    } catch {
      /* the first-words title stays */
    }
  }
}

module.exports = { listConversations, getMessages, renameConversation, deleteConversation, chat }

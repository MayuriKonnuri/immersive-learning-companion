/**
 * tutorService
 * -------------
 * All AI Tutor I/O goes through this file (same pattern as materialsService).
 * Every call uses apiClient, so the signed-in student's JWT is sent and an
 * expired session is handled in one place.
 *
 * Backend: /api/tutor/*  (conversations are stored in MongoDB; answers stream
 * back as Server-Sent Events over a normal authenticated POST).
 */

import { api } from './apiClient'

const SAFE_ERROR = 'Something went wrong. Please try again.'
const UNAVAILABLE_ERROR = 'The AI Tutor is not available right now. Please try again later.'

// Backend messages are written for students, except the "AI not configured" ones
// that mention server setup (.env, API keys, npm). Those never reach the student.
const looksTechnical = (message) => /GEMINI|\.env|API key|npm |backend\/|model name|package/i.test(message)

/** Turns any thrown value into a message that is safe to show a student. */
export function friendlyTutorError(err) {
  const message = err instanceof Error ? err.message : ''
  if (!message) return SAFE_ERROR
  if (looksTechnical(message)) return UNAVAILABLE_ERROR
  return message
}

/** -> [{ id, title, createdAt, updatedAt }], most recently active first. `q` searches titles and messages. */
export async function listConversations(q = '') {
  const query = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''
  const data = await api.get(`/api/tutor/conversations${query}`)
  return data.conversations || []
}

/** -> [{ id, role, text, sources, followups, docIds?, createdAt }], oldest first. */
export async function getConversation(id) {
  const data = await api.get(`/api/tutor/conversations/${encodeURIComponent(id)}`)
  return data.messages || []
}

/** -> the renamed conversation */
export async function renameConversation(id, title) {
  const data = await api.patch(`/api/tutor/conversations/${encodeURIComponent(id)}`, { title })
  return data.conversation
}

export function deleteConversation(id) {
  return api.delete(`/api/tutor/conversations/${encodeURIComponent(id)}`)
}

/**
 * Sends one chat turn and reports the stream through callbacks.
 *   body:      { text, convId?, docIds?, regen? }   (exactly the backend contract)
 *   handlers:  onConversation(conv), onToken(text), onDone({ conv, msg }),
 *              onFollowups({ followups, msgId }), onTitle({ title, convId })
 * Resolves when the stream ends. Throws an Error (safe message) if the request
 * failed, the backend reported an error, or the stream stopped before "done".
 */
export async function streamChat(body, handlers = {}, signal) {
  const response = await api.stream('/api/tutor/chat', body, signal)
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let finished = false

  const handleEvent = (event) => {
    if (event.error) throw new Error(event.error)
    if (event.conv && !event.done) handlers.onConversation?.(event.conv)
    if (typeof event.d === 'string') handlers.onToken?.(event.d)
    if (event.done) {
      finished = true
      handlers.onDone?.({ conv: event.conv, msg: event.msg })
    }
    if (event.followups) handlers.onFollowups?.({ followups: event.followups, msgId: event.msgId })
    if (event.title) handlers.onTitle?.({ title: event.title, convId: event.convId })
  }

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let end
    while ((end = buffer.indexOf('\n\n')) >= 0) {
      const frame = buffer.slice(0, end)
      buffer = buffer.slice(end + 2)
      if (!frame.startsWith('data:')) continue
      let event
      try {
        event = JSON.parse(frame.slice(5))
      } catch {
        continue // ignore a malformed frame rather than breaking the whole answer
      }
      handleEvent(event)
    }
  }

  if (!finished) throw new Error('The answer was interrupted. Please try again.')
}

export default { listConversations, getConversation, renameConversation, deleteConversation, streamChat }

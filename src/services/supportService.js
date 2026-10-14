/**
 * supportService
 * ---------------
 * All Help & Support I/O goes through this file, the same way every
 * authentication call goes through authService.js. HelpSupportSection
 * only ever calls the functions exported here — never fetch() or
 * localStorage directly — so a backend teammate has one clear seam to
 * connect: implement /api/support/tickets (POST to create, GET to list
 * a student's own) and nothing in the component needs to change.
 *
 * Requests go through apiClient, which sends the signed-in student's JWT.
 */

import { AR_LAB_SUBJECTS } from '../data/arLabData'
import { api } from './apiClient'

/** The six categories a student can file a ticket under. */
export const CATEGORY_OPTIONS = ['AR/3D Visualization', 'AI Tutor', 'Quiz', 'Progress Tracking', 'Account', 'Other']

/**
 * getReportableModules()
 * -------------------------
 * The Module dropdown's options: every real DSA and Computer Networks
 * module title, read straight from the same AR_LAB_SUBJECTS registry
 * the AR Lab itself is built from (see arLabData.ts / ARLab.jsx) — so
 * this list can never drift out of sync with the modules that actually
 * exist, and a newly added module (like Factorial Using Recursion) is
 * reportable automatically, with no separate list to remember to
 * update. "Account / General" is appended for problems that aren't
 * about any specific module.
 */
export function getReportableModules() {
  const moduleTitles = AR_LAB_SUBJECTS.flatMap((subject) => subject.concepts.map((concept) => concept.title))
  return [...moduleTitles, 'Account / General']
}

/**
 * submitTicket({ category, module, description })
 * Calls POST /api/support/tickets. The backend identifies the student from
 * the JWT (apiClient sends it) — no user id is sent — creates the ticket
 * (status "Open") and returns it, including its `ticketId`.
 * Returns: { ticketId, userId, category, module, description, status,
 *   adminResponse, createdAt, updatedAt }.
 * Throws: Error with a safe, human-readable message on failure.
 */
export async function submitTicket({ category, module, description }) {
  return api.post('/api/support/tickets', { category, module, description })
}

/**
 * getMyTickets()
 * Calls GET /api/support/tickets — only the signed-in student's own
 * tickets (chosen by the JWT on the server), most recent first.
 * Returns: an array of tickets (see submitTicket's return shape above).
 * Throws: Error with a safe, human-readable message on failure.
 */
export async function getMyTickets() {
  const data = await api.get('/api/support/tickets')
  return Array.isArray(data) ? data : data.tickets || []
}

export default { CATEGORY_OPTIONS, getReportableModules, submitTicket, getMyTickets }

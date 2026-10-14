/**
 * studyService
 * -------------
 * Study Tools (summary, notes, ...) built from the student's own materials.
 * Same pattern as materialsService: everything goes through apiClient (JWT).
 * Backend: /api/study/*
 */

import { api } from './apiClient'

export { friendlyTutorError } from './tutorService'

/** -> [{ id, label, hint, jd }]. Pass 'jd' to also get the Company JD tools (Skills & Eligibility, Preparation Plan). */
export async function listTools(scope) {
  const data = await api.get(`/api/study/tools${scope === 'jd' ? '?scope=jd' : ''}`)
  return data.tools || []
}

/** Creates (or re-opens the saved) resource. body: { tool, topic?, docIds?, regen? } -> artifact */
export async function generate(body) {
  const data = await api.post('/api/study', body)
  return data.artifact
}

/** Saved resources, newest first. Pass a material id to get only those built from it. */
export async function listArtifacts(materialId) {
  const q = materialId ? `?material=${encodeURIComponent(materialId)}` : ''
  const data = await api.get(`/api/study/artifacts${q}`)
  return data.artifacts || []
}

export async function renameArtifact(id, title) {
  const data = await api.patch(`/api/study/artifacts/${encodeURIComponent(id)}`, { title })
  return data.artifact
}

export function deleteArtifact(id) {
  return api.delete(`/api/study/artifacts/${encodeURIComponent(id)}`)
}

export default { listTools, generate, listArtifacts, renameArtifact, deleteArtifact }

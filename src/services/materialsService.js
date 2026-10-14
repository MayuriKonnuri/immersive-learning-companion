/**
 * materialsService
 * -----------------
 * All My Materials I/O goes through this file (same pattern as authService /
 * supportService). Files live on the backend (MongoDB GridFS); requests go
 * through apiClient, which sends the signed-in student's JWT.
 */

import { api } from './apiClient'

/** -> array of { id, originalName, mimeType, size, processingStatus, uploadedAt, updatedAt } */
export async function listMaterials() {
  const data = await api.get('/api/materials')
  return data.materials || []
}

/**
 * Uploads one File (multipart). -> the created material's metadata.
 * `meta` is optional: { category: 'company_jd', company, role } files it as a Company JD (same upload, same indexing).
 */
export async function uploadMaterial(file, meta = {}) {
  const form = new FormData()
  form.append('originalName', file.name) // text copy of the name keeps non-English filenames intact
  if (meta.category) {
    form.append('category', meta.category)
    if (meta.company !== undefined) form.append('company', meta.company)
    if (meta.role !== undefined) form.append('role', meta.role)
  }
  form.append('file', file)
  const data = await api.upload('/api/materials', form)
  return data.material
}

/** Edits only the metadata: { company?, role?, category? } (rename a JD, or move a file between the two categories). */
export async function updateMaterialDetails(id, body) {
  const data = await api.patch(`/api/materials/${encodeURIComponent(id)}`, body)
  return data.material
}

/** Downloads a material's bytes. -> Blob */
export function downloadMaterial(id) {
  return api.blob(`/api/materials/${encodeURIComponent(id)}/download`)
}

/** Deletes the file and its metadata. */
export function deleteMaterial(id) {
  return api.delete(`/api/materials/${encodeURIComponent(id)}`)
}

/** Starts (re)indexing a file for the AI Tutor / Study Tools / quizzes (failed files, or files stored before indexing existed). */
export function reprocessMaterial(id) {
  return api.post(`/api/materials/${encodeURIComponent(id)}/reprocess`)
}

export default { listMaterials, uploadMaterial, updateMaterialDetails, downloadMaterial, deleteMaterial, reprocessMaterial }

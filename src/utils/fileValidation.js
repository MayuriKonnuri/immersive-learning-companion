/**
 * My Materials upload validation — plain JS, no backend involved.
 * Kept separate from utils/validators.js, which is scoped to the auth
 * forms only.
 */

/** Extensions students are allowed to upload, lowercase, no leading dot. */
export const ALLOWED_FILE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'pdf', 'docx']

export const UNSUPPORTED_FILE_TYPE_ERROR =
  'Unsupported file type. Please upload JPG, JPEG, PNG, PDF, or DOCX files only.'

/** Broad category used to pick an icon/thumbnail and a viewer. */
export function getFileCategory(extension) {
  const ext = (extension || '').toLowerCase()
  if (['jpg', 'jpeg', 'png'].includes(ext)) return 'image'
  if (ext === 'pdf') return 'pdf'
  if (ext === 'docx') return 'docx'
  return 'other'
}

export function getFileExtension(filename) {
  if (!filename || !filename.includes('.')) return ''
  return filename.split('.').pop().toLowerCase()
}

export function isAllowedFile(file) {
  return ALLOWED_FILE_EXTENSIONS.includes(getFileExtension(file.name))
}

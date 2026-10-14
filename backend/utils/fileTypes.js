// Allowed upload types for My Materials, with content checks.
// Each type lists the MIME types browsers send for it and a content check:
//  - binary formats: the file signature ("magic bytes") must match
//  - plain-text formats (no reliable signature): the bytes must be valid UTF-8 with no NUL bytes
// The extension, the MIME type AND the contents must all agree.

const startsWith = (sig) => (buf) => buf.length >= sig.length && buf.subarray(0, sig.length).equals(sig)

const JPEG = startsWith(Buffer.from([0xff, 0xd8, 0xff]))
const PNG = startsWith(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
const PDF = startsWith(Buffer.from('%PDF-'))
const ZIP = startsWith(Buffer.from([0x50, 0x4b, 0x03, 0x04])) // .docx and .pptx are zip archives
// WebP: "RIFF" <4-byte size> "WEBP"
const WEBP = (buf) => buf.length >= 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP'

const decoder = new TextDecoder('utf-8', { fatal: true })
const UTF8_TEXT = (buf) => {
  if (buf.includes(0)) return false
  try {
    decoder.decode(buf)
    return true
  } catch {
    return false
  }
}

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'

// mimes[0] is the canonical type stored on the Material.
const FILE_TYPES = {
  pdf: { mimes: ['application/pdf'], check: PDF },
  docx: { mimes: [DOCX_MIME], check: ZIP },
  pptx: { mimes: [PPTX_MIME], check: ZIP },
  jpg: { mimes: ['image/jpeg'], check: JPEG },
  jpeg: { mimes: ['image/jpeg'], check: JPEG },
  png: { mimes: ['image/png'], check: PNG },
  webp: { mimes: ['image/webp'], check: WEBP },
  txt: { mimes: ['text/plain'], check: UTF8_TEXT },
  // Windows browsers often label .md as octet-stream and .csv as the Excel type.
  md: { mimes: ['text/markdown', 'text/x-markdown', 'text/plain', 'application/octet-stream'], check: UTF8_TEXT },
  csv: { mimes: ['text/csv', 'application/vnd.ms-excel', 'text/plain'], check: UTF8_TEXT },
  json: { mimes: ['application/json', 'text/json', 'text/plain'], check: UTF8_TEXT },
}

const UNSUPPORTED_TYPE_MESSAGE =
  'Unsupported file type. Please upload PDF, DOCX, PPTX, TXT, MD, CSV, JSON, JPG, PNG, or WEBP files only.'

/**
 * Validates an upload. Returns { ok: true, mime } (the canonical MIME to store)
 * or { ok: false, message }.
 */
function validateUpload(extension, mimetype, buffer) {
  const type = FILE_TYPES[String(extension || '').toLowerCase()]
  if (!type || !type.mimes.includes(mimetype)) return { ok: false, message: UNSUPPORTED_TYPE_MESSAGE }
  if (buffer.length === 0) return { ok: false, message: 'The file is empty.' }
  if (!type.check(buffer)) return { ok: false, message: 'The file contents do not match its type.' }
  return { ok: true, mime: type.mimes[0] }
}

module.exports = { FILE_TYPES, UNSUPPORTED_TYPE_MESSAGE, validateUpload }

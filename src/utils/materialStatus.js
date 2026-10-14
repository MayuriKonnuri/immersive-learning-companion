/**
 * Student-friendly wording for a material's AI indexing state.
 * The backend sends short codes (processingStatus / processingError); students never see them.
 */
const FAILED_REASON = {
  empty: 'No readable text was found in this file',
  extract: "This file couldn't be read",
  unsupported: "This file type can't be used by the AI",
  nokey: 'The AI is not available right now',
}

/** -> { ready, canRetry, label } */
export function describeMaterialStatus(material) {
  switch (material?.processingStatus) {
    case 'processed':
      return { ready: true, canRetry: false, label: '' }
    case 'processing':
      return { ready: false, canRetry: false, label: 'Preparing for AI…' }
    case 'failed':
      return { ready: false, canRetry: true, label: FAILED_REASON[material.processingError] || "Couldn't be prepared for AI" }
    default:
      return { ready: false, canRetry: true, label: 'Not prepared for AI yet' }
  }
}

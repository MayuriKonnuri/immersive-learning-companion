import { api } from './apiClient'

/**
 * AI Tutor progress (Section B of the Progress page), computed by the backend from the student's
 * own stored practice attempts, mastery, mistakes, study resources and tutor activity.
 */
export function getAiTutorProgress() {
  return api.get('/api/progress/ai-tutor')
}

export default { getAiTutorProgress }

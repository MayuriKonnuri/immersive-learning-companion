import { api } from './apiClient'

/**
 * Completed quizzes from BOTH quiz systems (module quizzes + submitted AI Practice), computed by the
 * backend with one shared rule so every page agrees. -> { completed, averageScore, recent, modules, ... }
 */
export function getQuizPerformance() {
  return api.get('/api/progress/quiz-performance')
}

export default { getQuizPerformance }

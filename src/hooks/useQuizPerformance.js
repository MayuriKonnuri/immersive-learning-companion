import { useCallback, useEffect, useRef, useState } from 'react'
import * as quizPerformanceService from '../services/quizPerformanceService'
import { PROGRESS_CHANGED_EVENT } from '../utils/progressStore'

/**
 * Loads the shared completed-quiz summary and keeps it fresh (after a quiz, on focus, when progress changes).
 * `data` stays null until the first successful load, so callers can show "unavailable" instead of a fake 0.
 */
export function useQuizPerformance(refreshKey = 0) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const alive = useRef(true)

  const load = useCallback(async () => {
    try {
      const next = await quizPerformanceService.getQuizPerformance()
      if (!alive.current) return
      setData(next)
      setError(null)
    } catch {
      if (alive.current) setError("We couldn't load your quiz performance. Please try again.")
    } finally {
      if (alive.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    alive.current = true
    load()
    window.addEventListener(PROGRESS_CHANGED_EVENT, load)
    window.addEventListener('focus', load)
    return () => {
      alive.current = false
      window.removeEventListener(PROGRESS_CHANGED_EVENT, load)
      window.removeEventListener('focus', load)
    }
  }, [load, refreshKey])

  return { data, error, loading, reload: load }
}

export default useQuizPerformance

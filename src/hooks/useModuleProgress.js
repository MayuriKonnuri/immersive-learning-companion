import { useCallback, useEffect, useRef } from 'react'
import { recordModuleMilestone } from '../utils/progressStore'
import { getMilestonesForModule } from '../data/moduleMilestones'

/**
 * useModuleProgress(moduleId, subjectId)
 * ----------------------------------------
 * Drop into any module viewer to report real exploration progress,
 * generically:
 *
 *   const report = useModuleProgress('stack', 'dsa')
 *   ...
 *   const handlePush = useCallback(() => {
 *     ...
 *     report('pushed')
 *   }, [...])
 *
 * - Automatically reports 'opened' once per mount (only counts if
 *   'opened' is actually one of that module's milestones).
 * - `report(key)` is a no-op for a key that isn't a real milestone for
 *   this module, so a stray/typo'd call can't inflate progress.
 * - Never touches rendering, Three.js, or any existing viewer state —
 *   purely a side-channel write to localStorage.
 */
export function useModuleProgress(moduleId, subjectId) {
  const milestones = getMilestonesForModule(moduleId)
  const milestonesRef = useRef(milestones)
  milestonesRef.current = milestones

  const report = useCallback(
    (milestoneKey) => {
      if (!milestonesRef.current.includes(milestoneKey)) return
      recordModuleMilestone(moduleId, subjectId, milestoneKey, milestonesRef.current.length)
    },
    [moduleId, subjectId]
  )

  useEffect(() => {
    report('opened')
    // Only re-fire if the module identity itself changes (it shouldn't,
    // within one viewer's lifetime) — not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moduleId])

  return report
}

export default useModuleProgress

/**
 * activityService
 * ----------------
 * Active Days + Daily Streak live on the backend, per student (stored on the
 * student's own user record). The browser only reports "this student is here";
 * the server decides which India (Asia/Kolkata) calendar day that is and counts
 * each day once.
 */

import { api } from './apiClient'

const istDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** Today's calendar date in India (Asia/Kolkata) as YYYY-MM-DD, whatever the device's time zone.
 *  Only used to notice that a new day has started while the tab stays open. */
export function getIndiaDate() {
  return istDateFormatter.format(new Date())
}

/** Marks today as active (safe to call repeatedly) -> { activeDays, currentStreak, activeToday } */
export function recordActivity() {
  return api.post('/api/activity')
}

export default { getIndiaDate, recordActivity }

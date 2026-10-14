import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import * as authService from '../services/authService'
import { AUTH_EXPIRED_EVENT } from '../services/apiClient'
import { recordActivity, getIndiaDate } from '../services/activityService'
import { setProgressUser, clearProgressCache, hydrateProgressFromServer } from '../utils/progressStore'

const AuthContext = createContext(undefined)

/**
 * AuthProvider
 * -------------
 * Wraps the whole app. Owns the single source of truth for "who is
 * logged in", so no page or component needs to duplicate or re-fetch
 * user information — everyone reads `user` from useAuth() instead.
 *
 * On mount it restores the session once (GET /api/auth/me using the saved
 * JWT), so a student who already has a valid session is kept logged in.
 * `isLoading` stays true until that check finishes, so ProtectedRoute never
 * redirects to /login while the session is still being restored.
 */
export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  // { activeDays, currentStreak } for the signed-in student (null until loaded).
  const [activity, setActivity] = useState(null)
  const lastActivityDateRef = useRef(null)

  // Tells the backend this student was active today. The server counts each
  // calendar day once, so logging in twice or refreshing never adds a day.
  const reportActivity = useCallback(() => {
    lastActivityDateRef.current = getIndiaDate()
    recordActivity()
      .then((result) => setActivity(result))
      .catch(() => {
        lastActivityDateRef.current = null // try again on the next check
      })
  }, [])

  // Scopes the progress cache to this user and pulls their saved progress
  // from the backend in the background (the UI never waits for it).
  const startUserSession = useCallback((sessionUser) => {
    setProgressUser(sessionUser.id)
    setUser(sessionUser)
    hydrateProgressFromServer().catch(() => {})
    reportActivity()
  }, [reportActivity])

  useEffect(() => {
    let cancelled = false
    authService
      .getCurrentUser()
      .then((restoredUser) => {
        if (!cancelled && restoredUser) startUserSession(restoredUser)
      })
      .catch(() => {
        // Backend unreachable: treat as signed out for now (token is kept).
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [startUserSession])

  const login = useCallback(
    async (credentials) => {
      const loggedInUser = await authService.login(credentials)
      startUserSession(loggedInUser)
      return loggedInUser
    },
    [startUserSession]
  )

  const signup = useCallback(async (userData) => {
    // Signing up does not automatically log the student in — per the
    // required flow, after a successful Sign Up the student logs in
    // separately. This keeps the "create account" and "authenticate"
    // steps distinct, matching how a real backend would issue a
    // verified session only after an explicit login.
    return authService.signup(userData)
  }, [])

  const logout = useCallback(() => {
    authService.logout()
    clearProgressCache()
    lastActivityDateRef.current = null
    setActivity(null)
    setUser(null)
  }, [])

  // A tab left open past midnight (or put to sleep) counts the new day too.
  useEffect(() => {
    if (!user) return undefined
    const checkNewDay = () => {
      if (document.visibilityState === 'visible' && lastActivityDateRef.current !== getIndiaDate()) reportActivity()
    }
    document.addEventListener('visibilitychange', checkNewDay)
    window.addEventListener('focus', checkNewDay)
    const timer = window.setInterval(checkNewDay, 5 * 60 * 1000)
    return () => {
      document.removeEventListener('visibilitychange', checkNewDay)
      window.removeEventListener('focus', checkNewDay)
      window.clearInterval(timer)
    }
  }, [user, reportActivity])

  // The server rejected our token (expired/invalid): end the session locally.
  useEffect(() => {
    window.addEventListener(AUTH_EXPIRED_EVENT, logout)
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, logout)
  }, [logout])

  const updateProfile = useCallback(
    async (updates) => {
      if (!user) throw new Error('No user is currently logged in.')
      const updatedUser = await authService.updateProfile(updates)
      setUser(updatedUser)
      return updatedUser
    },
    [user]
  )

  // Security-sensitive — see authService.changePassword's own doc
  // comment. Deliberately does NOT touch `user` state: a password
  // change doesn't change anything about the profile object itself.
  const changePassword = useCallback(
    async ({ currentPassword, newPassword }) => {
      if (!user) throw new Error('No user is currently logged in.')
      return authService.changePassword({ currentPassword, newPassword })
    },
    [user]
  )

  const requestPasswordReset = useCallback(async (email) => authService.requestPasswordReset(email), [])

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: !!user,
      isLoading,
      activity,
      login,
      signup,
      logout,
      updateProfile,
      changePassword,
      requestPasswordReset,
    }),
    [user, isLoading, activity, login, signup, logout, updateProfile, changePassword, requestPasswordReset]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

/**
 * useAuth()
 * Access point for auth state/actions anywhere in the app, e.g.:
 *   const { user, logout } = useAuth()
 *   user.name / user.email
 */
export const useAuth = () => {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

export default AuthContext

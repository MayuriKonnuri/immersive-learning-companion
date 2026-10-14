/**
 * authService
 * ------------
 * All authentication I/O goes through this file. Components only call the
 * functions exported here (via AuthContext) — never fetch() or localStorage
 * directly. Everything now talks to the real backend through apiClient:
 * email/password, session restore, profile, password.
 *
 * The app JWT is kept by apiClient.
 */

import { api, getToken, setToken, clearToken } from './apiClient'

/** signup({ name, email, password, college?, course?, year? }) -> the created user.
 *  The student is NOT logged in by signing up (existing flow: they sign in next),
 *  so the token the server returns is deliberately not stored. */
export async function signup(userData) {
  const data = await api.post('/api/auth/signup', userData)
  return data.user
}

/** login({ email, password }) -> the user. Stores the JWT. */
export async function login(credentials) {
  const data = await api.post('/api/auth/login', credentials)
  setToken(data.token)
  return data.user
}

/** logout() — drops the JWT. */
export function logout() {
  clearToken()
}

/**
 * getCurrentUser() — restores the session after a refresh via GET /api/auth/me.
 * Returns the user, or null when there is no token or the token is no longer
 * valid. Any other failure (e.g. server down) is thrown so the caller can tell
 * "signed out" from "couldn't reach the server".
 */
export async function getCurrentUser() {
  if (!getToken()) return null
  try {
    const data = await api.get('/api/auth/me')
    return data.user
  } catch (err) {
    if (err.status === 401) return null // apiClient already cleared the token
    throw err
  }
}

/** updateProfile({ name, college, course, year }) -> updated user (PATCH /api/auth/me). */
export async function updateProfile(updates) {
  const data = await api.patch('/api/auth/me', updates)
  return data.user
}

/** changePassword({ currentPassword, newPassword }) — the server verifies the current password. */
export async function changePassword({ currentPassword, newPassword }) {
  return api.post('/api/auth/change-password', { currentPassword, newPassword })
}

/** Forgot-password email flow is not built yet. Honest failure, no fake success. */
export async function requestPasswordReset() {
  throw new Error('Password reset is not available yet.')
}

export default {
  signup,
  login,
  logout,
  getCurrentUser,
  updateProfile,
  changePassword,
  requestPasswordReset,
}

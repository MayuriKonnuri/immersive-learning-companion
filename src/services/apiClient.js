/**
 * apiClient
 * ----------
 * The one place that talks to the backend. Uses relative `/api/...` URLs
 * (Vite proxies them to the backend in development), attaches the saved
 * JWT as "Authorization: Bearer <token>", parses JSON safely, and turns
 * failures into Errors with a message that is safe to show to a student.
 */

const TOKEN_KEY = 'ilc_token_v1'
export const AUTH_EXPIRED_EVENT = 'ilc:auth-expired'

const GENERIC_ERROR = 'Something went wrong. Please try again.'
const API_BASE_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')

export const getToken = () => {
  try {
    return window.localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export const setToken = (token) => {
  try {
    window.localStorage.setItem(TOKEN_KEY, token)
  } catch {
    // Storage unavailable — the session just won't survive a refresh.
  }
}

export const clearToken = () => {
  try {
    window.localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* ignore */
  }
}

// Sends one request with the saved JWT. `body` may be a plain object (sent as
// JSON) or FormData (sent as multipart — the browser sets its own boundary header).
async function send(method, path, body, signal) {
  const token = getToken()
  const headers = {}
  let payload
  if (body instanceof FormData) {
    payload = body
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }
  if (token) headers.Authorization = `Bearer ${token}`

  let response
  try {
    response = await fetch(
  `${API_BASE_URL}${path}`,
  { method, headers, body: payload, signal }
)
  } catch (err) {
    if (err && err.name === 'AbortError') throw err // a deliberate cancel is not a failure
    if (import.meta.env.DEV) console.error(`[apiClient] ${method} ${path} — network error:`, err)
    throw new Error(GENERIC_ERROR)
  }
  return { response, token }
}

const isJsonResponse = (response) => (response.headers.get('content-type') || '').includes('application/json')

// Builds the Error for a failed response, and ends the session if the server
// rejected a token we sent. (A wrong password on login is also a 401, but no
// token is sent then.)
async function failure(response, token) {
  let data = null
  if (isJsonResponse(response)) {
    try {
      data = await response.json()
    } catch {
      data = null
    }
  }
  if (response.status === 401 && token) {
    clearToken()
    window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT))
  }
  const error = new Error((data && data.message) || GENERIC_ERROR)
  error.status = response.status
  return error
}

async function request(method, path, body) {
  const { response, token } = await send(method, path, body)

  // A 200 with a non-JSON body (e.g. the dev server's index.html because the
  // proxy isn't running) is never treated as success.
  if (!response.ok || !isJsonResponse(response)) throw await failure(response, token)

  try {
    return await response.json()
  } catch {
    throw new Error(GENERIC_ERROR)
  }
}

// For file downloads: resolves with a Blob.
async function requestBlob(path) {
  const { response, token } = await send('GET', path)
  if (!response.ok) throw await failure(response, token)
  return response.blob()
}

// For streaming answers (AI Tutor): same JWT + error handling, but resolves with
// the raw Response so the caller can read response.body as it arrives. Plain
// request-level failures (401, 400, ...) still become Errors with a safe message.
async function requestStream(path, body, signal) {
  const { response, token } = await send('POST', path, body ?? {}, signal)
  if (!response.ok || !response.body) throw await failure(response, token)
  return response
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body ?? {}),
  put: (path, body) => request('PUT', path, body ?? {}),
  patch: (path, body) => request('PATCH', path, body ?? {}),
  delete: (path) => request('DELETE', path),
  upload: (path, formData) => request('POST', path, formData),
  blob: (path) => requestBlob(path),
  stream: (path, body, signal) => requestStream(path, body, signal),
}

export default api

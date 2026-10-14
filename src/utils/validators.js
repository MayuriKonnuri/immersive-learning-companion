/**
 * Auth validation helpers — plain JS, no backend involved. Used by
 * LoginForm and SignupForm to check fields before allowing submission.
 */

/**
 * A pragmatic (not exhaustive-per-RFC) email check: non-empty, contains
 * exactly the shape local@domain.tld with no whitespace.
 */
export function isValidEmail(value) {
  if (!value || !value.trim()) return false
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
  return re.test(value.trim())
}

/**
 * Sign-up password strength rule: at least 6 characters, one uppercase
 * letter, one number, one special character. (Login only checks that a
 * password was entered at all — see LoginForm — so existing accounts
 * created before this rule existed aren't locked out.)
 */
export function isStrongPassword(value) {
  if (!value) return false
  if (value.length < 6) return false
  if (!/[A-Z]/.test(value)) return false
  if (!/[0-9]/.test(value)) return false
  if (!/[^A-Za-z0-9]/.test(value)) return false
  return true
}

export const EMAIL_ERROR = 'Please enter a valid email address.'
export const PASSWORD_STRENGTH_ERROR =
  'Password must be at least 6 characters and include an uppercase letter, number, and special character.'
export const PASSWORD_REQUIRED_ERROR = 'Password is required.'
export const PASSWORD_MISMATCH_ERROR = 'Passwords do not match.'
export const NAME_REQUIRED_ERROR = 'Full name is required.'

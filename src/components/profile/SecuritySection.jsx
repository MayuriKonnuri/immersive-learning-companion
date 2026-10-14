import React, { useState } from 'react'
import { ShieldCheck, Eye, EyeOff, KeyRound } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { isValidEmail, isStrongPassword, PASSWORD_STRENGTH_ERROR, PASSWORD_MISMATCH_ERROR } from '../../utils/validators'

const fieldStyle = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '10px 14px',
  borderRadius: '12px',
  fontSize: '13.5px',
  border: '1px solid #E7D5B4',
}
const passwordFieldStyle = { ...fieldStyle, paddingRight: '42px' }
const errorFieldStyle = { borderColor: '#F3A6A6' }
const labelStyle = { display: 'block', marginBottom: '6px' }
const errorTextStyle = { color: '#C11750', fontSize: '11.5px', margin: '6px 0 0' }

/** One password input + its show/hide toggle, in Profile's light-card
 *  style (Auth's PasswordField is dark-themed and belongs to the Login/
 *  Signup cards, not this page). */
const PasswordField = ({ label, value, onChange, show, onToggle, hasError, autoComplete }) => (
  <div>
    <label className="text-xs font-medium text-espresso-500" style={labelStyle}>
      {label}
    </label>
    <div style={{ position: 'relative', width: '100%' }}>
      <input
        type={show ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        className="focus:outline-none focus:border-magenta-400 focus:ring-2 focus:ring-magenta-100"
        style={hasError ? { ...passwordFieldStyle, ...errorFieldStyle } : passwordFieldStyle}
      />
      <button
        type="button"
        onClick={onToggle}
        className="text-espresso-400 hover:text-espresso-600 transition-colors duration-150"
        style={{
          position: 'absolute',
          right: '12px',
          top: '50%',
          transform: 'translateY(-50%)',
          background: 'none',
          border: 'none',
          padding: 0,
          display: 'flex',
          cursor: 'pointer',
        }}
        aria-label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
      >
        {show ? <EyeOff size={15} /> : <Eye size={15} />}
      </button>
    </div>
  </div>
)

const GENERIC_ERROR = 'Something went wrong. Please try again.'

/**
 * SecuritySection
 * -----------------
 * Kept separate from Personal Information per spec — this is the only
 * place on the Profile page that touches passwords. Frontend validation
 * (empty fields, password strength, confirm-match) happens here; actual
 * verification of the current password and the update itself happen on
 * the backend via useAuth().changePassword() / requestPasswordReset(),
 * never here. If the account authenticates via a social provider
 * (e.g. Google) rather than a password — detectable only if the
 * backend ever attaches `authProvider` to the user object — the normal
 * Change Password form is replaced with a short explanation instead,
 * per spec; today no account has that field set, so the form always
 * shows.
 */
export const SecuritySection = () => {
  const { user, changePassword, requestPasswordReset } = useAuth()
  const authProvider = user?.authProvider || 'password'

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showCurrent, setShowCurrent] = useState(false)
  const [showNew, setShowNew] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [formSuccess, setFormSuccess] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const [isForgotOpen, setIsForgotOpen] = useState(false)
  const [forgotEmail, setForgotEmail] = useState(user?.email || '')
  const [forgotError, setForgotError] = useState('')
  const [forgotSuccess, setForgotSuccess] = useState('')
  const [isForgotSubmitting, setIsForgotSubmitting] = useState(false)

  const handleChangePassword = async (e) => {
    e.preventDefault()
    setFormError('')
    setFormSuccess('')

    const nextErrors = {}
    if (!currentPassword) nextErrors.currentPassword = 'Please enter your current password.'
    if (!newPassword) {
      nextErrors.newPassword = 'Please enter a new password.'
    } else if (!isStrongPassword(newPassword)) {
      nextErrors.newPassword = PASSWORD_STRENGTH_ERROR
    }
    if (!confirmPassword) {
      nextErrors.confirmPassword = 'Please confirm your new password.'
    } else if (confirmPassword !== newPassword) {
      nextErrors.confirmPassword = PASSWORD_MISMATCH_ERROR
    }
    setFieldErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setIsSubmitting(true)
    try {
      // The backend, not this component, verifies currentPassword and
      // performs the update — see authService.changePassword's doc
      // comment. A wrong current password comes back as a rejected
      // request here, surfaced as err.message below (e.g. "Current
      // password is incorrect."), never checked on the frontend.
      await changePassword({ currentPassword, newPassword })
      setFormSuccess('Password changed successfully.')
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    } catch (err) {
      setFormError(err instanceof Error ? err.message : GENERIC_ERROR)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleForgotPassword = async (e) => {
    e.preventDefault()
    setForgotError('')
    setForgotSuccess('')

    if (!forgotEmail.trim() || !isValidEmail(forgotEmail)) {
      setForgotError('Please enter your registered email.')
      return
    }

    setIsForgotSubmitting(true)
    try {
      // The backend intentionally responds the same way whether or not
      // an account exists for this email — see
      // authService.requestPasswordReset's doc comment — so this
      // success message is shown on any non-error response.
      await requestPasswordReset(forgotEmail.trim())
      setForgotSuccess('If an account exists for this email, a password reset link has been sent.')
    } catch (err) {
      setForgotError(err instanceof Error ? err.message : GENERIC_ERROR)
    } finally {
      setIsForgotSubmitting(false)
    }
  }

  return (
    <div className="bg-marigold-50 rounded-2xl border border-marigold-200 shadow-soft" style={{ padding: '24px', marginBottom: '20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '18px' }}>
        <div className="bg-magenta-50 rounded-xl flex items-center justify-center text-magenta-700 flex-shrink-0" style={{ width: '34px', height: '34px' }}>
          <ShieldCheck size={16} />
        </div>
        <h2 className="font-bold text-espresso-900" style={{ fontSize: '15.5px' }}>
          Security
        </h2>
      </div>

      {authProvider !== 'password' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div className="text-[11px] text-espresso-500">Authentication Method</div>
          <div className="text-[13.5px] font-semibold text-espresso-900" style={{ textTransform: 'capitalize' }}>
            {authProvider}
          </div>
          <p className="text-[12.5px] text-espresso-500" style={{ margin: '4px 0 0', lineHeight: 1.5 }}>
            Your password is managed by {authProvider}. Change or reset it from your {authProvider} account instead.
          </p>
        </div>
      ) : (
        <>
          <form onSubmit={handleChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <p className="text-xs font-semibold text-espresso-600" style={{ margin: 0, letterSpacing: '0.02em', textTransform: 'uppercase' }}>
              Change Password
            </p>

            <div>
              <PasswordField
                label="Current Password"
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value)
                  if (fieldErrors.currentPassword) setFieldErrors((fe) => ({ ...fe, currentPassword: '' }))
                }}
                show={showCurrent}
                onToggle={() => setShowCurrent((s) => !s)}
                hasError={!!fieldErrors.currentPassword}
                autoComplete="current-password"
              />
              {fieldErrors.currentPassword && <p style={errorTextStyle}>{fieldErrors.currentPassword}</p>}
            </div>

            <div>
              <PasswordField
                label="New Password"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value)
                  if (fieldErrors.newPassword) setFieldErrors((fe) => ({ ...fe, newPassword: '' }))
                }}
                show={showNew}
                onToggle={() => setShowNew((s) => !s)}
                hasError={!!fieldErrors.newPassword}
                autoComplete="new-password"
              />
              {fieldErrors.newPassword && <p style={errorTextStyle}>{fieldErrors.newPassword}</p>}
            </div>

            <div>
              <PasswordField
                label="Confirm New Password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value)
                  if (fieldErrors.confirmPassword) setFieldErrors((fe) => ({ ...fe, confirmPassword: '' }))
                }}
                show={showConfirm}
                onToggle={() => setShowConfirm((s) => !s)}
                hasError={!!fieldErrors.confirmPassword}
                autoComplete="new-password"
              />
              {fieldErrors.confirmPassword && <p style={errorTextStyle}>{fieldErrors.confirmPassword}</p>}
            </div>

            {formError && <p style={{ ...errorTextStyle, fontSize: '12px' }}>{formError}</p>}
            {formSuccess && <p style={{ color: '#15803D', fontSize: '12px', margin: '6px 0 0' }}>{formSuccess}</p>}

            <div>
              <button
                type="submit"
                disabled={isSubmitting}
                className="flex items-center gap-1.5 bg-gradient-to-r from-marigold-500 to-magenta-600 text-white font-semibold rounded-2xl disabled:opacity-60"
                style={{ padding: '9px 18px', fontSize: '13px', width: 'fit-content' }}
              >
                <KeyRound size={14} /> {isSubmitting ? 'Changing…' : 'Change Password'}
              </button>
            </div>
          </form>

          <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid #F2E9D8' }}>
            <button
              type="button"
              onClick={() => {
                setIsForgotOpen((v) => !v)
                setForgotError('')
                setForgotSuccess('')
              }}
              className="text-magenta-700 font-semibold hover:text-magenta-800 transition-colors duration-150"
              style={{ background: 'none', border: 'none', padding: 0, fontSize: '13px', cursor: 'pointer' }}
            >
              Forgot Password?
            </button>

            {isForgotOpen && (
              <form onSubmit={handleForgotPassword} style={{ marginTop: '14px', display: 'flex', flexDirection: 'column', gap: '10px', maxWidth: '360px' }}>
                <p className="text-[12.5px] text-espresso-500" style={{ margin: 0, lineHeight: 1.5 }}>
                  Enter your registered email and we'll send a secure link to reset your password.
                </p>
                <div>
                  <label className="text-xs font-medium text-espresso-500" style={labelStyle}>
                    Registered Email
                  </label>
                  <input
                    type="email"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    className="focus:outline-none focus:border-magenta-400 focus:ring-2 focus:ring-magenta-100"
                    style={forgotError ? { ...fieldStyle, ...errorFieldStyle } : fieldStyle}
                  />
                </div>
                {forgotError && <p style={errorTextStyle}>{forgotError}</p>}
                {forgotSuccess && <p style={{ color: '#15803D', fontSize: '12px', margin: 0 }}>{forgotSuccess}</p>}
                <button
                  type="submit"
                  disabled={isForgotSubmitting}
                  className="text-magenta-700 font-semibold rounded-2xl border border-magenta-200 bg-magenta-50 hover:bg-magenta-100 hover:border-magenta-300 transition-colors duration-150 disabled:opacity-60"
                  style={{ padding: '9px 18px', fontSize: '13px', width: 'fit-content' }}
                >
                  {isForgotSubmitting ? 'Sending…' : 'Send Reset Link'}
                </button>
              </form>
            )}
          </div>
        </>
      )}
    </div>
  )
}

export default SecuritySection

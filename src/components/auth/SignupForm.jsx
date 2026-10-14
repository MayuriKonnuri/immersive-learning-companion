import React, { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import FieldError from './AuthFieldError'
import PasswordRequirements from './PasswordRequirements'
import {
  isValidEmail,
  isStrongPassword,
  EMAIL_ERROR,
  PASSWORD_STRENGTH_ERROR,
  PASSWORD_MISMATCH_ERROR,
  NAME_REQUIRED_ERROR,
} from '../../utils/validators'
import { useAuth } from '../../context/AuthContext'

const baseFieldStyle = {
  width: '100%',
  height: '48px',
  boxSizing: 'border-box',
  padding: '0 16px',
  borderRadius: '14px',
  fontSize: '14px',
}

const passwordFieldStyle = { ...baseFieldStyle, paddingRight: '46px' }
const errorFieldStyle = { borderColor: 'rgba(252,165,165,0.6)' }

const inputClassName =
  'text-white placeholder-white/35 bg-white/[0.06] border border-white/15 outline-none transition-all duration-200 focus:border-[#E879F9] focus:bg-white/[0.09] focus:shadow-[0_0_0_4px_rgba(217,70,239,0.15)]'

const labelStyle = { display: 'block', marginBottom: '6px' }

const PasswordField = ({ label, value, onChange, show, onToggle, error, children }) => (
  <div>
    <label className="text-xs font-medium text-white/55" style={labelStyle}>
      {label}
    </label>
    <div style={{ position: 'relative', width: '100%' }}>
      <input
        type={show ? 'text' : 'password'}
        placeholder="••••••••"
        className={`${inputClassName} ilc-auth-password-input`}
        style={error ? { ...passwordFieldStyle, ...errorFieldStyle } : passwordFieldStyle}
        value={value}
        onChange={onChange}
      />
      <button
        type="button"
        onClick={onToggle}
        className="text-white/40 hover:text-white/70 transition-colors duration-150"
        style={{
          position: 'absolute',
          right: '14px',
          top: '50%',
          transform: 'translateY(-50%)',
          background: 'none',
          border: 'none',
          padding: 0,
          display: 'flex',
          cursor: 'pointer',
        }}
        aria-label={show ? 'Hide password' : 'Show password'}
      >
        {show ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
    <FieldError message={error} />
    {children}
  </div>
)

/**
 * SignupForm
 * -----------
 * Frontend UI only — no backend auth wired up. Enforces the Sign Up
 * password strength rule (6+ chars, uppercase, number, special char) and
 * a confirm-password match check, in addition to email validation.
 */
export const SignupForm = ({ onSwitchToLogin }) => {
  const { signup } = useAuth()

  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')

  const [nameError, setNameError] = useState('')
  const [emailError, setEmailError] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [confirmError, setConfirmError] = useState('')
  const [formError, setFormError] = useState('')
  const [formSuccess, setFormSuccess] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()

    const nextNameError = name.trim() ? '' : NAME_REQUIRED_ERROR
    const nextEmailError = isValidEmail(email) ? '' : EMAIL_ERROR
    const nextPasswordError = isStrongPassword(password) ? '' : PASSWORD_STRENGTH_ERROR
    const nextConfirmError =
      confirm && confirm === password ? '' : PASSWORD_MISMATCH_ERROR

    setNameError(nextNameError)
    setEmailError(nextEmailError)
    setPasswordError(nextPasswordError)
    setConfirmError(nextConfirmError)
    setFormError('')
    setFormSuccess('')

    if (nextNameError || nextEmailError || nextPasswordError || nextConfirmError) return

    setIsSubmitting(true)
    try {
      // authService.signup() creates the account (currently in a local
      // mock "database" — see services/authService.js for the seam
      // where a real API call replaces this). Per the required flow,
      // Sign Up does not log the student in automatically: after the
      // account is created, they switch to the Login form and sign in.
      await signup({ name: name.trim(), email: email.trim(), password })
      setFormSuccess('Account created! You can now sign in.')
      setTimeout(() => onSwitchToLogin(), 900)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create your account. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const passwordRequirementsMet = isStrongPassword(password)

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: '100%' }}
    >
      <div>
        <label className="text-xs font-medium text-white/55" style={labelStyle}>
          Full Name
        </label>
        <input
          type="text"
          placeholder="Aarav Kulkarni"
          className={inputClassName}
          style={nameError ? { ...baseFieldStyle, ...errorFieldStyle } : baseFieldStyle}
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            if (nameError) setNameError('')
          }}
        />
        <FieldError message={nameError} />
      </div>

      <div>
        <label className="text-xs font-medium text-white/55" style={labelStyle}>
          Email Address
        </label>
        <input
          type="email"
          placeholder="you@example.com"
          className={inputClassName}
          style={emailError ? { ...baseFieldStyle, ...errorFieldStyle } : baseFieldStyle}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value)
            if (emailError) setEmailError('')
          }}
        />
        <FieldError message={emailError} />
      </div>

      <PasswordField
        label="Password"
        value={password}
        onChange={(e) => {
          setPassword(e.target.value)
          if (passwordError) setPasswordError('')
        }}
        show={showPassword}
        onToggle={() => setShowPassword((s) => !s)}
        error={passwordError}
      >
        <PasswordRequirements value={password} />
      </PasswordField>

      <PasswordField
        label="Confirm Password"
        value={confirm}
        onChange={(e) => {
          setConfirm(e.target.value)
          if (confirmError) setConfirmError('')
        }}
        show={showConfirm}
        onToggle={() => setShowConfirm((s) => !s)}
        error={confirmError}
      />

      {formError && (
        <p style={{ fontSize: '12px', color: '#FCA5A5', textAlign: 'center', margin: 0 }}>{formError}</p>
      )}
      {formSuccess && (
        <p style={{ fontSize: '12px', color: '#86EFAC', textAlign: 'center', margin: 0 }}>{formSuccess}</p>
      )}

      <button
        type="submit"
        disabled={!passwordRequirementsMet || isSubmitting}
        className="text-white bg-gradient-to-r from-[#E14F8C] via-[#C026D3] to-[#F6A621] shadow-[0_10px_30px_-10px_rgba(192,38,211,0.6)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_36px_-10px_rgba(192,38,211,0.75)] active:scale-[0.98] active:translate-y-0 disabled:opacity-50 disabled:pointer-events-none"
        style={{
          width: '100%',
          height: '48px',
          borderRadius: '14px',
          fontSize: '14px',
          fontWeight: 700,
          border: 'none',
          cursor: passwordRequirementsMet && !isSubmitting ? 'pointer' : 'not-allowed',
        }}
      >
        {isSubmitting ? 'Creating Account…' : 'Create Account'}
      </button>

      <p className="text-sm text-white/55" style={{ textAlign: 'center', margin: 0 }}>
        Already have an account?{' '}
        <button
          type="button"
          onClick={onSwitchToLogin}
          className="font-semibold text-[#F6A621] hover:text-[#FBBF24] transition-colors duration-150"
          style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
        >
          Sign In
        </button>
      </p>
    </form>
  )
}

export default SignupForm

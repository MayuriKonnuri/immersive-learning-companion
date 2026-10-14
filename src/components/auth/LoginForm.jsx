import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import FieldError from './AuthFieldError'
import { isValidEmail, EMAIL_ERROR, PASSWORD_REQUIRED_ERROR } from '../../utils/validators'
import { useAuth } from '../../context/AuthContext'

/**
 * Field sizing (width/height/padding) is set via inline style objects
 * rather than combined Tailwind utility classes. Reason: Tailwind v4
 * compiles `px-4` to a `padding-inline` shorthand, and a same-specificity
 * `pr-11` override on the same element has its winner decided by
 * stylesheet generation order, not by the order the classes are written
 * in JSX — an easy, invisible way for two spacing utilities to silently
 * cancel each other out and cause exactly the icon/text overlap this
 * form had. Plain object spreads have no such ambiguity. Tailwind is
 * still used for colors, borders, and focus/hover states, which don't
 * have this conflict.
 */
const baseFieldStyle = {
  width: '100%',
  height: '48px',
  boxSizing: 'border-box',
  padding: '0 16px',
  borderRadius: '14px',
  fontSize: '14px',
}

const passwordFieldStyle = { ...baseFieldStyle, paddingRight: '46px' }

const inputClassName =
  'text-white placeholder-white/35 bg-white/[0.06] border border-white/15 outline-none transition-all duration-200 focus:border-[#E879F9] focus:bg-white/[0.09] focus:shadow-[0_0_0_4px_rgba(217,70,239,0.15)]'

const labelStyle = { display: 'block', marginBottom: '6px' }

const errorFieldStyle = { borderColor: 'rgba(252,165,165,0.6)' }

/**
 * LoginForm
 * ----------
 * Frontend UI only — no backend auth wired up. Field order top to bottom:
 * Email label/input, Password label/input, Forgot Password (right-aligned
 * directly under the password field), Sign In, switch link. Vertical rhythm comes from a flex column with an explicit `gap`,
 * not manual margins.
 *
 * Login validation is intentionally light — just "was something entered,
 * and does the email look like an email" — since the Sign Up strength
 * rules shouldn't retroactively reject a password an existing account was
 * already created with. Unlike Sign Up, the password requirements
 * checklist is NOT shown here: those rules matter when a student is
 * choosing a new password, not when they're entering one they already
 * know, so this form omits <PasswordRequirements /> entirely rather than
 * rendering it conditionally.
 */
export const LoginForm = ({ onSwitchToSignup }) => {
  const { login } = useAuth()
  const navigate = useNavigate()

  const [showPassword, setShowPassword] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [emailError, setEmailError] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()

    const nextEmailError = isValidEmail(email) ? '' : EMAIL_ERROR
    const nextPasswordError = password ? '' : PASSWORD_REQUIRED_ERROR

    setEmailError(nextEmailError)
    setPasswordError(nextPasswordError)
    setFormError('')

    if (nextEmailError || nextPasswordError) return

    setIsSubmitting(true)
    try {
      // authService.login() handles the actual credential check (and,
      // for now, the mock "database" lookup) — this component only
      // owns form state and UI feedback. Successful login updates
      // AuthContext, then this navigates to the dashboard.
      await login({ email, password })
      navigate('/home', { replace: true })
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to sign in. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: '100%' }}
    >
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

      <div>
        <label className="text-xs font-medium text-white/55" style={labelStyle}>
          Password
        </label>
        <div style={{ position: 'relative', width: '100%' }}>
          <input
            type={showPassword ? 'text' : 'password'}
            placeholder="••••••••"
            className={`${inputClassName} ilc-auth-password-input`}
            style={passwordError ? { ...passwordFieldStyle, ...errorFieldStyle } : passwordFieldStyle}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value)
              if (passwordError) setPasswordError('')
            }}
          />
          <button
            type="button"
            onClick={() => setShowPassword((s) => !s)}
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
            aria-label={showPassword ? 'Hide password' : 'Show password'}
          >
            {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </div>
        <FieldError message={passwordError} />

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '2px' }}>
          <button
            type="button"
            className="text-xs font-medium text-white/50 hover:text-white/80 transition-colors duration-150"
            style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
          >
            Forgot Password?
          </button>
        </div>
      </div>

      {formError && (
        <p style={{ fontSize: '12px', color: '#FCA5A5', textAlign: 'center', margin: 0 }}>{formError}</p>
      )}

      <button
        type="submit"
        disabled={isSubmitting}
        className="text-white bg-gradient-to-r from-[#E14F8C] via-[#C026D3] to-[#F6A621] shadow-[0_10px_30px_-10px_rgba(192,38,211,0.6)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_36px_-10px_rgba(192,38,211,0.75)] active:scale-[0.98] active:translate-y-0 disabled:opacity-60 disabled:pointer-events-none"
        style={{
          width: '100%',
          height: '48px',
          borderRadius: '14px',
          fontSize: '14px',
          fontWeight: 700,
          border: 'none',
          cursor: isSubmitting ? 'not-allowed' : 'pointer',
        }}
      >
        {isSubmitting ? 'Signing In…' : 'Sign In'}
      </button>

      <p className="text-sm text-white/55" style={{ textAlign: 'center', margin: 0 }}>
        Don&apos;t have an account?{' '}
        <button
          type="button"
          onClick={onSwitchToSignup}
          className="font-semibold text-[#F6A621] hover:text-[#FBBF24] transition-colors duration-150"
          style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
        >
          Sign Up
        </button>
      </p>
    </form>
  )
}

export default LoginForm

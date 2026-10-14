import React, { useState, useEffect } from 'react'
import LoginForm from './LoginForm'
import SignupForm from './SignupForm'

const COPY = {
  login: {
    heading: 'Welcome Back',
    subtext: 'Continue exploring and learning in immersive ways.',
  },
  signup: {
    heading: 'Create Your Account',
    subtext: 'Begin your immersive learning journey.',
  },
}

/**
 * BrandMark
 * ----------
 * A small original mark for Immersive Learning Companion — a wireframe
 * cube with a slow-orbiting ring, echoing the cube/network motifs already
 * present in the background artwork. Deliberately abstract; no heart or
 * medical symbol.
 */
const BrandMark = () => (
  <div
    style={{
      width: '36px',
      height: '36px',
      borderRadius: '12px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      background: 'rgba(255,255,255,0.08)',
      border: '1px solid rgba(255,255,255,0.18)',
    }}
  >
    <svg width="20" height="20" viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="bmGrad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F6A621" />
          <stop offset="0.5" stopColor="#E14F8C" />
          <stop offset="1" stopColor="#A21CAF" />
        </linearGradient>
      </defs>
      <rect
        x="11"
        y="11"
        width="18"
        height="18"
        rx="4"
        transform="rotate(45 20 20)"
        stroke="url(#bmGrad)"
        strokeWidth="2"
      />
      <circle cx="20" cy="20" r="3" fill="url(#bmGrad)" />
      <ellipse
        className="orbit-ring"
        cx="20"
        cy="20"
        rx="15"
        ry="5.5"
        stroke="url(#bmGrad)"
        strokeWidth="1.1"
        opacity="0.6"
      />
    </svg>
  </div>
)

/**
 * AuthCard
 * ---------
 * Vertical order (a flex column, gap-driven — no manually positioned
 * elements): brand row, heading + subtitle block, then the active form.
 * Owns the login/signup mode state. Entrance and mode-switch animations
 * are inline-style CSS transitions rather than Tailwind keyframe
 * utilities, since custom keyframes depend on tailwind.config.js theme
 * extensions this project's Tailwind v4 build doesn't actually load.
 */
export const AuthCard = ({ initialMode = 'login' }) => {
  const [mode, setMode] = useState(initialMode)
  const [entered, setEntered] = useState(false)
  const [switching, setSwitching] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setEntered(true), 30)
    return () => clearTimeout(t)
  }, [])

  const changeMode = (next) => {
    if (next === mode) return
    setSwitching(true)
    setTimeout(() => {
      setMode(next)
      setSwitching(false)
    }, 180)
  }

  const copy = COPY[mode]

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        boxSizing: 'border-box',
        padding: '26px 30px',
        borderRadius: '28px',
        background: 'rgba(255,255,255,0.07)',
        backdropFilter: 'blur(22px)',
        WebkitBackdropFilter: 'blur(22px)',
        border: '1px solid rgba(255,255,255,0.16)',
        boxShadow: '0 25px 70px -20px rgba(162,28,175,0.45)',
        opacity: entered ? 1 : 0,
        transform: entered ? 'translateX(0)' : 'translateX(28px)',
        transition:
          'opacity 700ms cubic-bezier(0.16,1,0.3,1), transform 700ms cubic-bezier(0.16,1,0.3,1)',
        display: 'flex',
        flexDirection: 'column',
        gap: '18px',
      }}
    >
      {/* Soft ambient glow behind the card */}
      <div
        aria-hidden
        style={{
          pointerEvents: 'none',
          position: 'absolute',
          inset: '-24px',
          borderRadius: '36px',
          background: 'radial-gradient(60% 60% at 50% 30%, rgba(192,38,211,0.28), transparent 70%)',
          filter: 'blur(14px)',
          zIndex: -1,
        }}
      />

      {/* 1. Brand row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <BrandMark />
        <span className="text-white/70" style={{ fontSize: '13px', fontWeight: 600, letterSpacing: '0.01em' }}>
          Immersive Learning Companion
        </span>
      </div>

      {/* 2. Heading + subtitle, then 3. the active form — both fade/slide
          together on mode switch. */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
          opacity: switching ? 0 : 1,
          transform: switching ? 'translateY(6px)' : 'translateY(0)',
          transition: 'opacity 180ms ease, transform 180ms ease',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
          <h1 className="text-white" style={{ fontSize: '25px', fontWeight: 700, letterSpacing: '-0.01em', margin: 0 }}>
            {copy.heading}
          </h1>
          <p className="text-white/60" style={{ fontSize: '13px', lineHeight: 1.5, margin: 0 }}>
            {copy.subtext}
          </p>
        </div>

        {mode === 'login' ? (
          <LoginForm onSwitchToSignup={() => changeMode('signup')} />
        ) : (
          <SignupForm onSwitchToLogin={() => changeMode('login')} />
        )}
      </div>
    </div>
  )
}

export default AuthCard

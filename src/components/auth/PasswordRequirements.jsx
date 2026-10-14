import React from 'react'

const REQUIREMENTS = [
  { key: 'length', label: 'At least 6 characters', test: (v) => v.length >= 6 },
  { key: 'upper', label: 'One uppercase letter', test: (v) => /[A-Z]/.test(v) },
  { key: 'number', label: 'One number', test: (v) => /[0-9]/.test(v) },
  { key: 'special', label: 'One special character', test: (v) => /[^A-Za-z0-9]/.test(v) },
]

/**
 * PasswordRequirements
 * ----------------------
 * Compact, always-visible checklist shown directly under the Sign Up
 * password field so the strength rules are known up front rather than
 * only surfacing on submit. Each row updates live as the user types:
 * an unmet requirement shows a muted hollow circle, a met one flips to
 * a highlighted checkmark. Kept deliberately small (11px text, tight
 * line-height) so it doesn't add meaningful height to the card.
 */
export const PasswordRequirements = ({ value }) => (
  <div
    style={{
      marginTop: '8px',
      padding: '10px 12px',
      borderRadius: '10px',
      background: 'rgba(255,255,255,0.04)',
      border: '1px solid rgba(255,255,255,0.10)',
    }}
  >
    <p
      className="text-white/45"
      style={{ fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase', margin: '0 0 6px' }}
    >
      Password requirements
    </p>
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      {REQUIREMENTS.map((req) => {
        const met = req.test(value)
        return (
          <div key={req.key} style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
            <span
              aria-hidden="true"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '13px',
                height: '13px',
                borderRadius: '50%',
                fontSize: '9px',
                lineHeight: 1,
                flexShrink: 0,
                color: met ? '#34D399' : 'rgba(255,255,255,0.35)',
                background: met ? 'rgba(52,211,153,0.15)' : 'transparent',
                border: met ? '1px solid rgba(52,211,153,0.5)' : '1px solid rgba(255,255,255,0.25)',
                transition: 'all 150ms ease',
              }}
            >
              {met ? '✓' : ''}
            </span>
            <span
              style={{
                fontSize: '11.5px',
                lineHeight: 1.3,
                color: met ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.45)',
                transition: 'color 150ms ease',
              }}
            >
              {req.label}
            </span>
          </div>
        )
      })}
    </div>
  </div>
)

export default PasswordRequirements

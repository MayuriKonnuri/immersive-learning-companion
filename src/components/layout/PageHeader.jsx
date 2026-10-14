import React from 'react'

/**
 * PageHeader
 * -----------
 * A compact version of the same `.hero-gradient-banner` used by the AR
 * Lab and Home hero — reused here (not re-approximated) so every page
 * opens with an unmistakable, consistent brand moment instead of a
 * plain black-on-cream heading. Content below the header stays cream +
 * white cards, per the "use color strategically" rule — this is the one
 * deliberately colorful anchor at the top of each page.
 */
export const PageHeader = ({ icon: Icon, title, subtitle, right }) => (
  <div
    className="hero-gradient-banner text-white"
    style={{
      width: '100%',
      marginBottom: '20px',
      padding: '20px 24px',
      boxSizing: 'border-box',
      borderRadius: '22px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '16px',
      flexWrap: 'wrap',
    }}
  >
    <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0 }}>
      {Icon && (
        <div
          className="bg-white/15 border border-white/25 rounded-2xl flex items-center justify-center flex-shrink-0"
          style={{ width: '42px', height: '42px' }}
        >
          <Icon size={20} />
        </div>
      )}
      <div style={{ minWidth: 0 }}>
        <h1 className="font-bold tracking-tight" style={{ fontSize: '20px', marginBottom: subtitle ? '2px' : 0 }}>
          {title}
        </h1>
        {subtitle && (
          <p className="text-white/80" style={{ fontSize: '13px', lineHeight: 1.5 }}>
            {subtitle}
          </p>
        )}
      </div>
    </div>
    {right && <div style={{ flexShrink: 0 }}>{right}</div>}
  </div>
)

export default PageHeader

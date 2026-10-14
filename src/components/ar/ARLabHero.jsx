import React from 'react'

/**
 * ARLabHero
 * ----------
 * A spacious, decorative banner for the AR Lab module — original copy,
 * the project's own magenta-to-marigold gradient, and a couple of soft
 * blurred shapes for depth. Generous vertical padding gives the heading
 * and supporting text real room, rather than the container just wrapping
 * tightly around the text.
 */
/**
 * ARLabHero
 * ----------
 * A spacious, decorative banner for the AR Lab module — original copy and
 * the project's own magenta-to-marigold gradient. Pure normal-flow block
 * layout: no absolute positioning anywhere, no negative margins/offsets.
 * Structural sizing (width, padding, margin, box-sizing) is set with
 * inline styles so it renders identically regardless of any utility-class
 * build-tool quirk.
 */
export const ARLabHero = () => {
  return (
    <div
      className="hero-gradient-banner text-white"
      style={{
        width: '100%',
        marginBottom: '24px',
        padding: '32px',
        boxSizing: 'border-box',
        borderRadius: '28px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
      }}
    >
      <div style={{ width: '100%', maxWidth: '640px' }}>
        <h2
          className="font-bold tracking-tight"
          style={{
            fontSize: '22px',
            marginBottom: '16px',
            wordWrap: 'break-word',
            overflowWrap: 'break-word',
          }}
        >
          Explore concepts beyond the page
        </h2>
        <p
          className="text-white/85"
          style={{
            fontSize: '15px',
            lineHeight: 1.6,
            wordWrap: 'break-word',
            overflowWrap: 'break-word',
          }}
        >
          Interactive 3D models help you visualize, rotate, and explore complex ideas from
          your notes — instead of just reading about them, you can walk around them and see
          how the parts fit together.
        </p>
      </div>
    </div>
  )
}

export default ARLabHero

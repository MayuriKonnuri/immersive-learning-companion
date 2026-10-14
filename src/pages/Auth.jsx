import React from 'react'
import AuthCard from '../components/auth/AuthCard'
import bgImage from '../assets/auth-background.png'

const PARTICLES = [
  { left: '58%', top: '70%', size: 5, color: '#F6A621', delay: '0s', duration: '9s', driftX: '14px' },
  { left: '68%', top: '55%', size: 4, color: '#E14F8C', delay: '2s', duration: '11s', driftX: '-10px' },
  { left: '80%', top: '75%', size: 3, color: '#C026D3', delay: '4s', duration: '8s', driftX: '8px' },
  { left: '75%', top: '35%', size: 4, color: '#F6A621', delay: '1s', duration: '12s', driftX: '-16px' },
  { left: '90%', top: '60%', size: 3, color: '#E879F9', delay: '3.5s', duration: '10s', driftX: '10px' },
]

/**
 * FloatingParticles
 * -------------------
 * A handful of tiny drifting dots on the right side of the frame, near
 * the card. Uses a hand-written @keyframes block (see the <style> tag
 * below) rather than a Tailwind animation utility, since custom keyframes
 * would depend on tailwind.config.js theme extensions that this project's
 * Tailwind v4 setup doesn't actually load.
 */
const FloatingParticles = () => (
  <div className="pointer-events-none absolute inset-0 hidden sm:block overflow-hidden" aria-hidden="true">
    {PARTICLES.map((p, i) => (
      <span
        key={i}
        className="absolute rounded-full particle-float"
        style={{
          left: p.left,
          top: p.top,
          width: p.size,
          height: p.size,
          background: p.color,
          boxShadow: `0 0 8px ${p.color}`,
          animationDelay: p.delay,
          animationDuration: p.duration,
          '--drift-x': p.driftX,
        }}
      />
    ))}
  </div>
)

/**
 * Auth
 * -----
 * The authentication page. Uses the provided background image exactly as
 * uploaded — no regeneration or modification of the artwork itself.
 * Cropping via `background-size: cover` on different viewport ratios is
 * a normal responsive technique, not an edit to the image.
 */
export const Auth = ({ initialMode = 'login' }) => {
  return (
    <div
      className="relative min-h-screen w-full overflow-hidden"
      style={{
        backgroundImage: `url(${bgImage})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
      }}
    >
      {/* Mobile-only readability overlay. The artwork is a wide landscape
          composition, so on narrow screens more of it gets cropped tight;
          this soft dark gradient keeps the card readable without altering
          the actual image. Hidden from tablet width up. */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-black/45 to-black/60 min-[1100px]:hidden" />

      <FloatingParticles />

      <div className="ilc-auth-shell">
        <div className="ilc-auth-card-wrap">
          <AuthCard initialMode={initialMode} />
        </div>
      </div>

      <style>{`
        /* ------------------------------------------------------------
           Card positioning — hand-written CSS rather than combined
           Tailwind responsive utility classes, so the mobile-first
           breakpoint cascade is explicit and unambiguous: centered on
           mobile, shifting toward (then past) center as the viewport
           widens, right-aligned with generous padding on desktop.
           ------------------------------------------------------------ */
        .ilc-auth-shell {
          position: relative;
          z-index: 10;
          display: flex;
          align-items: center;
          justify-content: center;
          width: 100%;
          min-height: 100vh;
          box-sizing: border-box;
          padding: 40px 20px;
        }
        .ilc-auth-card-wrap {
          width: 100%;
          max-width: 440px;
          box-sizing: border-box;
        }
        @media (min-width: 640px) {
          .ilc-auth-shell { padding: 40px 32px; }
        }
        @media (min-width: 768px) {
          .ilc-auth-card-wrap { max-width: 450px; }
        }
        @media (min-width: 1024px) {
          .ilc-auth-card-wrap { max-width: 500px; }
        }
        /* Only on a full-width desktop does the card sit to the right of the
           artwork. Below 1100px (half-screen / Snap / tablet) it stays centred. */
        @media (min-width: 1100px) {
          .ilc-auth-shell { justify-content: flex-end; padding-right: 100px; }
        }
        @media (min-width: 1440px) {
          .ilc-auth-shell { padding-right: 150px; }
        }

        /* ------------------------------------------------------------
           Suppress native browser password icons so only the custom
           eye toggle button ever appears. Edge/Chromium inject their
           own reveal/clear icon inside <input type="password">, which
           sits in the same corner as the custom button and overlaps it
           — this was the actual cause of "two icons" on first click,
           not the React conditional rendering (which was already
           correct: exactly one of Eye/EyeOff renders at a time).
           ------------------------------------------------------------ */
        .ilc-auth-password-input::-ms-reveal,
        .ilc-auth-password-input::-ms-clear {
          display: none;
          width: 0;
          height: 0;
        }
        .ilc-auth-password-input::-webkit-credentials-auto-fill-button,
        .ilc-auth-password-input::-webkit-strong-password-auto-fill-button {
          visibility: hidden;
          display: none !important;
          pointer-events: none;
          position: absolute;
          right: 0;
        }

        @keyframes orbitSpin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        .orbit-ring {
          transform-origin: center;
          transform-box: fill-box;
          animation: orbitSpin 14s linear infinite;
        }

        @keyframes floatParticle {
          0%   { transform: translate(0, 0); opacity: 0; }
          10%  { opacity: 0.7; }
          50%  { transform: translate(var(--drift-x, 10px), -60px); opacity: 0.9; }
          90%  { opacity: 0.3; }
          100% { transform: translate(0, -90px); opacity: 0; }
        }
        .particle-float {
          opacity: 0;
          animation-name: floatParticle;
          animation-timing-function: ease-in-out;
          animation-iteration-count: infinite;
        }

        @media (prefers-reduced-motion: reduce) {
          .orbit-ring, .particle-float {
            animation: none !important;
          }
        }
      `}</style>
    </div>
  )
}

export default Auth

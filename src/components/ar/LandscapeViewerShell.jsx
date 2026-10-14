import React, { useCallback, useEffect, useState } from 'react'
import { RotateCw } from 'lucide-react'
import './LandscapeViewerShell.css'

/**
 * LandscapeViewerShell
 * ---------------------
 * Wraps ONLY the interactive 3D viewer (the full-screen overlay ARLab opens for a module). Nothing else in the app
 * uses it, so every normal page and the DSA / Computer Networks module listings stay in the usual vertical layout.
 *
 * On a phone / small touch device it asks for a landscape presentation in two steps:
 *   1. Orientation lock: tries Fullscreen + screen.orientation.lock('landscape') (supported by Chrome on Android;
 *      it needs the fullscreen state and a user gesture - opening the module is one). The lock is released and
 *      fullscreen exited when the viewer closes, so the rest of the site is never left locked.
 *   2. Fallback when the browser refuses or has no lock API (iOS Safari, desktop-mode browsers, some WebViews):
 *      the shell shows a short "Rotate your phone" hint while the phone is held upright, and the moment the phone
 *      is turned the viewer switches to the wide layout below. Nothing is rotated with CSS transforms, so touch,
 *      pointer and OrbitControls math in every viewer stay exact.
 *
 * Wide layout (class `ilc-landscape-phone`, a phone in landscape): the 3D canvas fills the whole screen and the
 * Explorer / controls become compact floating panels at the sides / bottom. The viewers already measure those
 * floating panels and re-frame the camera around the free area (see utils/crispText.js), so the model stays large,
 * centred and uncropped. Desktop and tablets are untouched: the class is only applied on small touch screens.
 */

const SMALL_TOUCH = '(pointer: coarse) and (max-width: 940px), (pointer: coarse) and (max-height: 520px)'

const isSmallTouch = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(SMALL_TOUCH).matches
const isPortrait = () => typeof window !== 'undefined' && window.innerHeight > window.innerWidth

export const LandscapeViewerShell = ({ children }) => {
  const [touch, setTouch] = useState(isSmallTouch)
  const [portrait, setPortrait] = useState(isPortrait)
  const [locked, setLocked] = useState(false)
  const [hintDismissed, setHintDismissed] = useState(false)

  useEffect(() => {
    const update = () => {
      setTouch(isSmallTouch())
      setPortrait(isPortrait())
    }
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
    }
  }, [])

  // Step 1: ask the browser for landscape while the viewer is open; always undo it on close.
  useEffect(() => {
    if (!isSmallTouch()) return undefined
    let cancelled = false
    let enteredFullscreen = false
    const orientation = typeof screen !== 'undefined' ? screen.orientation : null

    ;(async () => {
      try {
        if (!orientation || typeof orientation.lock !== 'function') return // unsupported -> fallback hint
        const root = document.documentElement
        if (!document.fullscreenElement && root.requestFullscreen) {
          await root.requestFullscreen()
          enteredFullscreen = true
        }
        await orientation.lock('landscape')
        if (!cancelled) setLocked(true)
      } catch {
        /* refused (no gesture, not allowed, desktop-mode browser): the rotate hint + wide layout take over */
        if (enteredFullscreen && document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
        enteredFullscreen = false
      }
    })()

    return () => {
      cancelled = true
      try {
        if (orientation && typeof orientation.unlock === 'function') orientation.unlock()
      } catch {
        /* nothing to release */
      }
      if (enteredFullscreen && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {})
    }
  }, [])

  const dismiss = useCallback(() => setHintDismissed(true), [])

  const wide = touch && !portrait // a phone held sideways (or locked to landscape)
  const showHint = touch && portrait && !locked && !hintDismissed

  return (
    <div className={`ilc-ar-shell${wide ? ' ilc-landscape-phone' : ''}${touch && portrait ? ' ilc-portrait-phone' : ''}`}>
      {children}
      {showHint && (
        <div className="ilc-rotate-hint" role="status">
          <RotateCw size={16} aria-hidden="true" />
          <span>Rotate your phone sideways for a bigger 3D view</span>
          <button type="button" onClick={dismiss} aria-label="Dismiss rotate hint">Got it</button>
        </div>
      )}
    </div>
  )
}

export default LandscapeViewerShell

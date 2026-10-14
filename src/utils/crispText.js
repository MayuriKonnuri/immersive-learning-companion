import * as THREE from 'three'

/**
 * crispText
 * ----------
 * Shared helpers for the canvas-texture text printed on 3D cards/cells
 * (Fibonacci, Factorial, Generic Recursion, DP Tabulation).
 *
 * Root cause these fix: every label used to be drawn on a canvas of a
 * FIXED pixel size (256 / 384 / 512 px wide) regardless of devicePixelRatio,
 * how many labels the scene holds, or how close the camera is. Zooming
 * into a card therefore magnified a low-resolution bitmap. Two parts:
 *
 *  1. Base resolution  - chosen from devicePixelRatio and a total-pixel
 *     budget (so a 177-node Fibonacci tree does not cost more GPU memory
 *     than a 16-node factorial chain).
 *  2. Resolution LOD   - a throttled pass re-renders ONLY the labels that
 *     are currently large on screen at a higher resolution (up to 2048 px),
 *     and drops them back when the camera moves away. Memory stays bounded
 *     because only a handful of cards can be that close at once.
 *
 * Drawing code keeps its original "logical" coordinates; sizeCanvas applies
 * a context scale so none of the font/layout numbers had to change.
 */

const MAX_BASE_PX = 1024 // base width ceiling on 2x displays
const MAX_BASE_PX_1X = 768 // base width ceiling on 1x displays
const MIN_BASE_PX = 384 // never go below the previous fixed size
const TOTAL_PIXEL_BUDGET = 12e6 // base pixels shared by all labels in a scene
const LOD_TIERS = [1024, 1536, 2048] // on-demand higher resolutions
const LOD_MAX_PX = 2048

let maxAnisotropy = 4
let maxTextureSize = 4096

/** Call once after creating a renderer (reads GPU limits). */
export function initTextQuality(renderer) {
  try {
    maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 4)
    maxTextureSize = renderer.capabilities.maxTextureSize || 4096
  } catch {
    /* keep defaults */
  }
}

export const getPixelRatio = () => Math.min(window.devicePixelRatio || 1, 2)

/** Base texture width (px) for one label when `count` labels share the scene. */
export function baseTextureWidth(count, aspect = 1.8, minPx = MIN_BASE_PX) {
  const ceiling = getPixelRatio() >= 2 ? MAX_BASE_PX : MAX_BASE_PX_1X
  const byBudget = Math.floor(Math.sqrt((TOTAL_PIXEL_BUDGET * aspect) / Math.max(count, 1)))
  return THREE.MathUtils.clamp(byBudget, minPx, ceiling)
}

/**
 * Creates a canvas of `texW` physical pixels whose 2D context is scaled so
 * callers keep drawing in the logical `logicalW` x `logicalH` space.
 */
export function createScaledCanvas(logicalW, logicalH, texW) {
  const scale = texW / logicalW
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(texW)
  canvas.height = Math.max(1, Math.round(logicalH * scale))
  const ctx = canvas.getContext('2d')
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  return { canvas, ctx, scale }
}

/** Wraps a finished canvas in a CanvasTexture with sharp filtering. */
export function finishTextTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas)
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.anisotropy = maxAnisotropy
  return texture
}

/**
 * The rounded card's front face sits at depth/2 + bevelThickness (0.03). The
 * label plane used to be placed at exactly that depth, so the two coplanar
 * surfaces z-fought: parts of the text flickered/ghosted depending on camera
 * angle and node position. Lifting the label a hair off the face (plus a
 * polygon offset for grazing angles / distant cards) removes it.
 */
export const LABEL_SURFACE_Z = 0.03 + 0.02

/** Basic material for a text plane; not tone-mapped so white stays white. */
export function textPlaneMaterialProps() {
  return {
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  }
}

const _frustum = new THREE.Frustum()
const _projView = new THREE.Matrix4()
const _pos = new THREE.Vector3()
const _sphere = new THREE.Sphere()

/**
 * Chooses a texture width for one label from how big it is on screen.
 * Hysteresis (upgrade >110%, downgrade <55%) prevents flip-flopping.
 */
function pickWidth(currentW, neededPx, baseW) {
  const cap = Math.min(LOD_MAX_PX, maxTextureSize)
  if (neededPx > currentW * 1.1) {
    const tier = LOD_TIERS.find((t) => t >= neededPx && t <= cap) || cap
    return Math.max(tier, baseW)
  }
  if (currentW > baseW && neededPx < currentW * 0.55) {
    const tier = LOD_TIERS.find((t) => t >= neededPx && t < currentW)
    return tier && tier > baseW ? tier : baseW
  }
  return currentW
}

/**
 * Re-renders labels at the resolution their on-screen size needs.
 * `items` is an iterable of THREE.Object3D whose userData.texW is the
 * current texture width and whose label world width is given by
 * `labelWorldWidth(item)`. `rebuild(item, newTexW)` must swap in a new
 * texture (disposing the old one) and set item.userData.texW.
 * Returns how many labels were rebuilt this pass.
 */
export function updateLabelResolution({
  camera,
  renderer,
  items,
  fovDeg,
  baseW,
  labelWorldWidth,
  rebuild,
  maxRebuilds = 6,
}) {
  camera.updateMatrixWorld()
  _projView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  _frustum.setFromProjectionMatrix(_projView)
  const heightPx = renderer.domElement.clientHeight * renderer.getPixelRatio()
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(fovDeg / 2))
  let rebuilt = 0
  for (const item of items) {
    if (rebuilt >= maxRebuilds) break
    if (!item.visible) continue
    const w = labelWorldWidth(item)
    item.getWorldPosition(_pos)
    _sphere.set(_pos, w * 0.75)
    if (!_frustum.intersectsSphere(_sphere)) continue
    const dist = Math.max(camera.position.distanceTo(_pos), 0.01)
    const neededPx = (w * heightPx) / (2 * dist * tanHalf)
    const current = item.userData.texW || baseW
    const next = pickWidth(current, neededPx, baseW)
    if (next !== current) {
      rebuild(item, next)
      rebuilt += 1
    }
  }
  return rebuilt
}

/**
 * Drag-vs-tap helper for pointer selection: OrbitControls owns drags, so a
 * node should only be selected on a genuine tap/click, not when a rotate or
 * pan gesture happens to start on top of it (important with touch).
 */
export const TAP_MOVE_TOLERANCE_PX = 6

/* ------------------------------------------------------------------------ */
/* Sprite labels + shared OrbitControls setup (used by every AR Lab viewer)  */
/* ------------------------------------------------------------------------ */

const SPRITE_MAX_PX = 1024 // keep one label strip below ~1k px wide

/**
 * Sizes a sprite-label canvas for sharp rendering: the canvas gets
 * ceil(DPR * 1.5) (2x-3x) physical pixels per logical pixel, capped so one
 * label never exceeds ~1k px wide, and the context is pre-scaled so callers
 * keep drawing in the original logical coordinates.
 * Must be called right after the canvas is sized (resizing resets the context).
 */
export function setupSpriteCanvas(canvas, ctx, logicalW, logicalH) {
  const wanted = THREE.MathUtils.clamp(Math.ceil(getPixelRatio() * 1.5), 2, 3)
  const scale = Math.max(1, Math.min(wanted, SPRITE_MAX_PX / Math.max(logicalW, 1)))
  canvas.width = Math.max(1, Math.ceil(logicalW * scale))
  canvas.height = Math.max(1, Math.ceil(logicalH * scale))
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  return scale
}

/**
 * Adds the labelled "Move" toggle button to a viewer's canvas container.
 * ON: left-drag / one finger pans; OFF: left-drag rotates again. Right-drag,
 * Shift+drag, arrow keys and two-finger pan keep working in both states.
 * Used by configureOrbitControls and by viewers that configure OrbitControls
 * themselves (Generic Recursion, DP, Fibonacci, Factorial).
 */
export function addMoveModeToggle(controls, domElement) {
  const host = domElement.parentElement
  let moveBtn = null
  if (host) {
    if (window.getComputedStyle(host).position === 'static') host.style.position = 'relative'
    moveBtn = document.createElement('button')
    moveBtn.type = 'button'
    moveBtn.setAttribute('aria-pressed', 'false')
    moveBtn.title = 'Move mode: drag to slide the 3D view up, down, left or right. Turn it off to rotate again.'
    moveBtn.textContent = '\u2725 Move'
    const paint = (on) => {
      moveBtn.style.cssText =
        'position:absolute;left:12px;bottom:12px;z-index:30;display:inline-flex;align-items:center;gap:6px;' +
        'padding:8px 14px;min-height:36px;border-radius:999px;font:600 12px/1 system-ui,sans-serif;cursor:pointer;' +
        'backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);touch-action:manipulation;' +
        (on
          ? 'background:rgba(217,70,239,0.85);color:#fff;border:1px solid rgba(255,255,255,0.5);'
          : 'background:rgba(23,15,36,0.85);color:#fdf4ff;border:1px solid rgba(255,255,255,0.18);')
    }
    let moveOn = false
    paint(false)
    moveBtn.addEventListener('click', () => {
      moveOn = !moveOn
      controls.mouseButtons.LEFT = moveOn ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE
      controls.touches.ONE = moveOn ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE
      moveBtn.setAttribute('aria-pressed', String(moveOn))
      moveBtn.textContent = moveOn ? '\u2725 Move: ON' : '\u2725 Move'
      paint(moveOn)
    })
    host.appendChild(moveBtn)
  }
  const prevDispose = controls.dispose.bind(controls)
  controls.dispose = () => {
    if (moveBtn && moveBtn.parentElement) moveBtn.parentElement.removeChild(moveBtn)
    prevDispose()
  }
}

/**
 * Consistent mouse/touch/keyboard behaviour for an OrbitControls instance:
 *   mouse: left-drag rotate, right-drag (or Shift+left-drag) pan, wheel zoom
 *   touch: one finger rotate, two fingers pinch-zoom + pan
 *   keys : arrow keys pan while the canvas has focus (the canvas is focusable
 *          and takes focus on click/hover, so arrow keys inside the code
 *          editor / value inputs are never hijacked)
 * OrbitControls already sets touch-action:none on the canvas, so gestures on
 * the canvas never scroll the page while UI panels around it still scroll.
 * Also suppresses the browser context menu so right-drag pan works cleanly,
 * and keeps a back-reference (camera.userData.controls) so the shared
 * framing helpers below can re-fit without every viewer passing it in.
 */
export function configureOrbitControls(controls, domElement) {
  controls.enablePan = true
  controls.enableZoom = true
  controls.enableRotate = true
  controls.screenSpacePanning = true
  controls.keyPanSpeed = 20
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }
  if (controls.object) controls.object.userData.controls = controls
  // Remember that the user took the camera: automatic re-framing then leaves it alone.
  controls.addEventListener('start', () => {
    if (controls.object) controls.object.userData.userMoved = true
  })

  domElement.tabIndex = 0
  domElement.style.outline = 'none'
  domElement.style.display = 'block' // an inline canvas leaves a baseline gap that skews centring
  controls.listenToKeyEvents(domElement)
  const focusCanvas = () => {
    try {
      domElement.focus({ preventScroll: true })
    } catch {
      /* focus is best-effort */
    }
  }
  const onPointerEnter = () => {
    const a = document.activeElement
    if (!a || a === document.body || a === document.documentElement) focusCanvas()
  }
  const onContextMenu = (event) => event.preventDefault()
  domElement.addEventListener('pointerdown', focusCanvas)
  domElement.addEventListener('pointerenter', onPointerEnter)
  domElement.addEventListener('contextmenu', onContextMenu)
  addMoveModeToggle(controls, domElement)
  const originalDispose = controls.dispose.bind(controls)
  controls.dispose = () => {
    domElement.removeEventListener('pointerdown', focusCanvas)
    domElement.removeEventListener('pointerenter', onPointerEnter)
    domElement.removeEventListener('contextmenu', onContextMenu)
    originalDispose()
  }
}

/* ------------------------------------------------------------------------ */
/* Responsive camera framing helpers                                         */
/* ------------------------------------------------------------------------ */

const FIT_REF_ASPECT = 1.5 // aspect the original camera positions were tuned for
const FIT_MAX_FACTOR = 3.6
const FIT_VERTICAL_OCCUPANCY = 0.82 // share of the canvas height the tuned framing fills
/** At or below this window width the Explorer / explanation / toolbar panels
 *  are treated as obstructions. Above it (full desktop) nothing changes. */
export const TABLET_MAX_PX = 1100

/**
 * Measures the part of a viewer's canvas that is NOT covered by its floating
 * panels (Explorer sidebar, explanation sheet, toolbar, code panel ...), by
 * reading the real on-screen rectangles of the wrapper's absolutely-positioned
 * children - not by guessing from the window width.
 *   - narrow pills (back button) and top toasts are ignored,
 *   - panels centred horizontally or spanning >= 60% of the width are
 *     bottom/top sheets, anything else is a left/right side panel,
 *   - the free rectangle is never allowed to collapse below a usable size.
 * Returns pixel coordinates relative to the canvas container.
 */
export function measureFreeRect(container) {
  const w = container.clientWidth
  const h = container.clientHeight
  const full = { w, h, left: 0, right: w, top: 0, bottom: h, freeW: w, freeH: h, cx: w / 2, cy: h / 2 }
  if (!w || !h || window.innerWidth > TABLET_MAX_PX) return full
  const wrapper = container.parentElement
  if (!wrapper) return full
  const cb = container.getBoundingClientRect()
  let { left, right, top, bottom } = full
  for (const el of wrapper.children) {
    if (el === container) continue
    const cs = window.getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.pointerEvents === 'none') continue
    if (cs.position !== 'absolute' && cs.position !== 'fixed') continue
    const r = el.getBoundingClientRect()
    if (r.width <= 0 || r.height <= 0) continue
    const rl = r.left - cb.left
    const rr = r.right - cb.left
    const rt = r.top - cb.top
    const rb = r.bottom - cb.top
    if (rr <= 0 || rl >= w || rb <= 0 || rt >= h) continue
    if (r.width < 200 && r.height < 64) continue // back button / small pills
    const midX = (rl + rr) / 2
    const midY = (rt + rb) / 2
    // Short non-central strips (top toasts, a collapsed side panel's header) cannot hide the scene.
    if (r.height < 64 && r.width < w * 0.6 && Math.abs(midX - w / 2) >= w * 0.15) continue
    if (Math.abs(midX - w / 2) < w * 0.15 || r.width >= w * 0.6) {
      if (midY > h / 2) bottom = Math.min(bottom, rt)
      else top = Math.max(top, rb)
    } else if (midX > w / 2) {
      right = Math.min(right, rl)
    } else {
      left = Math.max(left, rr)
    }
  }
  const minW = Math.min(w, Math.max(220, w * 0.4))
  const minH = Math.min(h, Math.max(150, h * 0.3))
  if (right - left < minW) {
    const c = (left + right) / 2
    left = THREE.MathUtils.clamp(c - minW / 2, 0, w - minW)
    right = left + minW
  }
  if (bottom - top < minH) {
    const c = (top + bottom) / 2
    top = THREE.MathUtils.clamp(c - minH / 2, 0, h - minH)
    bottom = top + minH
  }
  return { w, h, left, right, top, bottom, freeW: right - left, freeH: bottom - top, cx: (left + right) / 2, cy: (top + bottom) / 2 }
}

/** Compact string used to detect that the free area changed. */
export function freeRectKey(f) {
  return [f.w, f.h, f.left, f.right, f.top, f.bottom].map((n) => Math.round(n)).join('x')
}

function fitFactorFor(free, bias) {
  const widthFactor = (FIT_REF_ASPECT * bias * free.h) / Math.max(free.freeW, 1)
  const heightFactor = (FIT_VERTICAL_OCCUPANCY * free.h) / Math.max(free.freeH, 1)
  return THREE.MathUtils.clamp(Math.max(widthFactor, heightFactor), 1, FIT_MAX_FACTOR)
}

function applyAspectFit(camera, controls) {
  if (!controls || camera.userData.selfFraming) return
  const free =
    camera.userData.free || { w: camera.aspect, h: 1, freeW: camera.aspect, freeH: 1 }
  const factor = fitFactorFor(free, camera.userData.widthBias || 1)
  const previous = camera.userData.fitFactor || 1
  if (Math.abs(factor - previous) < 0.01) return
  const k = factor / previous
  camera.position.sub(controls.target).multiplyScalar(k).add(controls.target)
  controls.minDistance *= k
  controls.maxDistance *= k
  camera.userData.fitFactor = factor
}

/**
 * Keeps a scene that was framed for a landscape viewport fully visible in the
 * AVAILABLE area (canvas minus floating panels) by dollying the camera back in
 * proportion to how cramped that area is. Applied as a RATIO, so a user's own
 * zoom/pan survives, and min/max zoom limits scale with it.
 * Call from the resize handler; updateSafeViewOffset re-applies it whenever a
 * panel opens/closes.
 */
export function fitCameraToAspect(camera, controls, widthBias = 1) {
  camera.userData.widthBias = widthBias
  if (controls) camera.userData.controls = controls
  applyAspectFit(camera, controls || camera.userData.controls)
}

/** A viewer's default/reset camera position, scaled by the current aspect fit. */
export function aspectFitPosition(camera, position, target) {
  const k = camera.userData.fitFactor || 1
  return position.clone().sub(target).multiplyScalar(k).add(target)
}

/**
 * Centres the scene in the part of the canvas that is actually visible.
 * It measures the free rectangle (measureFreeRect), re-fits the camera
 * distance to it (applyAspectFit), and shifts the projection window so the
 * orbit target projects to the middle of that rectangle - horizontally AND
 * vertically, so a right-hand Explorer, a bottom sheet or a toolbar no longer
 * hide the scene. Cheap enough to call every frame: it re-measures at most
 * every 250 ms and touches the camera only when the free area changed.
 * `camera.userData.onAvailChange(free)` (optional) lets a viewer with its own
 * framing (Stack) re-fit when that happens. Does nothing above TABLET_MAX_PX.
 */
export function updateSafeViewOffset(camera, container, force = false) {
  const state = camera.userData
  const now = performance.now()
  if (!force && now - (state.safeCheckedAt || 0) < 250) return
  state.safeCheckedAt = now
  const w = container.clientWidth
  const h = container.clientHeight
  if (!w || !h) return
  const free = measureFreeRect(container)
  const key = freeRectKey(free)
  if (state.safeKey === key && !force) return
  state.safeKey = key
  state.free = free
  applyAspectFit(camera, state.controls)
  const dx = state.verticalOnly ? 0 : Math.round(w / 2 - free.cx)
  const dy = Math.round(h / 2 - free.cy)
  if (dx !== 0 || dy !== 0) camera.setViewOffset(w, h, dx, dy, w, h)
  else camera.clearViewOffset()
  if (typeof state.onAvailChange === 'function') state.onAvailChange(free)
}

/**
 * Smallest camera distance (along `dir` from `target`) at which every point in
 * `points` projects inside the free rectangle of a canvas that is `canvasH`
 * px tall, with a vertical FOV of `fovDeg`. The view offset (see
 * updateSafeViewOffset) places the orbit target at the free rectangle's
 * centre, so each point must stay within +-freeW/2 and +-freeH/2 of it.
 * This is a real perspective projection of the actual geometry (the near edge
 * of a wide base is closer, hence bigger, than its centre), solved by
 * iterating d <- d * worstRatio, which converges in a few steps.
 * Pure maths (plain {x,y,z} objects), no THREE dependency.
 */
export function fitDistanceForPoints(points, target, dir, startDistance, freeW, freeH, canvasH, fovDeg, margin = 0.94) {
  const tanV = Math.tan((fovDeg * Math.PI) / 360)
  const fwd = { x: -dir.x, y: -dir.y, z: -dir.z }
  // right = fwd x worldUp, up = right x fwd
  let rx = fwd.y * 0 - fwd.z * 1
  let ry = fwd.z * 0 - fwd.x * 0
  let rz = fwd.x * 1 - fwd.y * 0
  const rl = Math.hypot(rx, ry, rz) || 1
  rx /= rl; ry /= rl; rz /= rl
  const ux = ry * fwd.z - rz * fwd.y
  const uy = rz * fwd.x - rx * fwd.z
  const uz = rx * fwd.y - ry * fwd.x
  const halfW = (freeW / 2) * margin
  const halfH = (freeH / 2) * margin
  // worst ratio (extent / allowed extent) over all points at camera distance d; <= 1 means it fits
  const worstAt = (d) => {
    const cx = target.x + dir.x * d
    const cy = target.y + dir.y * d
    const cz = target.z + dir.z * d
    let worst = 0
    for (const p of points) {
      const vx = p.x - cx
      const vy = p.y - cy
      const vz = p.z - cz
      const depth = vx * fwd.x + vy * fwd.y + vz * fwd.z
      if (depth <= 0.05) return Infinity // a point at/behind the camera never fits
      const k = canvasH / 2 / (tanV * depth) // px per world unit at this depth
      const px = Math.abs(vx * rx + vy * ry + vz * rz) * k
      const py = Math.abs(vx * ux + vy * uy + vz * uz) * k
      worst = Math.max(worst, px / halfW, py / halfH)
    }
    return worst
  }
  let lo = Math.max(startDistance, 0.5)
  if (worstAt(lo) <= 1) return lo // already fits: keep the caller's (larger) framing
  let hi = lo * 1.5
  for (let i = 0; i < 24 && worstAt(hi) > 1; i++) hi *= 1.5
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2
    if (worstAt(mid) > 1) lo = mid
    else hi = mid
  }
  return hi
}

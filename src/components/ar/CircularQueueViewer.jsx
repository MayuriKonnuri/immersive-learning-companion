import React, { useEffect, useRef, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import {
  initTextQuality,
  getPixelRatio,
  finishTextTexture,
  setupSpriteCanvas,
  configureOrbitControls,
  updateSafeViewOffset,
  fitDistanceForPoints,
} from '../../utils/crispText'
import {
  ArrowLeft,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  ArrowRightToLine,
  ArrowLeftFromLine,
  Eye,
  BookOpen,
  XCircle,
  CheckCircle2,
  RefreshCw,
  Minus,
  Plus,
  Sparkles,
} from 'lucide-react'
import { useModuleProgress } from '../../hooks/useModuleProgress'
import {
  MIN_CIRCULAR_QUEUE_CAPACITY,
  MAX_CIRCULAR_QUEUE_CAPACITY,
  DEFAULT_CIRCULAR_QUEUE_CAPACITY,
  CIRCULAR_QUEUE_SUMMARY,
  TOPIC_INFO,
  getCircularQueueExplorerCopy,
} from '../../data/circularQueueData'
import './CircularQueueViewer.css'

// ---------------------------------------------------------------------
// Scene geometry — plain numbers, kept together the same way
// queueData's/stackData's constants are, so the whole layout can be
// re-tuned in one place. A Circular Queue's defining trait is that its
// slots are FIXED positions arranged in a closed ring (same "nodes on a
// flat circle" convention RingTopologyViewer uses) — nothing ever
// shifts position; only which slots are occupied, and where FRONT/REAR
// point, ever changes.
//
// Unlike Stack/Queue, EVERY slot's angle depends on the current
// capacity (the step between slots is 2π / capacity), so — unlike
// those two modules, where only the container grew around an anchored
// first slot — resizing a Circular Queue necessarily moves every slot
// at once. See handleCapacityChange for how that's handled safely.
// ---------------------------------------------------------------------
// Ring radius grows with capacity so the arc-length between adjacent
// slots stays roughly constant instead of slots crowding together —
// tuned so the DEFAULT capacity reproduces the exact radius (3.3) the
// original fixed-size design used, so nothing about the familiar
// default view changes, only how it adapts above/below that size.
const RING_RADIUS_PER_SLOT = 3.3 / DEFAULT_CIRCULAR_QUEUE_CAPACITY
const RING_RADIUS_MIN = 2.1
const SLOT_ANGLE_OFFSET = -Math.PI / 2 // slot 0 sits at the top of the ring

const BLOCK_SIZE = 1.05
const BLOCK_HEIGHT = 0.6
const BASE_Y = -0.5
const BLOCK_CENTER_Y = BASE_Y + BLOCK_HEIGHT / 2 + 0.5
const SOCKET_Y = BASE_Y + 0.32
const BASE_THICKNESS = 0.16
// The base plate closely frames the ring rather than reading as a
// separate platform — deliberately small margin so the queue
// positions stay the visual focus per the "1. elements, 2. indicators,
// 3. circular track, 4. decorative glow" hierarchy. There is
// deliberately no enclosing chamber shape (no dome, disk, or
// cylinder) — see the "track ring" built alongside the sockets below
// for how the circular structure is communicated instead.
const BASE_MARGIN = 0.6 // extra radius beyond the ring for the base plate
const TRACK_RING_MARGIN = 0.22 // how far outside the slot ring the outer guide-rail sits

// Visual-only vertical spacing: value label, then REAR, then FRONT,
// each in their own band so no two sprites' bounding boxes ever touch,
// even when FRONT and REAR point at the same slot. Kept low and close
// to the elements themselves (rather than floating high above) so
// each indicator's arrow visibly anchors to the position it's naming.
const VALUE_LABEL_WORLD_Y = BLOCK_CENTER_Y + BLOCK_HEIGHT / 2 + 0.5
const REAR_INDICATOR_Y = VALUE_LABEL_WORLD_Y + 0.55
const FRONT_INDICATOR_Y = REAR_INDICATOR_Y + 0.55

const ENQUEUE_DURATION_MS = 520
const DEQUEUE_EXIT_DURATION_MS = 480
const PULSE_MS = 900
const WRAP_PULSE_MS = 1100
const INDICATOR_LERP = 0.12

// Same ~three-quarter, mostly-top-down viewing angle the original
// fixed camera used (derived from its old position/target), kept as a
// direction so distance can scale with capacity instead of being fixed.
const CAMERA_DIR = new THREE.Vector3(0.4, 6.5, 9.6).normalize()
const CAMERA_FOV_DEG = 45
const CAMERA_VERTICAL_HALF_FOV_RAD = THREE.MathUtils.degToRad(CAMERA_FOV_DEG / 2)
const FRAMING_MARGIN = 1.16 // >1 leaves breathing room beyond an exact "just fits" frame
// Extra clearance folded into the LEFT framing bound (not the physical
// geometry) so the empty-state callout, which sits just left of the
// ring, is never cropped by the default camera framing.
const CALLOUT_CLEARANCE = 1.9
// The right-side Circular Queue Explorer panel is a fixed-width overlay
// (350px + 16px offset, see CircularQueueViewer.css) — this is how much
// canvas width it reserves, used to nudge the camera target so the ring
// centers in the space the student can actually see it in.
const SIDEBAR_RESERVED_PX = 390

const BLOCK_COLORS = [0xa21caf, 0xd97706] // alternate magenta / marigold, same convention as QueueViewer
const BASE_EMISSIVE = 0.22
const PEEK_EMISSIVE = 1.6
const FRONT_COLOR = 0xf59e0b
const REAR_COLOR = 0xd946ef

const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3)

/** Ring radius for a given capacity — see the comment on
 *  RING_RADIUS_PER_SLOT above for why this reproduces the exact
 *  original radius at the default capacity. */
function ringRadiusFor(capacity) {
  return Math.max(RING_RADIUS_MIN, capacity * RING_RADIUS_PER_SLOT)
}

function slotAngleStepFor(capacity) {
  return (Math.PI * 2) / capacity
}

/** The fixed (x, 0, z) position of a given slot index on the ring, for
 *  the given capacity — slots never move WITHIN a given capacity, but
 *  the whole ring's radius and angle step are a function of it. */
function slotPosition(index, capacity) {
  const angle = SLOT_ANGLE_OFFSET + index * slotAngleStepFor(capacity)
  const r = ringRadiusFor(capacity)
  return new THREE.Vector3(Math.cos(angle) * r, 0, Math.sin(angle) * r)
}

/** Position for a *continuous* step value (can be fractional, and can
 *  exceed capacity) — this is what lets the FRONT/REAR indicators glide
 *  forward around the ring, including smoothly animating straight
 *  through the wrap from the last slot back to slot 0, instead of
 *  jumping. */
function positionForStep(step, capacity) {
  const angle = SLOT_ANGLE_OFFSET + step * slotAngleStepFor(capacity)
  const r = ringRadiusFor(capacity)
  return new THREE.Vector3(Math.cos(angle) * r, 0, Math.sin(angle) * r)
}

/** Camera position + OrbitControls target that fits the ENTIRE ring —
 *  base plate, sockets, track rings, and the FRONT/REAR
 *  indicators above it — inside the visible viewport, for the given
 *  capacity and aspect ratio. Same "fit object to frustum" approach
 *  Stack/QueueViewer's computeFraming use: the ring is rotationally
 *  symmetric like Stack's chamber, so its horizontal footprint is a
 *  single radius rather than Queue's asymmetric left/right lane ends —
 *  but it reuses Queue's target-shift technique (see the comment
 *  there) to keep the ring clear of the right-side Explorer panel and
 *  to guarantee the left-side empty-state callout is never cropped. */
function computeFraming(capacity, aspect = 16 / 9, viewportWidthPx = 1600) {
  const topY = FRONT_INDICATOR_Y + 0.35
  const bottomY = BASE_Y - BASE_THICKNESS
  const halfHeight = (topY - bottomY) / 2
  const centerY = (topY + bottomY) / 2

  const structRadius = ringRadiusFor(capacity) + BASE_MARGIN
  const leftReach0 = structRadius + CALLOUT_CLEARANCE
  const rightReach0 = structRadius

  const horizontalHalfFovRad = Math.atan(Math.tan(CAMERA_VERTICAL_HALF_FOV_RAD) * aspect)
  // The Explorer is a RIGHT-hand panel only above the 768px CSS breakpoint; below it
  // it is a bottom sheet (handled by updateSafeViewOffset), so reserving 390px of
  // width there pushed the whole scene sideways on tablets/phones.
  const sidebarFraction =
    typeof window !== 'undefined' && window.innerWidth <= 768
      ? 0
      : THREE.MathUtils.clamp(SIDEBAR_RESERVED_PX / viewportWidthPx, 0, 0.4)
  const shift = Math.max(leftReach0, rightReach0) * sidebarFraction

  const leftReach = leftReach0 + shift
  const rightReach = Math.max(rightReach0 - shift, 0)
  const distanceForLength = Math.max(leftReach, rightReach) / Math.tan(horizontalHalfFovRad)
  const distanceForHeight = halfHeight / Math.tan(CAMERA_VERTICAL_HALF_FOV_RAD)
  const distance = THREE.MathUtils.clamp(Math.max(distanceForHeight, distanceForLength) * FRAMING_MARGIN, 4.2, 40)

  const target = new THREE.Vector3(shift, centerY, 0)
  let finalDistance = distance
  if (sidebarFraction === 0) {
    // Narrow (stacked) layout: the canvas is the whole free area. The closed form above
    // only knows the object's HEIGHT; a ring seen obliquely also reaches up/down by its
    // radius, and its near edge is magnified by perspective. Project the real ring
    // (base plate circle, indicator on top, empty-state callout on the left) and back
    // the camera off until every point is inside the canvas.
    const pts = [
      { x: 0, y: topY, z: 0 },
      { x: -leftReach0, y: centerY, z: 0 },
    ]
    for (let k = 0; k < 48; k++) {
      const a = (2 * Math.PI * k) / 48
      pts.push({ x: structRadius * Math.cos(a), y: bottomY, z: structRadius * Math.sin(a) })
      pts.push({ x: structRadius * Math.cos(a), y: BASE_Y, z: structRadius * Math.sin(a) })
    }
    finalDistance = Math.min(
      fitDistanceForPoints(pts, target, CAMERA_DIR, distance, aspect, 1, 1, CAMERA_FOV_DEG),
      90
    )
  }
  const position = target.clone().addScaledVector(CAMERA_DIR, finalDistance)
  return { target, position }
}

/** Disposes geometries/materials/textures for an object and everything
 *  under it, without touching THREE.Sprite's internally-shared plane
 *  geometry (every Sprite in the app shares one geometry instance, so
 *  disposing it here would force every other label to re-upload). */
function disposeObject3D(root) {
  root.traverse((child) => {
    if ((child.isMesh || child.isLine || child.isLineSegments) && child.geometry) {
      child.geometry.dispose()
    }
    if (child.material) {
      const materials = Array.isArray(child.material) ? child.material : [child.material]
      materials.forEach((m) => {
        if (m.map) m.map.dispose()
        m.dispose()
      })
    }
  })
}

/** Small floating text label drawn onto a canvas texture — same
 *  approach StackViewer/QueueViewer use for their labels. Sprites
 *  always face the camera. */
function makeTextSprite(text, { color = '#fdf4ff', scale = 1, bg = 'rgba(23, 15, 36, 0.82)', border = 'rgba(217, 70, 239, 0.55)' } = {}) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const fontSize = 46
  ctx.font = `700 ${fontSize}px 'Segoe UI', sans-serif`
  const textWidth = ctx.measureText(text).width
  const logicalW = textWidth + 48
  const logicalH = fontSize + 32
  setupSpriteCanvas(canvas, ctx, logicalW, logicalH)

  ctx.font = `700 ${fontSize}px 'Segoe UI', sans-serif`
  ctx.fillStyle = bg
  ctx.strokeStyle = border
  ctx.lineWidth = 3
  const r = 14
  ctx.beginPath()
  ctx.roundRect(2, 2, logicalW - 4, logicalH - 4, r)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, logicalW / 2, logicalH / 2 + 2)

  const texture = finishTextTexture(canvas)
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false })
  const sprite = new THREE.Sprite(material)
  const aspect = logicalW / logicalH
  const height = 0.4 * scale
  sprite.scale.set(height * aspect, height, 1)
  return sprite
}

/** Builds one queue element: a cube with its value label floating just
 *  above it — colored by which physical slot it landed in rather than
 *  by insertion order, so the color pattern visually reinforces "slots
 *  are fixed, values pass through them" rather than "colors travel
 *  with the value". */
function createBlockMesh(value, slotIndex) {
  const geometry = new THREE.BoxGeometry(BLOCK_SIZE, BLOCK_HEIGHT, BLOCK_SIZE)
  const material = new THREE.MeshStandardMaterial({
    color: BLOCK_COLORS[slotIndex % BLOCK_COLORS.length],
    metalness: 0.32,
    roughness: 0.38,
    emissive: 0x4c0519,
    emissiveIntensity: BASE_EMISSIVE,
    transparent: true,
    opacity: 1,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.userData.value = value

  const label = makeTextSprite(String(value))
  label.position.set(0, BLOCK_HEIGHT / 2 + 0.5, 0)
  mesh.add(label)

  return mesh
}

/** FRONT/REAR indicator: a small glowing arrow pointing straight down
 *  at the relevant queue position, with a label above it — the same
 *  "arrow anchors the label to an actual position" convention
 *  Stack/QueueViewer's indicators use, so a label is never just
 *  floating in empty space above the model. Positioned each frame in
 *  the animation loop (see positionForStep), gliding smoothly around
 *  the ring — including through the wrap — rather than jumping. */
function makeRingIndicatorGroup(label, color, textColor) {
  const group = new THREE.Group()

  const arrow = new THREE.Mesh(
    new THREE.ConeGeometry(0.09, 0.22, 16),
    new THREE.MeshStandardMaterial({
      color,
      metalness: 0.6,
      roughness: 0.25,
      emissive: color,
      emissiveIntensity: 0.7,
    })
  )
  arrow.rotation.x = Math.PI
  arrow.position.set(0, -0.06, 0)
  group.add(arrow)

  const sprite = makeTextSprite(label, { color: textColor, scale: 0.7 })
  sprite.position.set(0, 0.32, 0)
  group.add(sprite)

  return group
}

/** Builds the dim "socket" ring marking a slot's fixed position on the
 *  base, always visible whether the slot is occupied or not — the
 *  visual equivalent of the array index existing even when its value is
 *  null. A small index label sits just outside it. */
function createSocket(index, capacity) {
  const group = new THREE.Group()
  const pos = slotPosition(index, capacity)
  group.position.set(pos.x, SOCKET_Y, pos.z)

  const ringGeometry = new THREE.TorusGeometry(BLOCK_SIZE * 0.62, 0.03, 10, 28)
  const ringMaterial = new THREE.MeshStandardMaterial({
    color: 0x8b5cf6,
    emissive: 0x8b5cf6,
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 0.55,
  })
  const ring = new THREE.Mesh(ringGeometry, ringMaterial)
  ring.rotation.x = Math.PI / 2
  group.add(ring)

  const label = makeTextSprite(String(index), { color: '#c4b5fd', scale: 0.6 })
  const labelDir = pos.clone().normalize()
  label.position.set(labelDir.x * 0.95, 0.1, labelDir.z * 0.95)
  group.add(label)

  return group
}

/**
 * CircularQueueViewer
 * ---------------------
 * The third DSA module: a real 3D Circular Queue — capacity fixed
 * slots arranged in a closed ring, built with the same Three.js
 * architecture as StackViewer/QueueViewer (scene/camera/renderer/
 * OrbitControls set up directly in this component, geometry constants
 * kept at the top of this file, pure content/copy kept in
 * ../../data/circularQueueData.js) so it feels like part of the same
 * product.
 *
 * The core difference from QueueViewer: slot positions never move
 * *while capacity stays the same*. `slots` (a fixed-length array,
 * index = physical position, value = element or null) is the single
 * source of truth, alongside `front`, `rear`, and `size` — the
 * textbook circular-queue state, not a plain array that happens to be
 * drawn in a circle. Enqueue writes into `slots[rear]` then advances
 * `rear = (rear + 1) % capacity`; Dequeue clears `slots[front]` then
 * advances `front` the same way. Neither operation ever shifts any
 * other slot — that's what lets a freed slot near the "start" get
 * reused once REAR wraps back around to it, exactly the behavior
 * Simple Queue cannot do.
 *
 * Around that unchanged core, this adds a student-configurable
 * `capacity` — the one new wrinkle a *circular* structure has that
 * Stack/Queue don't: because every slot's angle is 2π / capacity,
 * resizing necessarily moves every slot at once, including any that
 * are currently occupied and possibly mid-wraparound (front/rear
 * pointers don't have to start at 0). Repositioning arbitrary occupied
 * slots into a differently-sized ring is exactly the kind of implicit
 * data-shuffling the rest of this app goes out of its way to avoid, so
 * — deliberately, not as an oversight — resizing here is only allowed
 * while the queue is completely empty (see handleCapacityChange).
 */
export const CircularQueueViewer = ({ onBack }) => {
  const containerRef = useRef(null)
  const sceneRef = useRef(null)
  const cameraRef = useRef(null)
  const rendererRef = useRef(null)
  const controlsRef = useRef(null)
  const rafRef = useRef(null)
  const resizeObserverRef = useRef(null)

  const ringGroupRef = useRef(null) // base + ring path + wrap arc + sockets + track rings
  const emptyStateGroupRef = useRef(null)

  // slotMeshesRef[i] is either null (empty slot) or { mesh, value,
  // pulseStartedAt } for the block currently occupying slot i. Indexed
  // by physical slot, never reordered.
  const slotMeshesRef = useRef([])
  const enqueueAnimsRef = useRef([]) // in-flight "spawn into slot" animations
  const dequeueExitAnimsRef = useRef([]) // in-flight "lift and fade out" animations
  const frontIndicatorRef = useRef(null)
  const rearIndicatorRef = useRef(null)
  const wrapArcRef = useRef(null)
  const wrapPulseUntilRef = useRef({ front: 0, rear: 0 })
  const capacityRef = useRef(DEFAULT_CIRCULAR_QUEUE_CAPACITY) // mirrors `capacity` state for use inside the animation loop / geometry helpers

  // Continuous (unbounded) step counters driving the indicator glide —
  // see positionForStep. Only ever increase; the physical slot is
  // step % capacity.
  //
  // frontStepTargetRef is the CURRENT front slot (the element Dequeue
  // would remove right now). rearStepTargetRef is the slot of the LAST
  // element actually inserted (matching the textbook convention used in
  // the spec's own walkthrough — REAR points at the newest element, not
  // at the next free slot) — it starts at -1 because there is no "last
  // inserted" slot yet when the queue is empty.
  const frontStepTargetRef = useRef(0)
  const rearStepTargetRef = useRef(-1)
  const frontStepDisplayRef = useRef(0)
  const rearStepDisplayRef = useRef(0)

  const messageTimeoutRef = useRef(null)
  const peekTimeoutRef = useRef(null)

  const [capacity, setCapacity] = useState(DEFAULT_CIRCULAR_QUEUE_CAPACITY)
  const sizeFitRef = useRef(DEFAULT_CIRCULAR_QUEUE_CAPACITY)
  sizeFitRef.current = capacity
  const [slots, setSlots] = useState(() => Array.from({ length: DEFAULT_CIRCULAR_QUEUE_CAPACITY }, () => null)) // mirrors slotMeshesRef's values, for the sidebar
  const reportProgress = useModuleProgress('circular_queue', 'dsa')
  const navigate = useNavigate()
  const [front, setFront] = useState(0)
  const [rear, setRear] = useState(0)
  const [size, setSize] = useState(0)
  const [inputValue, setInputValue] = useState('')
  const [selectedTopic, setSelectedTopic] = useState(null)
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)
  const [isBusy, setIsBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const [peekHighlighted, setPeekHighlighted] = useState(false)

  const copy = getCircularQueueExplorerCopy(selectedTopic)
  const isEmpty = size === 0
  const isFull = size === capacity

  useEffect(() => {
    capacityRef.current = capacity
  }, [capacity])

  const showMessage = useCallback((text) => {
    setMessage(text)
    if (messageTimeoutRef.current) clearTimeout(messageTimeoutRef.current)
    messageTimeoutRef.current = setTimeout(() => setMessage(null), 2600)
  }, [])

  // ---------------------------------------------------------------------
  // Scene setup — runs once on mount. Builds the renderer, camera,
  // lighting, controls, the animation loop, and the FRONT/REAR
  // indicator sprites (their content never depends on capacity, only
  // their position, which is recomputed every frame). The ring itself
  // (base/sockets/wrap arc/chamber) is NOT built here — the capacity
  // effect below builds it, so there's exactly one place that
  // creates/tears down ring geometry whether it's the first render or
  // a capacity change.
  // ---------------------------------------------------------------------
  useEffect(() => {
    if (!containerRef.current) return
    const container = containerRef.current
    const width = container.clientWidth
    const height = container.clientHeight

    const scene = new THREE.Scene()
    sceneRef.current = scene

    const { target: initialTarget, position: initialPosition } = computeFraming(
      DEFAULT_CIRCULAR_QUEUE_CAPACITY,
      width / height,
      width
    )
    const camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEG, width / height, 0.1, 100)
    camera.position.copy(initialPosition)
    cameraRef.current = camera

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setSize(width, height)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.1
    container.appendChild(renderer.domElement)
    initTextQuality(renderer)
    rendererRef.current = renderer

    // Manual rotate/zoom/pan only — no ambient auto-rotate, matching
    // StackViewer/QueueViewer's OrbitControls setup rather than the
    // topology viewers' idle auto-spin, so a mid-Enqueue/Dequeue
    // animation is never fighting a camera that's also drifting.
    const controls = new OrbitControls(camera, renderer.domElement)
    configureOrbitControls(controls, renderer.domElement)
    // This viewer reserves the right-hand Explorer in its own framing, so the
    // shared helper may only add the vertical (bottom sheet / toolbar) offset.
    camera.userData.selfFraming = true
    camera.userData.verticalOnly = true
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.minDistance = 4.2
    controls.maxDistance = 95
    controls.target.copy(initialTarget)
    controlsRef.current = controls
    // Re-frame to the canvas' real size whenever it changes (window resize / Snap,
    // Explorer opening or collapsing) - but never override a camera the user moved.
    camera.userData.refit = () => {
      const w = container.clientWidth
      const h = container.clientHeight
      if (!w || !h) return
      const fit = computeFraming(sizeFitRef.current, w / h, w)
      camera.position.copy(fit.position)
      controls.target.copy(fit.target)
      controls.update()
    }

    // Lighting — same magenta/marigold two-tone key lighting as the
    // other DSA modules.
    scene.add(new THREE.AmbientLight(0xffffff, 0.85))
    const magentaLight = new THREE.DirectionalLight(0xd946ef, 1.7)
    magentaLight.position.set(6, 6, 4)
    scene.add(magentaLight)
    const marigoldLight = new THREE.DirectionalLight(0xf59e0b, 1.2)
    marigoldLight.position.set(-5, -3, -4)
    scene.add(marigoldLight)

    // FRONT / REAR indicators — glide around the ring by continuously
    // lerping toward frontStepTargetRef/rearStepTargetRef each frame
    // (see positionForStep), rather than jumping slot to slot, so a
    // wrap reads as continuous forward motion past the last slot back
    // to the first. Stay visible even when empty, pointing at slot 0
    // (where the next Enqueue would land), same convention
    // Stack/QueueViewer use for their own empty-state indicators.
    const frontIndicator = makeRingIndicatorGroup('FRONT', FRONT_COLOR, '#fef08a')
    scene.add(frontIndicator)
    frontIndicatorRef.current = frontIndicator

    const rearIndicator = makeRingIndicatorGroup('REAR', REAR_COLOR, '#f0abfc')
    scene.add(rearIndicator)
    rearIndicatorRef.current = rearIndicator

    // ---------------------------------------------------------------------
    // Animation loop — drives OrbitControls damping, in-flight enqueue/
    // dequeue animations, the peek pulse, the wrap-arc pulse, and the
    // FRONT/REAR indicators gliding to their target slots.
    // ---------------------------------------------------------------------
    const animate = () => {
      rafRef.current = requestAnimationFrame(animate)
      const now = performance.now()
      updateSafeViewOffset(camera, container)
      const cap = capacityRef.current

      // Enqueue (spawn into slot) animations
      if (enqueueAnimsRef.current.length > 0) {
        enqueueAnimsRef.current = enqueueAnimsRef.current.filter((anim) => {
          const t = Math.min(1, (now - anim.startedAt) / ENQUEUE_DURATION_MS)
          const eased = easeOutCubic(t)
          anim.mesh.position.lerpVectors(anim.from, anim.to, eased)
          // A small arc/hop on the way in, rather than a flat slide,
          // so the block visibly "drops into" its slot.
          anim.mesh.position.y = anim.to.y + Math.sin(Math.PI * t) * 0.9
          anim.mesh.material.opacity = Math.min(1, eased * 1.3)
          if (t >= 1) {
            anim.mesh.position.copy(anim.to)
            anim.mesh.material.opacity = 1
            return false
          }
          return true
        })
      }

      // Dequeue (lift + fade) animations
      if (dequeueExitAnimsRef.current.length > 0) {
        dequeueExitAnimsRef.current = dequeueExitAnimsRef.current.filter((anim) => {
          const t = Math.min(1, (now - anim.startedAt) / DEQUEUE_EXIT_DURATION_MS)
          const eased = easeOutCubic(t)
          anim.mesh.position.y = anim.fromY + eased * 1.4
          anim.mesh.material.opacity = 1 - eased
          anim.mesh.scale.setScalar(1 - eased * 0.35)
          if (t >= 1) {
            scene.remove(anim.mesh)
            disposeObject3D(anim.mesh)
            return false
          }
          return true
        })
      }

      if (enqueueAnimsRef.current.length === 0 && dequeueExitAnimsRef.current.length === 0) {
        setIsBusy((busy) => (busy ? false : busy))
      }

      // Peek pulse — decays back to the base emissive glow on its own.
      const frontEntry = slotMeshesRef.current[frontStepTargetRef.current % cap]
      if (frontEntry?.pulseStartedAt) {
        const t = Math.min(1, (now - frontEntry.pulseStartedAt) / PULSE_MS)
        frontEntry.mesh.material.emissiveIntensity = THREE.MathUtils.lerp(
          PEEK_EMISSIVE,
          BASE_EMISSIVE,
          easeOutCubic(t)
        )
        if (t >= 1) frontEntry.pulseStartedAt = null
      }

      // Wrap-arc pulse — flashes brightly for a moment right after a
      // wrap event, otherwise settles back to its dim resting glow.
      const wrapUntil = Math.max(wrapPulseUntilRef.current.front, wrapPulseUntilRef.current.rear)
      if (wrapArcRef.current) {
        if (now < wrapUntil) {
          const remaining = (wrapUntil - now) / WRAP_PULSE_MS
          wrapArcRef.current.material.emissiveIntensity = 0.3 + remaining * 1.6
          wrapArcRef.current.material.opacity = 0.55 + remaining * 0.4
        } else {
          wrapArcRef.current.material.emissiveIntensity = THREE.MathUtils.lerp(
            wrapArcRef.current.material.emissiveIntensity,
            0.3,
            0.08
          )
          wrapArcRef.current.material.opacity = THREE.MathUtils.lerp(wrapArcRef.current.material.opacity, 0.55, 0.08)
        }
      }

      // FRONT / REAR indicators glide toward their target step. When
      // the queue is empty, both point at slot 0 — "the next element
      // enters (and could immediately be removed from) here" — rather
      // than hiding, so the student always knows where the operations
      // act, same convention Stack/QueueViewer use.
      const hasElements = slotMeshesRef.current.some((s) => s !== null)
      const frontTarget = hasElements ? frontStepTargetRef.current : 0
      const rearTarget = hasElements ? rearStepTargetRef.current : 0
      frontStepDisplayRef.current = THREE.MathUtils.lerp(frontStepDisplayRef.current, frontTarget, INDICATOR_LERP)
      rearStepDisplayRef.current = THREE.MathUtils.lerp(rearStepDisplayRef.current, rearTarget, INDICATOR_LERP)
      if (frontIndicatorRef.current && rearIndicatorRef.current) {
        frontIndicatorRef.current.visible = true
        rearIndicatorRef.current.visible = true
        const fPos = positionForStep(frontStepDisplayRef.current, cap)
        frontIndicatorRef.current.position.set(fPos.x, FRONT_INDICATOR_Y, fPos.z)
        const rPos = positionForStep(rearStepDisplayRef.current, cap)
        rearIndicatorRef.current.position.set(rPos.x, REAR_INDICATOR_Y, rPos.z)
      }

      // Empty-state callout only shows while the queue is empty.
      if (emptyStateGroupRef.current) emptyStateGroupRef.current.visible = !hasElements

      controls.update()
      renderer.render(scene, camera)
    }
    animate()

    // ---------------------------------------------------------------------
    // Resize handling
    // ---------------------------------------------------------------------
    const handleResize = () => {
      const w = container.clientWidth
      const h = container.clientHeight
      if (w === 0 || h === 0) return
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setPixelRatio(getPixelRatio())
      if (!camera.userData.userMoved && camera.userData.refit) camera.userData.refit()
      updateSafeViewOffset(camera, container, true)
      renderer.setSize(w, h)
    }
    const resizeObserver = new ResizeObserver(handleResize)
    resizeObserver.observe(container)
    resizeObserverRef.current = resizeObserver

    return () => {
      cancelAnimationFrame(rafRef.current)
      resizeObserver.disconnect()
      controls.dispose()
      renderer.dispose()
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement)
      }
      disposeObject3D(scene)
      slotMeshesRef.current = []
      enqueueAnimsRef.current = []
      dequeueExitAnimsRef.current = []
      ringGroupRef.current = null
      emptyStateGroupRef.current = null
      frontIndicatorRef.current = null
      rearIndicatorRef.current = null
      wrapArcRef.current = null
    }
  }, [])

  // ---------------------------------------------------------------------
  // Ring build/rebuild — runs on mount (building the default-capacity
  // ring) and every time `capacity` changes thereafter (which, per
  // handleCapacityChange, only ever happens while the queue is empty —
  // so slotMeshesRef is always empty here and this never has to move an
  // occupied block).
  // ---------------------------------------------------------------------
  useEffect(() => {
    const scene = sceneRef.current
    if (!scene) return

    if (ringGroupRef.current) {
      scene.remove(ringGroupRef.current)
      disposeObject3D(ringGroupRef.current)
    }
    if (emptyStateGroupRef.current) {
      scene.remove(emptyStateGroupRef.current)
      disposeObject3D(emptyStateGroupRef.current)
    }

    const group = new THREE.Group()
    const ringRadius = ringRadiusFor(capacity)

    // Base plate
    const baseGeometry = new THREE.CylinderGeometry(
      ringRadius + BASE_MARGIN,
      ringRadius + BASE_MARGIN,
      BASE_THICKNESS,
      48
    )
    const baseMaterial = new THREE.MeshStandardMaterial({
      color: 0x2a1745,
      metalness: 0.55,
      roughness: 0.4,
      emissive: 0xd946ef,
      emissiveIntensity: 0.1,
    })
    const baseMesh = new THREE.Mesh(baseGeometry, baseMaterial)
    baseMesh.position.set(0, BASE_Y, 0)
    group.add(baseMesh)

    // Ring path — a thin, dim torus tracing the closed loop every slot
    // sits on, so the "last slot connects back to the first slot"
    // relationship is always visible without needing a separate arrow
    // for every link.
    const ringPathGeometry = new THREE.TorusGeometry(ringRadius, 0.02, 8, 64)
    const ringPathMaterial = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.28 })
    const ringPath = new THREE.Mesh(ringPathGeometry, ringPathMaterial)
    ringPath.rotation.x = Math.PI / 2
    ringPath.position.y = SOCKET_Y
    group.add(ringPath)

    // Wrap arc — the short arc spanning specifically the gap between
    // the LAST slot (capacity - 1) and the FIRST slot (0). It sits
    // right on the ring path but glows brightly for a moment whenever
    // FRONT or REAR actually crosses it.
    const wrapArcGeometry = new THREE.TorusGeometry(ringRadius, 0.05, 10, 20, slotAngleStepFor(capacity))
    const wrapArcMaterial = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xfbbf24,
      emissiveIntensity: 0.3,
      transparent: true,
      opacity: 0.55,
    })
    const wrapArc = new THREE.Mesh(wrapArcGeometry, wrapArcMaterial)
    wrapArc.rotation.x = Math.PI / 2
    wrapArc.rotation.z = SLOT_ANGLE_OFFSET + (capacity - 1) * slotAngleStepFor(capacity)
    wrapArc.position.y = SOCKET_Y
    group.add(wrapArc)
    wrapArcRef.current = wrapArc

    // Sockets — one per slot, always visible regardless of occupancy.
    // No per-slot pillars and no enclosing dome/disk/cylinder above
    // them — the "circular structure" is communicated entirely by the
    // track rings below, so there's nothing here that reads as a
    // Stack-style vertical support or an oversized bowl/platform.
    for (let i = 0; i < capacity; i += 1) {
      group.add(createSocket(i, capacity))
    }

    // Track ring — a second, slightly larger and brighter ring
    // concentric with the dim ring path above, so the two together
    // read as a deliberate "guide rail" running around the slot
    // circle (like a running track's inner/outer lane lines) rather
    // than a single faint line. This is the entire "structural layer"
    // around the queue: no vertical wall, disk, or dome — just a thin
    // glowing outline that follows the circular path exactly.
    const trackRing = new THREE.Mesh(
      new THREE.TorusGeometry(ringRadius + TRACK_RING_MARGIN, 0.025, 8, 64),
      new THREE.MeshStandardMaterial({
        color: 0xd946ef,
        metalness: 0.6,
        roughness: 0.25,
        emissive: 0xd946ef,
        emissiveIntensity: 0.4,
        transparent: true,
        opacity: 0.42,
      })
    )
    trackRing.rotation.x = Math.PI / 2
    trackRing.position.y = SOCKET_Y
    group.add(trackRing)

    scene.add(group)
    ringGroupRef.current = group

    // Empty-state callout — positioned just left of the ring (the
    // Explorer panel already owns the right side, same convention
    // Stack/QueueViewer use), with a dashed connector pointing at slot
    // 0, the position the first Enqueue will fill.
    const emptyState = buildEmptyStateGroup(capacity)
    emptyState.visible = slotMeshesRef.current.every((s) => !s)
    scene.add(emptyState)
    emptyStateGroupRef.current = emptyState

    const camera = cameraRef.current
    const controls = controlsRef.current
    if (camera && controls) {
      const containerWidth = containerRef.current?.clientWidth ?? 1600
      const containerHeight = containerRef.current?.clientHeight ?? 900
      const { target, position } = computeFraming(capacity, containerWidth / containerHeight, containerWidth)
      if (cameraRef.current) cameraRef.current.userData.userMoved = false
      camera.position.copy(position)
      controls.target.copy(target)
      controls.update()
    }
  }, [capacity])

  // ---------------------------------------------------------------------
  // Operations — Enqueue / Dequeue / Peek / Is Empty / Is Full / Reset.
  // Each keeps React state (drives the sidebar) and slotMeshesRef
  // (actual Three.js meshes, indexed by fixed physical slot) in sync.
  // Unchanged from the original implementation other than reading
  // `capacity` (state/ref) instead of a fixed CAPACITY constant.
  // ---------------------------------------------------------------------
  const handleEnqueue = useCallback(() => {
    if (isBusy) return
    const trimmed = inputValue.trim()
    if (trimmed === '' || Number.isNaN(Number(trimmed))) {
      showMessage('Enter a number to enqueue.')
      return
    }
    if (size >= capacity) {
      showMessage('Circular Queue Overflow — maximum capacity reached.')
      return
    }
    const scene = sceneRef.current
    if (!scene) return

    const value = Math.trunc(Number(trimmed))
    // The slot this element lands in is always the one right after the
    // previously-inserted element (or slot 0 for the very first
    // insertion ever). Wrap-around is specifically the case where that
    // next slot loops back to 0 after the ring has been filled past its
    // last slot at least once before.
    const previousRearStep = rearStepTargetRef.current
    rearStepTargetRef.current = previousRearStep + 1
    const targetIndex = rearStepTargetRef.current % capacity
    const willWrap = targetIndex === 0 && previousRearStep >= capacity - 1

    const mesh = createBlockMesh(value, targetIndex)
    const from = new THREE.Vector3(0, BLOCK_CENTER_Y + 1.4, 0) // spawns above the ring's center
    const slotPos = slotPosition(targetIndex, capacity)
    const to = new THREE.Vector3(slotPos.x, BLOCK_CENTER_Y, slotPos.z)
    mesh.position.copy(from)
    mesh.material.opacity = 0
    scene.add(mesh)

    slotMeshesRef.current[targetIndex] = { mesh, value, pulseStartedAt: null }

    setIsBusy(true)
    enqueueAnimsRef.current.push({ mesh, from, to, startedAt: performance.now() })

    if (willWrap) {
      wrapPulseUntilRef.current.rear = performance.now() + WRAP_PULSE_MS
    }

    setSlots((prev) => {
      const next = [...prev]
      next[targetIndex] = value
      return next
    })
    setRear(targetIndex)
    setSize((prev) => prev + 1)
    setInputValue('')

    showMessage(
      willWrap
        ? `Enqueued ${value} at REAR (slot ${targetIndex}). REAR wrapped around to slot 0.`
        : `Enqueued ${value} at REAR (slot ${targetIndex}).`
    )
    reportProgress('enqueued')
  }, [isBusy, inputValue, size, capacity, showMessage, reportProgress])

  const handleDequeue = useCallback(() => {
    if (isBusy) return
    if (size <= 0) {
      showMessage('Circular Queue Underflow — queue is empty.')
      return
    }
    const scene = sceneRef.current
    if (!scene) return

    const targetIndex = frontStepTargetRef.current % capacity
    const willWrap = targetIndex === capacity - 1
    const entry = slotMeshesRef.current[targetIndex]
    if (!entry) return // defensive — should never happen if size/front stay in sync
    const removedValue = entry.value

    slotMeshesRef.current[targetIndex] = null

    setIsBusy(true)
    dequeueExitAnimsRef.current.push({
      mesh: entry.mesh,
      fromY: entry.mesh.position.y,
      startedAt: performance.now(),
    })

    frontStepTargetRef.current += 1
    if (willWrap) {
      wrapPulseUntilRef.current.front = performance.now() + WRAP_PULSE_MS
    }

    setSlots((prev) => {
      const next = [...prev]
      next[targetIndex] = null
      return next
    })
    setFront(frontStepTargetRef.current % capacity)
    setSize((prev) => prev - 1)

    showMessage(
      willWrap
        ? `Dequeued ${removedValue} from FRONT (slot ${targetIndex}). FRONT wrapped around to slot 0.`
        : `Dequeued ${removedValue} from FRONT (slot ${targetIndex}).`
    )
    reportProgress('dequeued')
  }, [isBusy, size, capacity, showMessage, reportProgress])

  const handlePeek = useCallback(() => {
    if (size <= 0) {
      showMessage('Circular Queue is empty — nothing to peek.')
      return
    }
    const targetIndex = frontStepTargetRef.current % capacity
    const entry = slotMeshesRef.current[targetIndex]
    if (!entry) return
    entry.pulseStartedAt = performance.now()

    setPeekHighlighted(true)
    if (peekTimeoutRef.current) clearTimeout(peekTimeoutRef.current)
    peekTimeoutRef.current = setTimeout(() => setPeekHighlighted(false), 2600)

    showMessage(`FRONT element is ${entry.value} (slot ${targetIndex}).`)
    reportProgress('peeked')
  }, [size, capacity, showMessage, reportProgress])

  const handleIsEmpty = useCallback(() => {
    showMessage(size === 0 ? 'Circular Queue is Empty.' : 'Circular Queue is Not Empty.')
    reportProgress('checked_state')
  }, [size, showMessage, reportProgress])

  const handleIsFull = useCallback(() => {
    showMessage(size === capacity ? 'Circular Queue is Full.' : 'Circular Queue is Not Full.')
    reportProgress('checked_state')
  }, [size, capacity, showMessage, reportProgress])

  const handleSelectTopic = useCallback((key) => {
    setSelectedTopic((current) => (current === key ? null : key))
    reportProgress('viewed_info')
  }, [reportProgress])

  const handleZoom = useCallback((factor) => {
    const camera = cameraRef.current
    const controls = controlsRef.current
    if (!camera || !controls) return
    const offset = new THREE.Vector3().subVectors(camera.position, controls.target)
    const nextLength = THREE.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance)
    offset.setLength(nextLength)
    camera.position.copy(controls.target).add(offset)
    controls.update()
  }, [])
  const handleZoomIn = useCallback(() => handleZoom(0.8), [handleZoom])
  const handleZoomOut = useCallback(() => handleZoom(1.25), [handleZoom])

  // Capacity control — +1/-1 per press. Unlike Stack/Queue (which only
  // reject a change when it would strand *some* elements), a Circular
  // Queue's slot ANGLES depend on capacity, so even elements that would
  // technically still fit can't be safely kept in place across a
  // resize — see the class comment above for the full reasoning. So
  // this simply requires the ring be fully empty before its size can
  // change at all, rather than trying to partially allow it.
  const handleCapacityChange = useCallback(
    (delta) => {
      setCapacity((current) => {
        const next = THREE.MathUtils.clamp(current + delta, MIN_CIRCULAR_QUEUE_CAPACITY, MAX_CIRCULAR_QUEUE_CAPACITY)
        if (next === current) return current
        if (size > 0) {
          showMessage('Dequeue all elements before changing the Circular Queue size.')
          return current
        }
        return next
      })
    },
    [size, showMessage]
  )

  // Hands off to the app's existing /ai-tutor route (see App.jsx) with
  // the current subject/topic passed as router state, using the exact
  // same navigation mechanism as Stack/QueueViewer's "Ask AI Tutor"
  // buttons.
  const handleAskAITutor = useCallback(() => {
    navigate('/ai-tutor', { state: { context: { subject: 'DSA', topic: 'Circular Queue' } } })
  }, [navigate])

  const handleReset = useCallback(() => {
    const scene = sceneRef.current
    const camera = cameraRef.current
    const controls = controlsRef.current

    if (scene) {
      slotMeshesRef.current.forEach((entry) => {
        if (!entry) return
        scene.remove(entry.mesh)
        disposeObject3D(entry.mesh)
      })
      dequeueExitAnimsRef.current.forEach((anim) => {
        scene.remove(anim.mesh)
        disposeObject3D(anim.mesh)
      })
      enqueueAnimsRef.current.forEach((anim) => {
        scene.remove(anim.mesh)
        disposeObject3D(anim.mesh)
      })
    }
    slotMeshesRef.current = Array.from({ length: capacity }, () => null)
    enqueueAnimsRef.current = []
    dequeueExitAnimsRef.current = []
    frontStepTargetRef.current = 0
    rearStepTargetRef.current = -1
    frontStepDisplayRef.current = 0
    rearStepDisplayRef.current = -1
    wrapPulseUntilRef.current = { front: 0, rear: 0 }

    if (camera && controls) {
      const containerWidth = containerRef.current?.clientWidth ?? 1600
      const containerHeight = containerRef.current?.clientHeight ?? 900
      const { target, position } = computeFraming(capacity, containerWidth / containerHeight, containerWidth)
      if (cameraRef.current) cameraRef.current.userData.userMoved = false
      camera.position.copy(position)
      controls.target.copy(target)
      controls.update()
    }

    setSlots(Array.from({ length: capacity }, () => null))
    setFront(0)
    setRear(0)
    setSize(0)
    setInputValue('')
    setSelectedTopic(null)
    setMessage(null)
    setIsBusy(false)
  }, [capacity])

  useEffect(
    () => () => {
      if (messageTimeoutRef.current) clearTimeout(messageTimeoutRef.current)
      if (peekTimeoutRef.current) clearTimeout(peekTimeoutRef.current)
    },
    []
  )

  return (
    <div className="circular-queue-viewer-wrapper">
      {onBack && (
        <button onClick={onBack} className="circular-queue-back-btn" title="Return to DSA">
          <ArrowLeft size={16} />
          <span>Back to DSA</span>
        </button>
      )}

      {message && <div className="circular-queue-message-banner">{message}</div>}

      <div ref={containerRef} className="circular-queue-canvas-container" />

      {/* Right-side explorer panel */}
      <aside className={`circular-queue-sidebar ${!isSidebarOpen ? 'collapsed' : ''}`}>
        <div className="circular-queue-sidebar-header">
          <button
            className="circular-queue-sidebar-toggle-btn"
            onClick={() => setIsSidebarOpen((v) => !v)}
            title={isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          >
            <BookOpen size={17} color="#d946ef" />
            {isSidebarOpen && <span>Circular Queue Explorer</span>}
          </button>
          {isSidebarOpen && (
            <span className="circular-queue-sidebar-count-badge">
              {size} / {capacity}
            </span>
          )}
        </div>

        {isSidebarOpen && (
          <div className="circular-queue-sidebar-content">
            <p className="circular-queue-summary">{CIRCULAR_QUEUE_SUMMARY}</p>

            <div className="circular-queue-state-row">
              <div className="circular-queue-state-cell">
                <div className="circular-queue-state-label">Front Index</div>
                <div className={`circular-queue-state-value ${isEmpty ? 'empty' : ''}`}>
                  {isEmpty ? '—' : front}
                </div>
              </div>
              <div className="circular-queue-state-cell">
                <div className="circular-queue-state-label">Rear Index</div>
                <div className={`circular-queue-state-value ${isEmpty ? 'empty' : ''}`}>
                  {isEmpty ? '—' : rear}
                </div>
              </div>
            </div>

            <div className="circular-queue-state-row">
              <div className="circular-queue-state-cell">
                <div className="circular-queue-state-label">Size</div>
                <div className="circular-queue-state-value">{size}</div>
              </div>
              <div className="circular-queue-state-cell">
                <div className="circular-queue-state-label">Capacity</div>
                <div className="circular-queue-state-value">{capacity}</div>
              </div>
            </div>

            <div className="circular-queue-state-row">
              <div className="circular-queue-state-cell circular-queue-state-cell-wide">
                <div className="circular-queue-state-label">Status</div>
                <div className={`circular-queue-state-value ${isEmpty ? 'empty' : ''} ${isFull ? 'full' : ''}`}>
                  {isEmpty ? 'Circular Queue is Empty' : isFull ? 'Circular Queue is Full' : 'Circular Queue is Not Empty'}
                </div>
              </div>
            </div>

            {/* Slot-by-slot readout — every physical slot, in index order,
                so occupied vs. empty (vs. "was freed, ready for reuse") is
                just as clear here as it is on the ring itself. */}
            <div className="circular-queue-dimension-section">
              <div className="circular-queue-dimension-section-title">Slots</div>
              <div className="circular-queue-slot-strip">
                {slots.map((value, index) => (
                  <div
                    key={index}
                    className={[
                      'circular-queue-slot-chip',
                      value === null ? 'empty' : 'occupied',
                      !isEmpty && index === front ? 'is-front' : '',
                      !isEmpty && index === rear ? 'is-rear' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    title={value === null ? `Slot ${index} — empty` : `Slot ${index} — ${value}`}
                  >
                    <span className="circular-queue-slot-chip-index">{index}</span>
                    <span className="circular-queue-slot-chip-value">{value === null ? '·' : value}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className={`circular-queue-detail-card ${selectedTopic || peekHighlighted ? 'active' : ''}`}>
              <div className="circular-queue-detail-eyebrow">
                <RefreshCw size={12} />
                <span>{copy.eyebrow}</span>
              </div>
              <h3 className="circular-queue-detail-title">{copy.title}</h3>
              <p className="circular-queue-detail-body">{copy.body}</p>
            </div>

            <div className="circular-queue-dimension-section">
              <div className="circular-queue-dimension-section-title">Learn About</div>
              <div className="circular-queue-pill-row">
                {Object.keys(TOPIC_INFO).map((key) => (
                  <button
                    key={key}
                    className={`circular-queue-pill ${selectedTopic === key ? 'active' : ''}`}
                    onClick={() => handleSelectTopic(key)}
                  >
                    {TOPIC_INFO[key].title}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </aside>

      {/* Bottom controls */}
      <div className="circular-queue-toolbar-container">
        <div className="circular-queue-toolbar-panel">
          <input
            type="number"
            inputMode="numeric"
            className="circular-queue-value-input"
            placeholder="Value"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleEnqueue()
            }}
            aria-label="Value to enqueue"
          />
          <button
            className="circular-queue-toolbar-btn"
            onClick={handleEnqueue}
            disabled={isBusy}
            title="Add this value at the REAR slot"
          >
            <ArrowRightToLine size={15} />
            <span>Enqueue</span>
          </button>
          <button
            className="circular-queue-toolbar-btn"
            onClick={handleDequeue}
            disabled={isBusy}
            title="Remove the FRONT element"
          >
            <ArrowLeftFromLine size={15} />
            <span>Dequeue</span>
          </button>
          <button
            className={`circular-queue-toolbar-btn ${peekHighlighted ? 'active' : ''}`}
            onClick={handlePeek}
            title="Look at the FRONT element without removing it"
          >
            <Eye size={15} />
            <span>Peek</span>
          </button>
          <button
            className="circular-queue-toolbar-btn circular-queue-ai-tutor-btn"
            onClick={handleAskAITutor}
            title="Get help from the AI Tutor on Circular Queue (DSA)"
          >
            <Sparkles size={15} />
            <span>Ask AI Tutor</span>
          </button>

          <div className="circular-queue-toolbar-divider" />

          <button className="circular-queue-toolbar-btn" onClick={handleIsEmpty} title="Check whether the queue is empty">
            <XCircle size={15} />
            <span>Is Empty</span>
          </button>
          <button className="circular-queue-toolbar-btn" onClick={handleIsFull} title="Check whether the queue is full">
            <CheckCircle2 size={15} />
            <span>Is Full</span>
          </button>

          <div className="circular-queue-toolbar-divider" />

          <div
            className="circular-queue-capacity-group"
            title={
              size > 0
                ? 'Dequeue all elements before changing capacity'
                : 'Circular Queue capacity — how many slots the ring holds'
            }
          >
            <span className="circular-queue-capacity-label">Size</span>
            <button
              className="circular-queue-capacity-btn"
              onClick={() => handleCapacityChange(-1)}
              disabled={capacity <= MIN_CIRCULAR_QUEUE_CAPACITY}
              title="Decrease capacity"
              aria-label="Decrease circular queue capacity"
            >
              <Minus size={13} />
            </button>
            <span className="circular-queue-capacity-value">{capacity}</span>
            <button
              className="circular-queue-capacity-btn"
              onClick={() => handleCapacityChange(1)}
              disabled={capacity >= MAX_CIRCULAR_QUEUE_CAPACITY}
              title="Increase capacity"
              aria-label="Increase circular queue capacity"
            >
              <Plus size={13} />
            </button>
          </div>

          <div className="circular-queue-toolbar-divider" />

          <button
            className="circular-queue-toolbar-btn"
            onClick={handleReset}
            title="Clear the queue and reset the camera"
          >
            <RotateCcw size={15} />
            <span>Reset</span>
          </button>

          <div className="circular-queue-toolbar-divider" />

          <button className="circular-queue-toolbar-btn" onClick={handleZoomIn} title="Zoom in">
            <ZoomIn size={15} />
            <span>Zoom In</span>
          </button>
          <button className="circular-queue-toolbar-btn" onClick={handleZoomOut} title="Zoom out">
            <ZoomOut size={15} />
            <span>Zoom Out</span>
          </button>
        </div>
      </div>
    </div>
  )
}

/** Small glassmorphism callout card for the empty-queue state — title
 *  + two body lines, dark translucent background, subtle purple
 *  border, a small gold accent dot. Visually matches Stack/QueueViewer's
 *  empty-state cards so all three DSA modules feel consistent. */
function makeEmptyStateCalloutSprite() {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const title = 'CIRCULAR QUEUE IS EMPTY'
  const line1 = 'No elements are stored.'
  const line2 = 'Enqueue a value to begin.'

  const width = 380
  const height = 132
  const logicalW = width
  const logicalH = height
  setupSpriteCanvas(canvas, ctx, logicalW, logicalH)

  ctx.fillStyle = 'rgba(20, 12, 36, 0.74)'
  ctx.strokeStyle = 'rgba(192, 132, 252, 0.5)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(2, 2, width - 4, height - 4, 18)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = '#f59e0b'
  ctx.beginPath()
  ctx.arc(28, 30, 5, 0, Math.PI * 2)
  ctx.fill()

  ctx.textAlign = 'left'
  ctx.fillStyle = '#f0abfc'
  ctx.font = "700 17px 'Segoe UI', sans-serif"
  ctx.fillText(title, 44, 36)

  ctx.fillStyle = 'rgba(226, 232, 240, 0.85)'
  ctx.font = "400 15px 'Segoe UI', sans-serif"
  ctx.fillText(line1, 26, 72)
  ctx.fillText(line2, 26, 95)

  const texture = finishTextTexture(canvas)
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false })
  const sprite = new THREE.Sprite(material)
  const aspect = width / height
  const worldHeight = 0.95
  sprite.scale.set(worldHeight * aspect, worldHeight, 1)
  return sprite
}

/** Empty-state callout: the card above, placed just LEFT of the ring,
 *  plus a thin dashed connector line with a small arrowhead pointing
 *  at slot 0 — the same slot the FRONT/REAR indicators point to when
 *  empty, so it's unambiguous which position the callout is talking
 *  about. Rebuilt alongside the ring on every capacity change, since
 *  the ring radius (and therefore slot 0's position) depends on it. */
function buildEmptyStateGroup(capacity) {
  const group = new THREE.Group()
  const ringRadius = ringRadiusFor(capacity)

  const cardX = -(ringRadius + BASE_MARGIN + CALLOUT_CLEARANCE * 0.62)
  const cardY = BLOCK_CENTER_Y + 0.6
  const sprite = makeEmptyStateCalloutSprite()
  sprite.position.set(cardX, cardY, 0.3)
  group.add(sprite)

  const slot0 = slotPosition(0, capacity)
  const start = new THREE.Vector3(cardX + sprite.scale.x * 0.28, cardY - sprite.scale.y * 0.45, 0.3)
  const end = new THREE.Vector3(slot0.x - 0.15, BLOCK_CENTER_Y, slot0.z + 0.15)
  const mid = new THREE.Vector3((start.x + end.x) / 2, Math.min(start.y, end.y) - 0.2, (start.z + end.z) / 2)
  const curvePoints = new THREE.CatmullRomCurve3([start, mid, end]).getPoints(16)

  const lineGeometry = new THREE.BufferGeometry().setFromPoints(curvePoints)
  const lineMaterial = new THREE.LineDashedMaterial({
    color: 0xd8b4fe,
    transparent: true,
    opacity: 0.55,
    dashSize: 0.08,
    gapSize: 0.06,
  })
  const line = new THREE.Line(lineGeometry, lineMaterial)
  line.computeLineDistances()
  group.add(line)

  const arrowDir = end.clone().sub(mid).normalize()
  const arrow = new THREE.Mesh(
    new THREE.ConeGeometry(0.055, 0.15, 12),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      metalness: 0.5,
      roughness: 0.3,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.6,
    })
  )
  arrow.position.copy(end).addScaledVector(arrowDir, -0.05)
  arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), arrowDir)
  group.add(arrow)

  return group
}

export default CircularQueueViewer

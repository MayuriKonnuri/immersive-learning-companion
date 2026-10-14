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
} from '../../utils/crispText'
import {
  ArrowLeft,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  ArrowDownToLine,
  ArrowUpFromLine,
  Eye,
  BookOpen,
  XCircle,
  CheckCircle2,
  ListOrdered,
  Minus,
  Plus,
  Sparkles,
} from 'lucide-react'
import {
  MIN_PRIORITY_QUEUE_CAPACITY,
  MAX_PRIORITY_QUEUE_CAPACITY,
  DEFAULT_PRIORITY_QUEUE_CAPACITY,
  PRIORITY_QUEUE_SUMMARY,
  PRIORITY_RULE_HEADLINE,
  PRIORITY_RULE_STEPS,
  TOPIC_INFO,
  getPriorityQueueExplorerCopy,
  insertionIndexFor,
} from '../../data/priorityQueueData'
import { useModuleProgress } from '../../hooks/useModuleProgress'
import './PriorityQueueViewer.css'

// ---------------------------------------------------------------------
// Scene geometry — plain numbers, kept together the same way
// queueData's constants are, so the whole layout can be re-tuned in one
// place.
//
// This is deliberately built as ONE continuous horizontal lane — the
// exact same chamber architecture QueueViewer uses (a beveled base, two
// glowing side rails, a magenta gate at one end, a gold gate at the
// other, and a transparent canopy connecting them) — rather than the
// tiered staircase an earlier pass used. A Priority Queue is still a
// queue: elements sit in one row between an ENTRY end and an EXIT end,
// and the only thing that changes from Simple Queue is WHERE a new
// element joins that row (wherever its priority belongs, not always at
// the end) and that FIFO only ever breaks ties within one priority
// level. Priority is communicated through position (closer to the exit
// gate = higher priority), its own label, and a small — genuinely
// subtle — per-slot height offset, never through physically different
// step heights.
// ---------------------------------------------------------------------
const BLOCK_WIDTH = 1.3
const BLOCK_HEIGHT = 0.6
const BLOCK_DEPTH = 1.3
const BLOCK_CORNER_RADIUS = 0.15
const SLOT_GAP = 0.34
const SLOT_WIDTH = BLOCK_WIDTH + SLOT_GAP

const BASE_Y = -1.1
const BASE_BLOCK_CENTER_Y = BASE_Y + BLOCK_HEIGHT / 2 + 0.14
// A genuinely subtle per-slot sink — nowhere near a physical step.
// Even at the maximum capacity (10 slots) the total drop from slot 0 to
// the last slot is well under half a block-height, just enough to read
// as "settles slightly" rather than "steps down".
const TIER_STEP_Y = 0.03

// Slot 0 — the NEXT OUT position — never moves regardless of the
// current capacity — only the INSERT end (and the lane structure
// around it) extends or retracts as capacity changes, the same anchor
// convention QueueViewer's front slot uses.
const FIRST_SLOT_X = 0
const LANE_END_PADDING = 0.85 // clearance from the outermost slot center to that end's gate
const LANE_DEPTH = BLOCK_DEPTH + 0.8
const LANE_THICKNESS = 0.18
// Extra clearance folded into the LEFT framing bound (not the physical
// lane geometry) so the empty-state callout — which sits just left of
// the NEXT OUT end — is never cropped by the default camera framing.
const CALLOUT_CLEARANCE = 1.9

// Clears the NEXT OUT / INSERT indicator groups, the tallest things
// above the lane. Kept at exactly what the raised indicator geometry
// below needs (plus a small buffer) rather than an arbitrary bump, so
// the camera pulls back only as much as the new label clearance
// requires.
const LANE_TOP_MARGIN = 2.5
const LANE_BOTTOM_MARGIN = 0.16

// Shared radius for the two end gates AND the chamber canopy between
// them — using the same radius for all three is what makes the canopy
// read as growing directly out of each gate instead of a separate
// object placed near them.
const CHAMBER_RADIUS = LANE_DEPTH / 2 + 0.12

const SPAWN_LIFT_X = 2.6 // extra distance beyond the INSERT end a new block spawns from before sliding in
const INSERT_DURATION_MS = 480
const REMOVE_EXIT_DURATION_MS = 480
const SHIFT_DURATION_MS = 420
const PULSE_MS = 900

// Mostly front-on with a gentle three-quarter tilt, the same viewing
// angle QueueViewer uses, since this is geometrically the same "wide,
// not tall" kind of object.
const CAMERA_DIR = new THREE.Vector3(2.2, 2.7, 9.4).normalize()
const CAMERA_FOV_DEG = 45
const CAMERA_VERTICAL_HALF_FOV_RAD = THREE.MathUtils.degToRad(CAMERA_FOV_DEG / 2)
const FRAMING_MARGIN = 1.16 // >1 leaves breathing room beyond an exact "just fits" frame

const BLOCK_COLORS = [0xa21caf, 0xd97706] // alternate magenta / marigold, same convention as QueueViewer
const BASE_EMISSIVE = 0.22
const NEXT_EMISSIVE = 0.55 // persistent subtle glow on the current highest-priority block
const PEEK_EMISSIVE = 1.6
const NEXT_OUT_COLOR = 0xd946ef // magenta — the exit end, same meaning as QueueViewer's FRONT gate
const INSERT_COLOR = 0xf59e0b // gold — the entry end, same meaning as QueueViewer's REAR gate

// ---------------------------------------------------------------------
// NEXT OUT / INSERT indicator placement — derived from the value+
// priority label's own geometry rather than a fragile hard-coded screen
// offset, so the indicator's arrow tip always clears the label by a
// fixed, visible gap no matter which slot it's pointing at.
// ---------------------------------------------------------------------
const VALUE_LABEL_Y_OFFSET = 0.5 // matches label.position.set(...) in createBlockMesh
const VALUE_LABEL_WORLD_HEIGHT = 0.56 // matches the fixed `height` in makeValueLabelSprite
// Top edge of the value/priority label, measured up from a slot's block
// center — constant regardless of slot index or digit count, since the
// label sprite's world height never changes with its text.
const VALUE_LABEL_TOP_OFFSET = BLOCK_HEIGHT / 2 + VALUE_LABEL_Y_OFFSET + VALUE_LABEL_WORLD_HEIGHT / 2

const INDICATOR_ARROW_HEIGHT = 0.22 // matches the ConeGeometry height in makeEndIndicatorGroup
const INDICATOR_ARROW_LOCAL_Y = 0.06 // matches arrow.position.set(0, -0.06, 0) in makeEndIndicatorGroup
const INDICATOR_LABEL_GAP = 0.18 // visible breathing room between the label's top edge and the arrow tip

// The Y offset (above a slot's block center) at which an end-indicator
// GROUP's origin sits, so its downward-pointing arrow tip clears the
// value/priority label by INDICATOR_LABEL_GAP instead of nearly
// touching it.
const INDICATOR_Y_OFFSET =
  VALUE_LABEL_TOP_OFFSET + INDICATOR_LABEL_GAP + INDICATOR_ARROW_LOCAL_Y + INDICATOR_ARROW_HEIGHT / 2

// NEXT OUT and INSERT both target slot 0 whenever the queue is empty (or
// has a single element) — a small, opposite depth offset keeps the two
// indicator groups from ever landing on the exact same 3D point.
const NEXT_OUT_INDICATOR_Z = -0.32
const INSERT_INDICATOR_Z = 0.32

const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3)

function blockCenterYFor(index) {
  return BASE_BLOCK_CENTER_Y - index * TIER_STEP_Y
}

function slotCenterX(index) {
  return FIRST_SLOT_X + index * SLOT_WIDTH
}

function slotPosition(index) {
  return new THREE.Vector3(slotCenterX(index), blockCenterYFor(index), 0)
}

/** Physical left edge of the lane structure (base plinth + NEXT OUT
 *  gate). */
function laneStructureLeftX() {
  return slotCenterX(0) - SLOT_WIDTH / 2 - LANE_END_PADDING
}

/** Physical right edge of the lane structure for a given capacity
 *  (base plinth + INSERT gate) — the only structural measurement that
 *  actually depends on capacity. */
function laneRightXFor(capacity) {
  return slotCenterX(capacity - 1) + SLOT_WIDTH / 2 + LANE_END_PADDING
}

/** Left bound used only for camera framing (not for the physical
 *  geometry) — pulled further left than the lane itself so the
 *  empty-state callout beside the NEXT OUT end is always inside frame. */
function framingLeftBoundX() {
  return laneStructureLeftX() - CALLOUT_CLEARANCE
}

function spawnXFor(capacity) {
  return laneRightXFor(capacity) + SPAWN_LIFT_X
}

// The right-side Priority Queue Explorer panel is a fixed-width overlay
// (350px + 16px offset, see PriorityQueueViewer.css) — this is how much
// canvas width it reserves, used to nudge the camera target so the lane
// centers in the space the student can actually see it in.
const SIDEBAR_RESERVED_PX = 390

/** Camera position + OrbitControls target that fits the ENTIRE lane —
 *  NEXT OUT end to INSERT end, full width, plus the indicators above it
 *  and the empty-state callout beside it — inside the visible viewport.
 *  Same "fit object to frustum, then nudge the target away from the
 *  sidebar" approach QueueViewer's computeFraming uses. */
function computeFraming(capacity, aspect = 16 / 9, viewportWidthPx = 1600) {
  const topY = BASE_Y + LANE_TOP_MARGIN
  const bottomY = BASE_Y - LANE_BOTTOM_MARGIN
  const halfHeight = (topY - bottomY) / 2
  const centerY = (topY + bottomY) / 2

  const structLeft = laneStructureLeftX()
  const structRight = laneRightXFor(capacity)
  const centerX = (structLeft + structRight) / 2
  const leftReach0 = centerX - framingLeftBoundX()
  const rightReach0 = structRight - centerX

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
  const distance = THREE.MathUtils.clamp(Math.max(distanceForHeight, distanceForLength) * FRAMING_MARGIN, 3.8, 60)

  const target = new THREE.Vector3(centerX + shift, centerY, 0)
  const position = target.clone().addScaledVector(CAMERA_DIR, distance)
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
 *  approach every other DSA module uses for its labels. Sprites always
 *  face the camera. */
function makeTextSprite(text, { color = '#fdf4ff', scale = 1 } = {}) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const fontSize = 46
  ctx.font = `700 ${fontSize}px 'Segoe UI', sans-serif`
  const textWidth = ctx.measureText(text).width
  const logicalW = textWidth + 48
  const logicalH = fontSize + 32
  setupSpriteCanvas(canvas, ctx, logicalW, logicalH)

  ctx.font = `700 ${fontSize}px 'Segoe UI', sans-serif`
  ctx.fillStyle = 'rgba(23, 15, 36, 0.82)'
  ctx.strokeStyle = 'rgba(217, 70, 239, 0.55)'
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
  const height = 0.42 * scale
  sprite.scale.set(height * aspect, height, 1)
  return sprite
}

/** Two-line floating label — the element's value on top, its priority
 *  underneath — since every Priority Queue element must show both,
 *  unlike Stack/Queue/Circular Queue blocks which only ever show a
 *  single value. Drawn onto one canvas so the two lines always move and
 *  face the camera together as a single sprite. */
function makeValueLabelSprite(value, priority) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const valueFont = 40
  const priorityFont = 25
  const linePadding = 20 // top/bottom breathing room
  const lineGap = 14 // clear gap between the value line and the priority line below it
  const valueText = String(value)
  const priorityText = `P${priority}`

  ctx.font = `700 ${valueFont}px 'Segoe UI', sans-serif`
  const valueWidth = ctx.measureText(valueText).width
  ctx.font = `700 ${priorityFont}px 'Segoe UI', sans-serif`
  const priorityWidth = ctx.measureText(priorityText).width

  const logicalW = Math.max(valueWidth, priorityWidth) + 40
  const logicalH = valueFont + lineGap + priorityFont + linePadding
  setupSpriteCanvas(canvas, ctx, logicalW, logicalH)

  ctx.fillStyle = 'rgba(23, 15, 36, 0.85)'
  ctx.strokeStyle = 'rgba(217, 70, 239, 0.55)'
  ctx.lineWidth = 3
  const r = 15
  ctx.beginPath()
  ctx.roundRect(2, 2, logicalW - 4, logicalH - 4, r)
  ctx.fill()
  ctx.stroke()

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  ctx.fillStyle = '#fdf4ff'
  ctx.font = `700 ${valueFont}px 'Segoe UI', sans-serif`
  ctx.fillText(valueText, logicalW / 2, linePadding / 2 + valueFont / 2)

  ctx.fillStyle = '#fef08a'
  ctx.font = `700 ${priorityFont}px 'Segoe UI', sans-serif`
  ctx.fillText(priorityText, logicalW / 2, linePadding / 2 + valueFont + lineGap + priorityFont / 2)

  const texture = finishTextTexture(canvas)
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false })
  const sprite = new THREE.Sprite(material)
  const aspect = logicalW / logicalH
  const height = 0.56
  sprite.scale.set(height * aspect, height, 1)
  return sprite
}

/** A rounded/beveled box built from an extruded rounded-rectangle
 *  profile — plain Three.js geometry (Shape + ExtrudeGeometry), no
 *  extra libraries — used for both real queue elements and the lane's
 *  base plinth, so both read as deliberately designed rather than
 *  flat/basic. Same helper StackViewer/QueueViewer use. */
function createRoundedBoxGeometry(width, height, depth, radius, { curveSegments = 8, bevelSegments = 3 } = {}) {
  const w = width / 2
  const h = height / 2
  const r = Math.min(radius, w, h)

  const shape = new THREE.Shape()
  shape.moveTo(-w + r, -h)
  shape.lineTo(w - r, -h)
  shape.quadraticCurveTo(w, -h, w, -h + r)
  shape.lineTo(w, h - r)
  shape.quadraticCurveTo(w, h, w - r, h)
  shape.lineTo(-w + r, h)
  shape.quadraticCurveTo(-w, h, -w, h - r)
  shape.lineTo(-w, -h + r)
  shape.quadraticCurveTo(-w, -h, -w + r, -h)

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: Math.min(0.05, r * 0.6),
    bevelSize: Math.min(0.05, r * 0.6),
    bevelSegments,
    curveSegments,
  })
  geometry.center()
  return geometry
}

/** Builds one priority queue element: a rounded/beveled "card" — the
 *  same polished block convention Stack/QueueViewer use — with its
 *  value+priority label floating just above it. `colorIndex` is the
 *  slot the element lands in at creation time, purely for the
 *  alternating magenta/marigold color pattern (doesn't recolor blocks
 *  that later shift to a different slot). */
function createBlockMesh(value, priority, colorIndex) {
  const geometry = createRoundedBoxGeometry(BLOCK_WIDTH, BLOCK_HEIGHT, BLOCK_DEPTH, BLOCK_CORNER_RADIUS)
  const material = new THREE.MeshPhysicalMaterial({
    color: BLOCK_COLORS[colorIndex % BLOCK_COLORS.length],
    metalness: 0.28,
    roughness: 0.32,
    clearcoat: 0.5,
    clearcoatRoughness: 0.28,
    emissive: 0x4c0519,
    emissiveIntensity: BASE_EMISSIVE,
    transparent: true,
    opacity: 1,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.userData.value = value
  mesh.userData.priority = priority

  const edgeGeometry = new THREE.EdgesGeometry(geometry, 25)
  const edgeMaterial = new THREE.LineBasicMaterial({ color: 0xfef3c7, transparent: true, opacity: 0.35 })
  const edges = new THREE.LineSegments(edgeGeometry, edgeMaterial)
  mesh.add(edges)

  const label = makeValueLabelSprite(value, priority)
  label.position.set(0, BLOCK_HEIGHT / 2 + 0.5, 0)
  mesh.add(label)

  return mesh
}

/** Faint outlines marking every open slot — visible for any slot index
 *  the queue hasn't reached yet, so the full set of available positions
 *  is always legible even though there's no physical step under each
 *  one. Same convention QueueViewer's ghosts use. */
function buildSlotGhosts(capacity) {
  const group = new THREE.Group()
  const geometry = createRoundedBoxGeometry(BLOCK_WIDTH, BLOCK_HEIGHT, BLOCK_DEPTH, BLOCK_CORNER_RADIUS, {
    curveSegments: 3,
    bevelSegments: 1,
  })
  const edgeGeometry = new THREE.EdgesGeometry(geometry, 30)
  const edgeMaterial = new THREE.LineBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.26 })
  geometry.dispose()

  for (let i = 0; i < capacity; i += 1) {
    const outline = new THREE.LineSegments(edgeGeometry, edgeMaterial)
    outline.position.copy(slotPosition(i))
    group.add(outline)
  }
  return group
}

/** A small half-circle archway spanning the lane's depth, standing at
 *  one end — the "gate" motif marking NEXT OUT and INSERT as two
 *  distinct, visually finished ends. Built from a single half-torus:
 *  rotating it 90° about Y turns its ring plane from XY into ZY, so the
 *  arc spans the lane's depth (Z) and rises in height (Y) with its two
 *  "feet" resting on the base. Same helper QueueViewer's gates use. */
function buildGateArch(color) {
  const arch = new THREE.Mesh(
    new THREE.TorusGeometry(CHAMBER_RADIUS, 0.045, 10, 28, Math.PI),
    new THREE.MeshStandardMaterial({
      color,
      metalness: 0.7,
      roughness: 0.22,
      emissive: color,
      emissiveIntensity: 0.55,
    })
  )
  arch.rotation.y = Math.PI / 2
  arch.position.y = BASE_Y + LANE_THICKNESS / 2
  return arch
}

/** The transparent chamber connecting the two gates: a half-pipe
 *  "canopy" swept along the lane from the NEXT OUT gate's X position to
 *  the INSERT gate's, using the exact same radius and profile as
 *  buildGateArch — so the canopy reads as the gap between the two gates
 *  simply being filled in, one continuous surface, rather than a
 *  separate object. Left open along the bottom, so every element inside
 *  stays fully visible. Same technique QueueViewer's chamber uses. */
function buildChamberCanopy(leftX, rightX) {
  const radialSegments = 28
  const positions = []
  const uvs = []
  for (let i = 0; i <= radialSegments; i += 1) {
    const phi = (i / radialSegments) * Math.PI
    const y = BASE_Y + LANE_THICKNESS / 2 + CHAMBER_RADIUS * Math.sin(phi)
    const z = -CHAMBER_RADIUS * Math.cos(phi)
    positions.push(leftX, y, z, rightX, y, z)
    uvs.push(i / radialSegments, 0, i / radialSegments, 1)
  }
  const indices = []
  for (let i = 0; i < radialSegments; i += 1) {
    const a = i * 2
    const b = i * 2 + 1
    const c = (i + 1) * 2
    const d = (i + 1) * 2 + 1
    indices.push(a, b, c, b, d, c)
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()

  const material = new THREE.MeshPhysicalMaterial({
    color: 0x8b5cf6,
    transparent: true,
    opacity: 0.09,
    roughness: 0.15,
    metalness: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  return new THREE.Mesh(geometry, material)
}

/** One faint structural rib inside the chamber canopy — reinforces
 *  "built structure" without adding visual noise. Same helper
 *  QueueViewer's chamber uses. */
function buildChamberRib(x) {
  const points = []
  const segments = 24
  for (let i = 0; i <= segments; i += 1) {
    const phi = (i / segments) * Math.PI
    points.push(
      new THREE.Vector3(
        x,
        BASE_Y + LANE_THICKNESS / 2 + CHAMBER_RADIUS * Math.sin(phi),
        -CHAMBER_RADIUS * Math.cos(phi)
      )
    )
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(points)
  const material = new THREE.LineBasicMaterial({ color: 0xc4b5fd, transparent: true, opacity: 0.22 })
  return new THREE.Line(geometry, material)
}

/** The queue "lane": a beveled base plinth running the current
 *  capacity's full length, slim glowing side rails tracing its two long
 *  edges, a magenta NEXT OUT gate / gold INSERT gate marking its two
 *  ends, and a subtle transparent chamber canopy connecting those two
 *  gates into one continuous enclosure — ONE connected structure, not
 *  separate stepped platforms. Rebuilt whenever capacity changes since
 *  the lane's length is the one thing that depends on it. */
function buildLaneGroup(capacity) {
  const group = new THREE.Group()
  const left = laneStructureLeftX()
  const right = laneRightXFor(capacity)
  const length = right - left
  const centerX = (left + right) / 2

  const baseGeometry = createRoundedBoxGeometry(length, LANE_THICKNESS, LANE_DEPTH, 0.09, {
    curveSegments: 4,
    bevelSegments: 2,
  })
  const baseMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x2a1745,
    metalness: 0.55,
    roughness: 0.35,
    clearcoat: 0.35,
    emissive: 0xd946ef,
    emissiveIntensity: 0.12,
  })
  const base = new THREE.Mesh(baseGeometry, baseMaterial)
  base.position.set(centerX, BASE_Y, 0)
  group.add(base)

  const railGeometry = new THREE.BoxGeometry(length - 0.1, 0.06, 0.06)
  const railMaterial = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    metalness: 0.7,
    roughness: 0.25,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.4,
    transparent: true,
    opacity: 0.65,
  })
  ;[LANE_DEPTH / 2 - 0.04, -(LANE_DEPTH / 2 - 0.04)].forEach((z) => {
    const rail = new THREE.Mesh(railGeometry, railMaterial)
    rail.position.set(centerX, BASE_Y + LANE_THICKNESS / 2 + 0.03, z)
    group.add(rail)
  })

  const nextOutGate = buildGateArch(NEXT_OUT_COLOR)
  nextOutGate.position.x = left
  group.add(nextOutGate)

  const insertGate = buildGateArch(INSERT_COLOR)
  insertGate.position.x = right
  group.add(insertGate)

  const canopy = buildChamberCanopy(left, right)
  group.add(canopy)

  ;[0.25, 0.5, 0.75].forEach((t) => {
    group.add(buildChamberRib(left + (right - left) * t))
  })

  return group
}

/** NEXT OUT / INSERT indicator: a small glowing arrow pointing straight
 *  down at the relevant slot, with a label above it. Same "arrow
 *  anchors the label to an actual element" convention every other DSA
 *  module's indicator uses. Stays visible even when the queue is empty,
 *  pointing at slot 0, so the student always knows where the operations
 *  act. */
function makeEndIndicatorGroup(label, color, textColor) {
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

  const sprite = makeTextSprite(label, { color: textColor, scale: 0.75 })
  sprite.position.set(0, 0.34, 0)
  group.add(sprite)

  return group
}

/** Small glassmorphism callout card for the empty-queue state — title +
 *  two body lines, dark translucent background, subtle purple border, a
 *  small gold accent dot. Visually matches Stack/Queue/Circular Queue's
 *  empty-state cards so all four DSA modules feel consistent. */
function makeEmptyStateCalloutSprite() {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const title = 'PRIORITY QUEUE IS EMPTY'
  const line1 = 'No elements are stored.'
  const line2 = 'Insert a value with its priority to begin.'

  // Same title weight/size (18px) and body size (15px) as the Stack and
  // Queue modules' empty-state cards, measured up front so the canvas is
  // always exactly wide enough for THIS module's (longer) copy instead
  // of a guessed fixed width that could crowd or clip the text.
  const titleFont = 18
  const bodyFont = 15
  ctx.font = `700 ${titleFont}px 'Segoe UI', sans-serif`
  const titleWidth = ctx.measureText(title).width
  ctx.font = `400 ${bodyFont}px 'Segoe UI', sans-serif`
  const line2Width = ctx.measureText(line2).width

  const width = Math.max(titleWidth + 44, line2Width + 26) + 26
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
  ctx.font = `700 ${titleFont}px 'Segoe UI', sans-serif`
  ctx.fillText(title, 44, 36)

  ctx.fillStyle = 'rgba(226, 232, 240, 0.85)'
  ctx.font = `400 ${bodyFont}px 'Segoe UI', sans-serif`
  ctx.fillText(line1, 26, 72)
  ctx.fillText(line2, 26, 95)

  const texture = finishTextTexture(canvas)
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false })
  const sprite = new THREE.Sprite(material)
  const aspect = width / height
  // Same world height as the Stack and Queue modules' empty-state cards
  // — this callout should read as the same scale, not a different one.
  const worldHeight = 0.95
  sprite.scale.set(worldHeight * aspect, worldHeight, 1)
  return sprite
}

/** Empty-state callout: the card above, placed just LEFT of the lane's
 *  NEXT OUT end, plus a thin dashed connector line with a small
 *  arrowhead pointing at slot 0. Capacity-independent (the NEXT OUT end
 *  never moves), so it never needs to be rebuilt when SIZE changes. */
function buildEmptyStateGroup() {
  const group = new THREE.Group()

  const cardX = laneStructureLeftX() - CALLOUT_CLEARANCE * 0.62
  const cardY = BASE_BLOCK_CENTER_Y + 0.72
  const sprite = makeEmptyStateCalloutSprite()
  sprite.position.set(cardX, cardY, 0.3)
  group.add(sprite)

  const start = new THREE.Vector3(cardX + sprite.scale.x * 0.28, cardY - sprite.scale.y * 0.45, 0.3)
  const end = new THREE.Vector3(slotCenterX(0) - BLOCK_WIDTH / 2 - 0.12, BASE_BLOCK_CENTER_Y, BLOCK_DEPTH * 0.15)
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

/**
 * PriorityQueueViewer
 * ---------------------
 * The fourth DSA module: a real 3D Priority Queue — the same connected
 * horizontal-lane chamber architecture QueueViewer uses (a magenta exit
 * gate, a gold entry gate, a transparent canopy joining them), so it
 * reads unmistakably as "a queue" first. The one thing that makes it a
 * PRIORITY queue rather than a plain one: Insert does not always append
 * at the INSERT end. It splices the new element into whichever slot its
 * priority belongs at (see insertionIndexFor in priorityQueueData.js),
 * and every element that needs to make room shifts one slot toward the
 * INSERT end — the same "shift" animation QueueViewer uses when Dequeue
 * compacts the line, just triggered by an Insert landing in the middle
 * instead of only ever by a removal. A small, deliberately subtle
 * per-slot height offset (TIER_STEP_Y) is the only other visual cue —
 * nowhere near a physical staircase step.
 *
 * State model: `elements` (React state, drives the sidebar) and
 * `blockMeshesRef` (the actual Three.js meshes) are BOTH always kept in
 * priority order — slot 0 is ALWAYS the next element Remove would take.
 * `capacity` only ever extends or retracts the lane past the last
 * occupied slot — slot 0 is anchored at a fixed position, so a capacity
 * change never has to move an existing element.
 */
export const PriorityQueueViewer = ({ onBack }) => {
  const containerRef = useRef(null)
  const sceneRef = useRef(null)
  const cameraRef = useRef(null)
  const rendererRef = useRef(null)
  const controlsRef = useRef(null)
  const rafRef = useRef(null)
  const resizeObserverRef = useRef(null)

  const laneGroupRef = useRef(null)
  const ghostGroupRef = useRef(null)
  const emptyStateGroupRef = useRef(null)

  // blockMeshesRef[i] = { mesh, value, priority, insertionOrder,
  // pulseStartedAt }, kept in priority order — mirrors `elements`.
  const blockMeshesRef = useRef([])
  const insertAnimsRef = useRef([]) // in-flight "slide in from INSERT end" animations
  const removeExitAnimsRef = useRef([]) // in-flight "lift and fade out" animations
  const shiftAnimsRef = useRef([]) // in-flight "move to new slot" animations (Insert or Remove)
  const nextOutIndicatorRef = useRef(null)
  const insertIndicatorRef = useRef(null)
  const nextInsertionOrderRef = useRef(0) // monotonically increasing, never reused

  const messageTimeoutRef = useRef(null)
  const peekTimeoutRef = useRef(null)

  const [elements, setElements] = useState([]) // priority order, index 0 = next to remove
  const [capacity, setCapacity] = useState(DEFAULT_PRIORITY_QUEUE_CAPACITY)
  const sizeFitRef = useRef(DEFAULT_PRIORITY_QUEUE_CAPACITY)
  sizeFitRef.current = capacity
  const reportProgress = useModuleProgress('priority_queue', 'dsa')
  const navigate = useNavigate()
  const [inputValue, setInputValue] = useState('')
  const [inputPriority, setInputPriority] = useState('')
  const [selectedTopic, setSelectedTopic] = useState(null)
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)
  const [isBusy, setIsBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const [peekHighlighted, setPeekHighlighted] = useState(false)

  const copy = getPriorityQueueExplorerCopy(selectedTopic)
  const size = elements.length
  const isEmpty = size === 0
  const isFull = size === capacity
  const nextElement = isEmpty ? null : elements[0]

  const showMessage = useCallback((text) => {
    setMessage(text)
    if (messageTimeoutRef.current) clearTimeout(messageTimeoutRef.current)
    messageTimeoutRef.current = setTimeout(() => setMessage(null), 2800)
  }, [])

  // ---------------------------------------------------------------------
  // Scene setup — runs once on mount. Builds the renderer, camera,
  // lighting, controls, the animation loop, and the NEXT OUT / INSERT
  // indicators. The lane itself is NOT built here — the capacity effect
  // below builds it, so there's exactly one place that creates/tears
  // down lane geometry whether it's the first render or a capacity
  // change.
  // ---------------------------------------------------------------------
  useEffect(() => {
    if (!containerRef.current) return
    const container = containerRef.current
    const width = container.clientWidth
    const height = container.clientHeight

    const scene = new THREE.Scene()
    sceneRef.current = scene

    const { target: initialTarget, position: initialPosition } = computeFraming(
      DEFAULT_PRIORITY_QUEUE_CAPACITY,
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

    const controls = new OrbitControls(camera, renderer.domElement)
    configureOrbitControls(controls, renderer.domElement)
    // This viewer reserves the right-hand Explorer in its own framing, so the
    // shared helper may only add the vertical (bottom sheet / toolbar) offset.
    camera.userData.selfFraming = true
    camera.userData.verticalOnly = true
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.minDistance = 3.8
    controls.maxDistance = 65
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

    scene.add(new THREE.AmbientLight(0xffffff, 0.85))
    const magentaLight = new THREE.DirectionalLight(0xd946ef, 1.7)
    magentaLight.position.set(6, 6, 4)
    scene.add(magentaLight)
    const marigoldLight = new THREE.DirectionalLight(0xf59e0b, 1.2)
    marigoldLight.position.set(-5, -3, -4)
    scene.add(marigoldLight)

    // NEXT OUT sits over the fixed slot 0 always. INSERT chases the
    // current highest occupied index each frame — or slot 0 when
    // empty — mirroring QueueViewer's FRONT/REAR indicator convention.
    const nextOutIndicator = makeEndIndicatorGroup('NEXT OUT', NEXT_OUT_COLOR, '#f0abfc')
    nextOutIndicator.position.set(slotCenterX(0), BASE_BLOCK_CENTER_Y + INDICATOR_Y_OFFSET, NEXT_OUT_INDICATOR_Z)
    scene.add(nextOutIndicator)
    nextOutIndicatorRef.current = nextOutIndicator

    // INSERT starts at slot 0 too (an empty queue's only slot is both
    // NEXT OUT and INSERT) — the opposite Z offset keeps it from sitting
    // exactly on top of NEXT OUT in that case.
    const insertIndicator = makeEndIndicatorGroup('INSERT', INSERT_COLOR, '#fef08a')
    insertIndicator.position.set(slotCenterX(0), BASE_BLOCK_CENTER_Y + INDICATOR_Y_OFFSET, INSERT_INDICATOR_Z)
    scene.add(insertIndicator)
    insertIndicatorRef.current = insertIndicator

    const animate = () => {
      rafRef.current = requestAnimationFrame(animate)
      const now = performance.now()
      updateSafeViewOffset(camera, container)

      if (insertAnimsRef.current.length > 0) {
        insertAnimsRef.current = insertAnimsRef.current.filter((anim) => {
          const t = Math.min(1, (now - anim.startedAt) / INSERT_DURATION_MS)
          const eased = easeOutCubic(t)
          anim.mesh.position.lerpVectors(anim.from, anim.to, eased)
          anim.mesh.material.opacity = Math.min(1, eased * 1.3)
          if (t >= 1) {
            anim.mesh.position.copy(anim.to)
            anim.mesh.material.opacity = 1
            return false
          }
          return true
        })
      }

      if (shiftAnimsRef.current.length > 0) {
        shiftAnimsRef.current = shiftAnimsRef.current.filter((anim) => {
          const t = Math.min(1, (now - anim.startedAt) / SHIFT_DURATION_MS)
          anim.mesh.position.lerpVectors(anim.from, anim.to, easeOutCubic(t))
          return t < 1
        })
      }

      if (removeExitAnimsRef.current.length > 0) {
        removeExitAnimsRef.current = removeExitAnimsRef.current.filter((anim) => {
          const t = Math.min(1, (now - anim.startedAt) / REMOVE_EXIT_DURATION_MS)
          const eased = easeOutCubic(t)
          anim.mesh.position.lerpVectors(anim.from, anim.to, eased)
          anim.mesh.material.opacity = 1 - eased
          if (t >= 1) {
            scene.remove(anim.mesh)
            disposeObject3D(anim.mesh)
            return false
          }
          return true
        })
      }

      if (
        insertAnimsRef.current.length === 0 &&
        removeExitAnimsRef.current.length === 0 &&
        shiftAnimsRef.current.length === 0
      ) {
        setIsBusy((busy) => (busy ? false : busy))
      }

      // Persistent NEXT-block glow — the highest-priority element (slot
      // 0) always sits at a brighter baseline emissive than the rest.
      blockMeshesRef.current.forEach((entry, i) => {
        if (entry.pulseStartedAt) return
        const target = i === 0 ? NEXT_EMISSIVE : BASE_EMISSIVE
        entry.mesh.material.emissiveIntensity = THREE.MathUtils.lerp(
          entry.mesh.material.emissiveIntensity,
          target,
          0.12
        )
      })

      const nextEntry = blockMeshesRef.current[0]
      if (nextEntry?.pulseStartedAt) {
        const t = Math.min(1, (now - nextEntry.pulseStartedAt) / PULSE_MS)
        nextEntry.mesh.material.emissiveIntensity = THREE.MathUtils.lerp(
          PEEK_EMISSIVE,
          NEXT_EMISSIVE,
          easeOutCubic(t)
        )
        if (t >= 1) nextEntry.pulseStartedAt = null
      }

      const count = blockMeshesRef.current.length
      if (insertIndicatorRef.current) {
        const targetX = count === 0 ? slotCenterX(0) : slotCenterX(count - 1)
        const targetY = (count === 0 ? blockCenterYFor(0) : blockCenterYFor(count - 1)) + INDICATOR_Y_OFFSET
        insertIndicatorRef.current.position.x = THREE.MathUtils.lerp(
          insertIndicatorRef.current.position.x,
          targetX,
          0.18
        )
        insertIndicatorRef.current.position.y = THREE.MathUtils.lerp(
          insertIndicatorRef.current.position.y,
          targetY,
          0.18
        )
      }

      const ghostGroup = ghostGroupRef.current
      if (ghostGroup) {
        ghostGroup.children.forEach((outline, index) => {
          outline.visible = index >= count
        })
      }

      if (emptyStateGroupRef.current) emptyStateGroupRef.current.visible = count === 0

      controls.update()
      renderer.render(scene, camera)
    }
    animate()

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
      blockMeshesRef.current = []
      insertAnimsRef.current = []
      removeExitAnimsRef.current = []
      shiftAnimsRef.current = []
      laneGroupRef.current = null
      ghostGroupRef.current = null
      emptyStateGroupRef.current = null
      nextOutIndicatorRef.current = null
      insertIndicatorRef.current = null
    }
  }, [])

  // ---------------------------------------------------------------------
  // Lane build/rebuild — runs on mount and every time `capacity`
  // changes thereafter. Existing blocks are never touched here: their
  // slot positions are capacity-independent, so only the lane structure
  // around them and the camera framing need to change.
  // ---------------------------------------------------------------------
  useEffect(() => {
    const scene = sceneRef.current
    if (!scene) return

    if (laneGroupRef.current) {
      scene.remove(laneGroupRef.current)
      disposeObject3D(laneGroupRef.current)
    }
    if (ghostGroupRef.current) {
      scene.remove(ghostGroupRef.current)
      disposeObject3D(ghostGroupRef.current)
    }
    if (emptyStateGroupRef.current) {
      scene.remove(emptyStateGroupRef.current)
      disposeObject3D(emptyStateGroupRef.current)
    }

    const lane = buildLaneGroup(capacity)
    scene.add(lane)
    laneGroupRef.current = lane

    const ghosts = buildSlotGhosts(capacity)
    ghosts.children.forEach((outline, index) => {
      outline.visible = index >= blockMeshesRef.current.length
    })
    scene.add(ghosts)
    ghostGroupRef.current = ghosts

    const emptyState = buildEmptyStateGroup()
    emptyState.visible = blockMeshesRef.current.length === 0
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
  // Operations — Insert / Remove / Peek / Reset.
  // ---------------------------------------------------------------------
  const handleInsert = useCallback(() => {
    if (isBusy) return
    const trimmedValue = inputValue.trim()
    if (trimmedValue === '' || Number.isNaN(Number(trimmedValue))) {
      showMessage('Enter a numeric value to insert.')
      return
    }
    const trimmedPriority = inputPriority.trim()
    const priorityNum = Number(trimmedPriority)
    if (
      trimmedPriority === '' ||
      Number.isNaN(priorityNum) ||
      !Number.isInteger(priorityNum) ||
      priorityNum < 1
    ) {
      showMessage('Enter a whole-number priority of 1 or higher — 1 is the highest priority.')
      return
    }
    if (blockMeshesRef.current.length >= capacity) {
      showMessage('Priority Queue Overflow — maximum capacity reached.')
      return
    }
    const scene = sceneRef.current
    if (!scene) return

    const value = Math.trunc(Number(trimmedValue))
    const priority = priorityNum
    const insertionOrder = nextInsertionOrderRef.current
    nextInsertionOrderRef.current += 1
    const candidate = { value, priority, insertionOrder }

    const oldEntries = blockMeshesRef.current
    const idx = insertionIndexFor(oldEntries, candidate)

    const mesh = createBlockMesh(value, priority, idx)
    const targetPos = slotPosition(idx)
    const spawnX = spawnXFor(capacity)
    const from = new THREE.Vector3(spawnX, targetPos.y, 0)
    mesh.position.copy(from)
    mesh.material.opacity = 0
    scene.add(mesh)

    const newEntry = { mesh, value, priority, insertionOrder, pulseStartedAt: null }
    const newEntries = [...oldEntries.slice(0, idx), newEntry, ...oldEntries.slice(idx)]
    blockMeshesRef.current = newEntries

    setIsBusy(true)
    insertAnimsRef.current.push({ mesh, from, to: targetPos, startedAt: performance.now() })

    // Every existing element at or after the insertion point makes room
    // by moving one slot toward the INSERT end — animated, never a
    // teleport, the same rule QueueViewer's dequeue-compaction shift
    // uses.
    const startedAt = performance.now()
    oldEntries.forEach((entry, oldIndex) => {
      if (oldIndex < idx) return
      shiftAnimsRef.current.push({
        mesh: entry.mesh,
        from: entry.mesh.position.clone(),
        to: slotPosition(oldIndex + 1),
        startedAt,
      })
    })

    setElements(newEntries.map(({ value: v, priority: p, insertionOrder: io }) => ({ value: v, priority: p, insertionOrder: io })))
    setInputValue('')
    setInputPriority('')

    showMessage(`Inserted ${value} with Priority ${priority}.`)
    reportProgress('inserted')
  }, [isBusy, inputValue, inputPriority, capacity, showMessage, reportProgress])

  const handleRemove = useCallback(() => {
    if (isBusy) return
    const current = blockMeshesRef.current
    if (current.length === 0) {
      showMessage('Priority Queue Underflow — queue is empty.')
      return
    }
    const scene = sceneRef.current
    if (!scene) return

    const [exiting, ...rest] = current
    blockMeshesRef.current = rest

    setIsBusy(true)
    const exitFrom = exiting.mesh.position.clone()
    removeExitAnimsRef.current.push({
      mesh: exiting.mesh,
      from: exitFrom,
      to: exitFrom.clone().add(new THREE.Vector3(-2.4, 0.4, 0)),
      startedAt: performance.now(),
    })

    // The line compacts back toward slot 0 (the NEXT OUT end) — every
    // surviving element's index (and therefore its target slot) drops
    // by one.
    const startedAt = performance.now()
    rest.forEach((entry, newIndex) => {
      const to = slotPosition(newIndex)
      if (entry.mesh.position.distanceTo(to) > 0.001) {
        shiftAnimsRef.current.push({ mesh: entry.mesh, from: entry.mesh.position.clone(), to, startedAt })
      }
    })

    const sharedPriorityTie = rest.some((entry) => entry.priority === exiting.priority)
    setElements(rest.map(({ value, priority, insertionOrder }) => ({ value, priority, insertionOrder })))

    showMessage(
      sharedPriorityTie
        ? `Removed ${exiting.value}. It had the highest priority and was next in FIFO order among Priority ${exiting.priority} elements.`
        : `Removed ${exiting.value} because it has the highest priority (Priority ${exiting.priority}).`
    )
    reportProgress('removed')
  }, [isBusy, showMessage, reportProgress])

  const handlePeek = useCallback(() => {
    const current = blockMeshesRef.current
    if (current.length === 0) {
      showMessage('Priority Queue is empty — nothing to peek.')
      return
    }
    const entry = current[0]
    entry.pulseStartedAt = performance.now()

    setPeekHighlighted(true)
    if (peekTimeoutRef.current) clearTimeout(peekTimeoutRef.current)
    peekTimeoutRef.current = setTimeout(() => setPeekHighlighted(false), 2600)

    showMessage(`Next element: ${entry.value} — Priority ${entry.priority}.`)
    reportProgress('peeked')
  }, [showMessage, reportProgress])

  const handleIsEmpty = useCallback(() => {
    showMessage(size === 0 ? 'Priority Queue is Empty.' : 'Priority Queue is Not Empty.')
    reportProgress('checked_state')
  }, [size, showMessage, reportProgress])

  const handleIsFull = useCallback(() => {
    showMessage(size === capacity ? 'Priority Queue is Full.' : 'Priority Queue is Not Full.')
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

  const handleCapacityChange = useCallback(
    (delta) => {
      setCapacity((current) => {
        const next = THREE.MathUtils.clamp(current + delta, MIN_PRIORITY_QUEUE_CAPACITY, MAX_PRIORITY_QUEUE_CAPACITY)
        if (next === current) return current
        const count = blockMeshesRef.current.length
        if (next < current && count > next) {
          showMessage(`Current queue contains ${count} elements. Remove ${count - next} before reducing capacity to ${next}.`)
          return current
        }
        return next
      })
    },
    [showMessage]
  )

  const handleAskAITutor = useCallback(() => {
    navigate('/ai-tutor', { state: { context: { subject: 'DSA', topic: 'Priority Queue' } } })
  }, [navigate])

  const handleReset = useCallback(() => {
    const scene = sceneRef.current
    const camera = cameraRef.current
    const controls = controlsRef.current

    if (scene) {
      blockMeshesRef.current.forEach(({ mesh }) => {
        scene.remove(mesh)
        disposeObject3D(mesh)
      })
      removeExitAnimsRef.current.forEach((anim) => {
        scene.remove(anim.mesh)
        disposeObject3D(anim.mesh)
      })
      insertAnimsRef.current.forEach((anim) => {
        scene.remove(anim.mesh)
        disposeObject3D(anim.mesh)
      })
    }
    blockMeshesRef.current = []
    insertAnimsRef.current = []
    removeExitAnimsRef.current = []
    shiftAnimsRef.current = []
    nextInsertionOrderRef.current = 0

    if (camera && controls) {
      const containerWidth = containerRef.current?.clientWidth ?? 1600
      const containerHeight = containerRef.current?.clientHeight ?? 900
      const { target, position } = computeFraming(capacity, containerWidth / containerHeight, containerWidth)
      if (cameraRef.current) cameraRef.current.userData.userMoved = false
      camera.position.copy(position)
      controls.target.copy(target)
      controls.update()
    }

    setElements([])
    setInputValue('')
    setInputPriority('')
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
    <div className="priority-queue-viewer-wrapper">
      {onBack && (
        <button onClick={onBack} className="priority-queue-back-btn" title="Return to DSA">
          <ArrowLeft size={16} />
          <span>Back to DSA</span>
        </button>
      )}

      {message && <div className="priority-queue-message-banner">{message}</div>}

      <div ref={containerRef} className="priority-queue-canvas-container" />

      {/* Right-side explorer panel */}
      <aside className={`priority-queue-sidebar ${!isSidebarOpen ? 'collapsed' : ''}`}>
        <div className="priority-queue-sidebar-header">
          <button
            className="priority-queue-sidebar-toggle-btn"
            onClick={() => setIsSidebarOpen((v) => !v)}
            title={isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          >
            <BookOpen size={17} color="#d946ef" />
            {isSidebarOpen && <span>Priority Queue Explorer</span>}
          </button>
          {isSidebarOpen && (
            <span className="priority-queue-sidebar-count-badge">
              {size} / {capacity}
            </span>
          )}
        </div>

        {isSidebarOpen && (
          <div className="priority-queue-sidebar-content">
            <p className="priority-queue-summary">{PRIORITY_QUEUE_SUMMARY}</p>

            <div className="priority-queue-rule-card">
              <div className="priority-queue-rule-headline">{PRIORITY_RULE_HEADLINE}</div>
              <ol className="priority-queue-rule-list">
                {PRIORITY_RULE_STEPS.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>

            <div className="priority-queue-state-row">
              <div className="priority-queue-state-cell">
                <div className="priority-queue-state-label">Next Value</div>
                <div className={`priority-queue-state-value ${!nextElement ? 'empty' : ''}`}>
                  {nextElement ? nextElement.value : '—'}
                </div>
              </div>
              <div className="priority-queue-state-cell">
                <div className="priority-queue-state-label">Next Priority</div>
                <div className={`priority-queue-state-value ${!nextElement ? 'empty' : ''}`}>
                  {nextElement ? nextElement.priority : '—'}
                </div>
              </div>
            </div>

            <div className="priority-queue-state-row">
              <div className="priority-queue-state-cell">
                <div className="priority-queue-state-label">Size</div>
                <div className="priority-queue-state-value">{size}</div>
              </div>
              <div className="priority-queue-state-cell">
                <div className="priority-queue-state-label">Capacity</div>
                <div className="priority-queue-state-value">{capacity}</div>
              </div>
            </div>

            <div className="priority-queue-state-row">
              <div className="priority-queue-state-cell priority-queue-state-cell-wide">
                <div className="priority-queue-state-label">Status</div>
                <div className={`priority-queue-state-value ${isEmpty ? 'empty' : ''} ${isFull ? 'full' : ''}`}>
                  {isEmpty ? 'Priority Queue is Empty' : isFull ? 'Priority Queue is Full' : 'Priority Queue is Not Empty'}
                </div>
              </div>
            </div>

            <div className="priority-queue-dimension-section">
              <div className="priority-queue-dimension-section-title">Elements (Priority Order)</div>
              {isEmpty ? (
                <p className="priority-queue-element-empty-note">No elements yet — insert one below.</p>
              ) : (
                <div className="priority-queue-element-strip">
                  {elements.map((el, index) => (
                    <div
                      key={`${el.insertionOrder}`}
                      className={`priority-queue-element-chip ${index === 0 ? 'is-next' : ''}`}
                      title={`Value ${el.value} — Priority ${el.priority}`}
                    >
                      <span className="priority-queue-element-chip-value">{el.value}</span>
                      <span className="priority-queue-element-chip-priority">
                        {index === 0 ? 'NEXT · ' : ''}P{el.priority}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className={`priority-queue-detail-card ${selectedTopic || peekHighlighted ? 'active' : ''}`}>
              <div className="priority-queue-detail-eyebrow">
                <ListOrdered size={12} />
                <span>{copy.eyebrow}</span>
              </div>
              <h3 className="priority-queue-detail-title">{copy.title}</h3>
              <p className="priority-queue-detail-body">{copy.body}</p>
            </div>

            <div className="priority-queue-dimension-section">
              <div className="priority-queue-dimension-section-title">Learn About</div>
              <div className="priority-queue-pill-row">
                {Object.keys(TOPIC_INFO).map((key) => (
                  <button
                    key={key}
                    className={`priority-queue-pill ${selectedTopic === key ? 'active' : ''}`}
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
      <div className="priority-queue-toolbar-container">
        <div className="priority-queue-toolbar-panel">
          <div className="priority-queue-input-group">
            <input
              type="number"
              inputMode="numeric"
              className="priority-queue-value-input"
              placeholder="Value"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleInsert()
              }}
              aria-label="Value to insert"
            />
          </div>
          <div className="priority-queue-input-group">
            <input
              type="number"
              inputMode="numeric"
              min="1"
              step="1"
              className="priority-queue-priority-input"
              placeholder="Priority"
              value={inputPriority}
              onChange={(e) => setInputPriority(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleInsert()
              }}
              aria-label="Priority (1 = highest)"
              title="1 = highest priority"
            />
          </div>
          <button
            className="priority-queue-toolbar-btn"
            onClick={handleInsert}
            disabled={isBusy}
            title="Insert this value at its correct priority position"
          >
            <ArrowDownToLine size={15} />
            <span>Insert</span>
          </button>
          <button
            className="priority-queue-toolbar-btn"
            onClick={handleRemove}
            disabled={isBusy}
            title="Remove the highest-priority element"
          >
            <ArrowUpFromLine size={15} />
            <span>Remove</span>
          </button>
          <button
            className={`priority-queue-toolbar-btn ${peekHighlighted ? 'active' : ''}`}
            onClick={handlePeek}
            title="Look at the highest-priority element without removing it"
          >
            <Eye size={15} />
            <span>Peek</span>
          </button>
          <button
            className="priority-queue-toolbar-btn priority-queue-ai-tutor-btn"
            onClick={handleAskAITutor}
            title="Get help from the AI Tutor on Priority Queue (DSA)"
          >
            <Sparkles size={15} />
            <span>Ask AI Tutor</span>
          </button>

          <div className="priority-queue-toolbar-divider" />

          <button className="priority-queue-toolbar-btn" onClick={handleIsEmpty} title="Check whether the queue is empty">
            <XCircle size={15} />
            <span>Is Empty</span>
          </button>
          <button className="priority-queue-toolbar-btn" onClick={handleIsFull} title="Check whether the queue is full">
            <CheckCircle2 size={15} />
            <span>Is Full</span>
          </button>

          <div className="priority-queue-toolbar-divider" />

          <div className="priority-queue-capacity-group" title="Priority Queue capacity — how many slots the lane holds">
            <span className="priority-queue-capacity-label">Size</span>
            <button
              className="priority-queue-capacity-btn"
              onClick={() => handleCapacityChange(-1)}
              disabled={capacity <= MIN_PRIORITY_QUEUE_CAPACITY}
              title="Decrease capacity"
              aria-label="Decrease priority queue capacity"
            >
              <Minus size={13} />
            </button>
            <span className="priority-queue-capacity-value">{capacity}</span>
            <button
              className="priority-queue-capacity-btn"
              onClick={() => handleCapacityChange(1)}
              disabled={capacity >= MAX_PRIORITY_QUEUE_CAPACITY}
              title="Increase capacity"
              aria-label="Increase priority queue capacity"
            >
              <Plus size={13} />
            </button>
          </div>

          <div className="priority-queue-toolbar-divider" />

          <button
            className="priority-queue-toolbar-btn"
            onClick={handleReset}
            title="Clear the queue and reset the camera"
          >
            <RotateCcw size={15} />
            <span>Reset</span>
          </button>

          <div className="priority-queue-toolbar-divider" />

          <button className="priority-queue-toolbar-btn" onClick={handleZoomIn} title="Zoom in">
            <ZoomIn size={15} />
            <span>Zoom In</span>
          </button>
          <button className="priority-queue-toolbar-btn" onClick={handleZoomOut} title="Zoom out">
            <ZoomOut size={15} />
            <span>Zoom Out</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export default PriorityQueueViewer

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
  ArrowLeftToLine,
  ArrowLeftFromLine,
  ArrowRightToLine,
  ArrowRightFromLine,
  Eye,
  BookOpen,
  XCircle,
  CheckCircle2,
  ArrowLeftRight,
  Sparkles,
  Minus,
  Plus,
} from 'lucide-react'
import {
  MIN_DEQUE_CAPACITY,
  MAX_DEQUE_CAPACITY,
  DEFAULT_DEQUE_CAPACITY,
  DEQUE_SUMMARY,
  TOPIC_INFO,
  getDequeExplorerCopy,
} from '../../data/dequeData'
import { useModuleProgress } from '../../hooks/useModuleProgress'
import './DequeViewer.css'

// ---------------------------------------------------------------------
// Scene geometry — deliberately the SAME numbers as QueueViewer's: a
// Deque is "Linear Queue, but both ends are active" (per spec), not a
// different visual object, so it reuses Queue's exact lane/gate/canopy
// silhouette, block dimensions, and camera language. The lane's length
// tracks a student-configurable `capacity` exactly like Queue's does.
//
// The one real structural difference from Queue: FRONT here is not
// "the end that never changes" — it's "whichever element is currently
// leftmost", and that CAN change (Insert Front, Delete Front). What
// stays fixed is the physical slot 0 itself. Every element's slot index
// is simply its position in the `deque` array (0 = front), so Insert
// Front conceptually shifts every existing element one slot toward the
// rear to make room at slot 0 — the mirror image of Delete Front's
// "line compacts toward the front" shift that Queue already animates
// for Dequeue. Both Insert Rear and Delete Rear behave exactly like
// Queue's Enqueue/Dequeue would if front were pinned — no shift
// required, since they only ever touch the open end.
// ---------------------------------------------------------------------
const BLOCK_WIDTH = 1.3
const BLOCK_HEIGHT = 0.6
const BLOCK_DEPTH = 1.3
const BLOCK_CORNER_RADIUS = 0.15
const SLOT_GAP = 0.34
const SLOT_WIDTH = BLOCK_WIDTH + SLOT_GAP

const BASE_Y = -1.1
const BLOCK_CENTER_Y = BASE_Y + BLOCK_HEIGHT / 2 + 0.14

// Slot 0 (the front-most physical position) never moves regardless of
// capacity — only the rear end (and the lane structure around it)
// extends or retracts as capacity changes, same as Queue.
const FIRST_SLOT_X = 0
const LANE_END_PADDING = 0.85 // clearance from the outermost slot center to that end's gate
const LANE_DEPTH = BLOCK_DEPTH + 0.8
const LANE_THICKNESS = 0.18
// Extra clearance folded into the LEFT framing bound (not the physical
// lane geometry) so the empty-state callout — which sits just left of
// the front end — is never cropped by the default camera framing.
const CALLOUT_CLEARANCE = 1.9

const LANE_TOP_MARGIN = 2.05 // clears the FRONT/REAR indicator groups, the tallest things above the lane
const LANE_BOTTOM_MARGIN = 0.16

// Shared radius for the FRONT/REAR gate arches AND the chamber canopy
// between them — using the exact same radius for all three is what
// makes the canopy read as growing directly out of each gate instead
// of a separate object placed near them.
const CHAMBER_RADIUS = LANE_DEPTH / 2 + 0.12

const SPAWN_LIFT_X = 2.6 // extra distance beyond a gate a new block spawns from before sliding in
const INSERT_DURATION_MS = 460
const DELETE_EXIT_DURATION_MS = 480
const SHIFT_DURATION_MS = 420
const PULSE_MS = 900

// Mostly front-on with a gentle three-quarter tilt — same viewing angle
// as Queue, so the two modules read as the same kind of object from the
// same camera language.
const CAMERA_DIR = new THREE.Vector3(2.2, 2.7, 9.4).normalize()
const CAMERA_FOV_DEG = 45
const CAMERA_VERTICAL_HALF_FOV_RAD = THREE.MathUtils.degToRad(CAMERA_FOV_DEG / 2)
const FRAMING_MARGIN = 1.16 // >1 leaves breathing room beyond an exact "just fits" frame

const BLOCK_COLORS = [0xa21caf, 0xd97706, 0x7e22ce] // magenta / amber / violet, cycling by insertion order
const BASE_EMISSIVE = 0.22
const PEEK_EMISSIVE = 1.6
const FRONT_COLOR = 0xd946ef // magenta — the front gate/indicator
const REAR_COLOR = 0xf59e0b // gold — the rear gate/indicator

function slotCenterX(index) {
  return FIRST_SLOT_X + index * SLOT_WIDTH
}

/** Physical left edge of the lane structure (base plinth + FRONT gate).
 *  Capacity-independent — slot 0 never moves. */
function laneStructureLeftX() {
  return slotCenterX(0) - SLOT_WIDTH / 2 - LANE_END_PADDING
}

/** Physical right edge of the lane structure for a given capacity
 *  (base plinth + REAR gate) — the only structural measurement that
 *  actually depends on capacity. */
function laneRightXFor(capacity) {
  return slotCenterX(capacity - 1) + SLOT_WIDTH / 2 + LANE_END_PADDING
}

/** Left bound used only for camera framing (not for the physical
 *  geometry) — pulled further left than the lane itself so the
 *  empty-state callout beside the front end is always inside frame. */
function framingLeftBoundX() {
  return laneStructureLeftX() - CALLOUT_CLEARANCE
}

/** Spawn point for a new REAR-inserted block — beyond the current
 *  rear gate, so it slides in from outside the lane. Depends on
 *  capacity because the rear gate's position does. */
function spawnRearXFor(capacity) {
  return laneRightXFor(capacity) + SPAWN_LIFT_X
}

/** Spawn point for a new FRONT-inserted block — beyond the front gate.
 *  Capacity-independent, since the front gate never moves. */
function spawnFrontX() {
  return laneStructureLeftX() - SPAWN_LIFT_X
}

// The right-side Deque Explorer panel is a fixed-width overlay (350px
// + 16px offset, see DequeViewer.css) — it doesn't shrink the canvas
// itself, but it does cover part of it, so "centered in the viewport"
// and "centered in the space the student can actually see the deque
// in" are two different points. This is how much of the canvas width
// that panel reserves.
const SIDEBAR_RESERVED_PX = 390

/** Camera position + OrbitControls target that fits the ENTIRE lane —
 *  left end to right end, full width, plus the FRONT/REAR indicators
 *  above it and the empty-state callout beside it — inside the visible
 *  viewport, for the given capacity and aspect ratio. Identical to
 *  QueueViewer's computeFraming: the lane's length is what depends on
 *  capacity, not which operations happen to be in flight, so this only
 *  needs to be recomputed on capacity changes (or Reset), never on
 *  every Insert/Delete. */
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

const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3)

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

/** A rounded/beveled box built from an extruded rounded-rectangle
 *  profile — plain Three.js geometry (Shape + ExtrudeGeometry), no
 *  extra libraries — used for both real deque elements and the lane's
 *  base plinth, so both read as deliberately designed rather than
 *  flat/basic. */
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

/** Builds one deque element: a rounded/beveled "card" with a soft
 *  finish, a thin glowing edge outline, and its value label floating
 *  just above it — the same block-building convention QueueViewer uses,
 *  so the two DSA modules feel like the same kind of object.
 *  `colorSeed` cycles the block's color by insertion order (not by
 *  physical slot index, which shifts around as Insert/Delete Front
 *  happen) so an element's color never changes once created. */
function createBlockMesh(value, colorSeed) {
  const geometry = createRoundedBoxGeometry(BLOCK_WIDTH, BLOCK_HEIGHT, BLOCK_DEPTH, BLOCK_CORNER_RADIUS)
  const material = new THREE.MeshPhysicalMaterial({
    color: BLOCK_COLORS[colorSeed % BLOCK_COLORS.length],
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

  const edgeGeometry = new THREE.EdgesGeometry(geometry, 25)
  const edgeMaterial = new THREE.LineBasicMaterial({ color: 0xfef3c7, transparent: true, opacity: 0.35 })
  const edges = new THREE.LineSegments(edgeGeometry, edgeMaterial)
  mesh.add(edges)

  const label = makeTextSprite(String(value))
  label.position.set(0, BLOCK_HEIGHT / 2 + 0.5, 0)
  mesh.add(label)

  return mesh
}

/** Faint outlines marking every open slot — visible for any slot index
 *  the deque hasn't reached yet (index >= current size), regardless of
 *  whether other slots are occupied, so the full set of available
 *  positions is always legible at a glance. Every occupied slot is
 *  always contiguous starting at slot 0 (front is always physically at
 *  slot 0, rear always at slot `size - 1`), so this exact "index >=
 *  size" visibility rule works whether the last operation was at the
 *  front or the rear — no different from Queue's. */
function buildSlotGhosts(capacity) {
  const group = new THREE.Group()
  const geometry = createRoundedBoxGeometry(BLOCK_WIDTH, BLOCK_HEIGHT, BLOCK_DEPTH, BLOCK_CORNER_RADIUS, {
    curveSegments: 3,
    bevelSegments: 1,
  })
  const edgeGeometry = new THREE.EdgesGeometry(geometry, 30)
  const edgeMaterial = new THREE.LineBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.26 })
  geometry.dispose()

  for (let i = 0; i < capacity; i++) {
    const outline = new THREE.LineSegments(edgeGeometry, edgeMaterial)
    outline.position.set(slotCenterX(i), BLOCK_CENTER_Y, 0)
    group.add(outline)
  }
  return group
}

/** A small half-circle archway spanning the lane's depth, standing at
 *  one end — the "gate" motif marking FRONT and REAR as two distinct,
 *  visually finished, and (unlike Simple Queue) equally ACTIVE ends.
 *  Built from a single half-torus: rotating it 90° about Y turns its
 *  ring plane from XY into ZY, so the arc spans the lane's depth (Z)
 *  and rises in height (Y) with its two "feet" resting on the base —
 *  the same (y, z) parameterization buildChamberCanopy uses below, so
 *  the canopy's cross-section lines up with the gate's silhouette
 *  exactly. */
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
 *  "canopy" swept along the lane from the FRONT gate's X position to
 *  the REAR gate's, using the exact same radius and (y, z) arc profile
 *  as buildGateArch — so instead of looking like a separate glass box
 *  placed near the deque, the canopy reads as the gap between the two
 *  gates simply being filled in, one continuous surface. Left open
 *  along the bottom (never closes into a full tube or cylinder), so
 *  every element inside stays fully visible. Built as a hand-rolled
 *  ruled surface (two rings of points joined into quads) rather than a
 *  rotated/stretched CylinderGeometry, so the profile is guaranteed to
 *  match the gates' point-for-point. */
function buildChamberCanopy(leftX, rightX) {
  const radialSegments = 28
  const positions = []
  const uvs = []
  for (let i = 0; i <= radialSegments; i++) {
    const phi = (i / radialSegments) * Math.PI
    const y = BASE_Y + LANE_THICKNESS / 2 + CHAMBER_RADIUS * Math.sin(phi)
    const z = -CHAMBER_RADIUS * Math.cos(phi)
    positions.push(leftX, y, z, rightX, y, z)
    uvs.push(i / radialSegments, 0, i / radialSegments, 1)
  }
  const indices = []
  for (let i = 0; i < radialSegments; i++) {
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

/** One faint structural rib inside the chamber canopy — the same arc
 *  profile as the canopy/gates, drawn as a thin line rather than a
 *  solid surface, so the canopy reads as a built, ribbed structure
 *  (like a greenhouse frame) rather than a flat translucent sheet. */
function buildChamberRib(x) {
  const points = []
  const segments = 24
  for (let i = 0; i <= segments; i++) {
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

/** The deque "lane": a beveled base plinth running the current
 *  capacity's full length, slim glowing side rails tracing its two long
 *  edges (reads as a guided channel elements travel along), a magenta
 *  FRONT gate / gold REAR gate marking its two — BOTH active — ends,
 *  and a subtle transparent chamber canopy connecting those two gates
 *  into one continuous enclosure. Rebuilt whenever capacity changes
 *  since the lane's length is the one thing that actually depends on
 *  it. */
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

  // Slim side rails along the two long edges — a "guided channel" cue
  // reinforcing that elements travel along this lane.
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

  const frontGate = buildGateArch(FRONT_COLOR)
  frontGate.position.x = left
  group.add(frontGate)

  const rearGate = buildGateArch(REAR_COLOR)
  rearGate.position.x = right
  group.add(rearGate)

  // Transparent chamber canopy connecting the two gates — shares their
  // exact radius/profile so it reads as one continuous enclosure
  // rather than a separate box placed over the lane.
  const canopy = buildChamberCanopy(left, right)
  group.add(canopy)

  // A handful of faint internal ribs, evenly spaced regardless of
  // capacity (never one per slot — that would clutter a large deque) —
  // reinforces "built structure" without adding visual noise.
  ;[0.25, 0.5, 0.75].forEach((t) => {
    group.add(buildChamberRib(left + (right - left) * t))
  })

  return group
}

/** FRONT/REAR indicator: a small glowing arrow pointing straight down
 *  at the relevant slot, with a label above it — the same "arrow
 *  anchors the label to an actual element" convention StackViewer's/
 *  QueueViewer's indicators use. Stays visible even when the deque is
 *  empty, pointing at slot 0 (where the very first Insert Front OR
 *  Insert Rear will land), so the student always knows where the
 *  operations act.
 *
 *  The arrow and label are kept individually addressable via
 *  `group.userData` (not baked into one static layout) because FRONT
 *  and REAR can legitimately point at the SAME slot — whenever the
 *  deque holds exactly one element. When that happens, the per-frame
 *  update in the component nudges this group's arrow/label horizontally
 *  and vertically apart from its counterpart so the two indicators
 *  never overlap while still both visibly anchoring to that one
 *  element (see the "singleSlot" branch in the animation loop). */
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

  group.userData.arrow = arrow
  group.userData.label = sprite
  group.userData.baseLabelY = 0.34
  return group
}

/** Small glassmorphism callout card for the empty-deque state — title +
 *  two body lines, dark translucent background, subtle purple border,
 *  a small gold accent dot. Visually matches QueueViewer's/
 *  StackViewer's empty-state card so the DSA modules feel consistent. */
function makeEmptyStateCalloutSprite() {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const title = 'DEQUE IS EMPTY'
  const line1 = 'No elements are stored.'
  const line2 = 'Insert an element from either'
  const line3 = 'FRONT or REAR to begin.'

  const width = 380
  const height = 152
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
  ctx.font = "700 18px 'Segoe UI', sans-serif"
  ctx.fillText(title, 44, 36)

  ctx.fillStyle = 'rgba(226, 232, 240, 0.85)'
  ctx.font = "400 15px 'Segoe UI', sans-serif"
  ctx.fillText(line1, 26, 68)
  ctx.fillText(line2, 26, 91)
  ctx.fillText(line3, 26, 114)

  const texture = finishTextTexture(canvas)
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false })
  const sprite = new THREE.Sprite(material)
  const aspect = width / height
  const worldHeight = 0.95
  sprite.scale.set(worldHeight * aspect, worldHeight, 1)
  return sprite
}

/** Empty-state callout: the card above, placed just LEFT of the lane's
 *  front end, plus a thin dashed connector line with a small arrowhead
 *  pointing at slot 0 — the same slot both the FRONT and REAR
 *  indicators point to when empty, so it's unambiguous which position
 *  the callout is talking about. Capacity-independent (the front end
 *  never moves), so it never needs to be rebuilt when SIZE changes. */
function buildEmptyStateGroup() {
  const group = new THREE.Group()

  const cardX = laneStructureLeftX() - CALLOUT_CLEARANCE * 0.62
  const cardY = BLOCK_CENTER_Y + 0.72
  const sprite = makeEmptyStateCalloutSprite()
  sprite.position.set(cardX, cardY, 0.3)
  group.add(sprite)

  const start = new THREE.Vector3(cardX + sprite.scale.x * 0.28, cardY - sprite.scale.y * 0.45, 0.3)
  const end = new THREE.Vector3(slotCenterX(0) - BLOCK_WIDTH / 2 - 0.12, BLOCK_CENTER_Y, BLOCK_DEPTH * 0.15)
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
 * DequeViewer
 * -------------
 * A real 3D Double-Ended Queue — a single horizontal lane of blocks
 * running between a magenta FRONT gate and a gold REAR gate, whose
 * length tracks a student-configurable capacity, built with the same
 * Three.js architecture as the improved QueueViewer/PriorityQueueViewer
 * (scene/camera/renderer/OrbitControls set up directly in this
 * component, geometry constants kept at the top of this file, pure
 * content/copy kept in ../../data/dequeData.js) so all the DSA modules
 * feel like the same product at the same level of polish.
 *
 * State model: `deque` (a plain array of numbers, index 0 = front,
 * mirrors Queue's model exactly) is the single source of truth for what
 * the student sees in the sidebar; `blockMeshesRef` mirrors it as
 * actual Three.js meshes, front to rear. `capacity` drives only the
 * lane's length and the camera framing.
 *
 * Because slot X position is simply `slotCenterX(indexInArray)`, and
 * every occupied slot is always the contiguous range [0, size - 1],
 * Insert Rear / Delete Rear behave exactly like Queue's Enqueue/
 * Dequeue (append or trim the open end, no shift). Insert Front /
 * Delete Front are the mirror image: a new element always takes slot
 * 0, so every other element's array index — and therefore its target
 * X — shifts one slot toward the rear (Insert Front) or toward the
 * front (Delete Front, exactly like Queue's Dequeue compaction).
 * FRONT itself is therefore always physically anchored at slot 0 (only
 * REAR's target slot moves as size changes) — the same simplification
 * QueueViewer's FRONT indicator already relies on.
 */
export const DequeViewer = ({ onBack }) => {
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

  const blockMeshesRef = useRef([]) // [{ mesh, value, pulseStartedAt }] front -> rear, mirrors `deque`
  const insertAnimsRef = useRef([]) // in-flight "spawn into slot" animations (either end)
  const deleteExitAnimsRef = useRef([]) // in-flight "exit" animations (either end)
  const shiftAnimsRef = useRef([]) // in-flight "line shifts to open/close slot 0" animations
  const frontIndicatorRef = useRef(null)
  const rearIndicatorRef = useRef(null)
  const messageTimeoutRef = useRef(null)
  const peekFrontTimeoutRef = useRef(null)
  const peekRearTimeoutRef = useRef(null)
  const colorSeedRef = useRef(0) // ever-increasing insertion counter, drives block color cycling

  const [deque, setDeque] = useState([]) // front -> rear
  const [capacity, setCapacity] = useState(DEFAULT_DEQUE_CAPACITY)
  const sizeFitRef = useRef(DEFAULT_DEQUE_CAPACITY)
  sizeFitRef.current = capacity
  const [inputValue, setInputValue] = useState('')
  const reportProgress = useModuleProgress('deque', 'dsa')
  const navigate = useNavigate()
  const [selectedTopic, setSelectedTopic] = useState(null)
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)
  const [isBusy, setIsBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const [peekFrontHighlighted, setPeekFrontHighlighted] = useState(false)
  const [peekRearHighlighted, setPeekRearHighlighted] = useState(false)

  const copy = getDequeExplorerCopy(selectedTopic)
  const front = deque.length > 0 ? deque[0] : null
  const rear = deque.length > 0 ? deque[deque.length - 1] : null
  const size = deque.length
  const isEmpty = size === 0
  const isFull = size >= capacity
  // Whether the Value box currently holds something insertable. Drives
  // the two Insert buttons' disabled state so the toolbar visibly shows
  // that it's waiting for a value, instead of the click silently doing
  // nothing and looking like the button is broken.
  const hasValue = inputValue.trim() !== '' && !Number.isNaN(Number(inputValue.trim()))

  const showMessage = useCallback((text) => {
    setMessage(text)
    if (messageTimeoutRef.current) clearTimeout(messageTimeoutRef.current)
    messageTimeoutRef.current = setTimeout(() => setMessage(null), 2400)
  }, [])

  // ---------------------------------------------------------------------
  // Scene setup — runs once on mount. Builds the renderer, camera,
  // lighting, controls, the animation loop, and the FRONT/REAR
  // indicators. The lane itself (base/rails/gates) is NOT built here —
  // the capacity effect below builds it, so there's exactly one place
  // that creates/tears down lane geometry whether it's the first render
  // or a capacity change.
  // ---------------------------------------------------------------------
  useEffect(() => {
    if (!containerRef.current) return
    const container = containerRef.current
    const width = container.clientWidth
    const height = container.clientHeight

    const scene = new THREE.Scene()
    sceneRef.current = scene

    const { target: initialTarget, position: initialPosition } = computeFraming(
      DEFAULT_DEQUE_CAPACITY,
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
    // every other DSA module's OrbitControls setup, so a mid-Insert/
    // Delete animation is never fighting a camera that's also drifting
    // on its own.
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

    // Lighting — same magenta/marigold two-tone key lighting as the
    // other AR Lab modules.
    scene.add(new THREE.AmbientLight(0xffffff, 0.85))
    const magentaLight = new THREE.DirectionalLight(0xd946ef, 1.7)
    magentaLight.position.set(6, 6, 4)
    scene.add(magentaLight)
    const marigoldLight = new THREE.DirectionalLight(0xf59e0b, 1.2)
    marigoldLight.position.set(-5, -3, -4)
    scene.add(marigoldLight)

    // FRONT / REAR indicators — FRONT sits over the fixed slot 0 always;
    // REAR chases the current last-occupied slot each frame (see the
    // animate loop below). Both stay visible even when empty, pointing
    // at slot 0, so the student always knows where the very first
    // Insert (from either end) will land.
    const frontIndicator = makeEndIndicatorGroup('FRONT', FRONT_COLOR, '#f0abfc')
    frontIndicator.position.set(slotCenterX(0), BLOCK_CENTER_Y + BLOCK_HEIGHT / 2 + 0.42, 0)
    scene.add(frontIndicator)
    frontIndicatorRef.current = frontIndicator

    const rearIndicator = makeEndIndicatorGroup('REAR', REAR_COLOR, '#fef08a')
    rearIndicator.position.set(slotCenterX(0), BLOCK_CENTER_Y + BLOCK_HEIGHT / 2 + 0.42, 0)
    scene.add(rearIndicator)
    rearIndicatorRef.current = rearIndicator

    // ---------------------------------------------------------------------
    // Animation loop — drives OrbitControls damping, in-flight insert/
    // delete/shift animations, both peek pulses, the REAR indicator
    // chasing its target slot, and per-slot ghost/empty-state
    // visibility.
    // ---------------------------------------------------------------------
    const animate = () => {
      rafRef.current = requestAnimationFrame(animate)
      const now = performance.now()
      updateSafeViewOffset(camera, container)

      // Insert (slide-in from FRONT or REAR) animations
      if (insertAnimsRef.current.length > 0) {
        insertAnimsRef.current = insertAnimsRef.current.filter((anim) => {
          const t = Math.min(1, (now - anim.startedAt) / INSERT_DURATION_MS)
          anim.mesh.position.x = THREE.MathUtils.lerp(anim.fromX, anim.toX, easeOutCubic(t))
          if (t >= 1) {
            anim.onComplete?.()
            return false
          }
          return true
        })
      }

      // Shift animations — the line opening/closing slot 0 (Insert
      // Front pushes every other element back; Delete Front compacts
      // them forward again). Purely a target-X lerp, so the same code
      // handles both directions.
      if (shiftAnimsRef.current.length > 0) {
        shiftAnimsRef.current = shiftAnimsRef.current.filter((anim) => {
          const t = Math.min(1, (now - anim.startedAt) / SHIFT_DURATION_MS)
          anim.mesh.position.x = THREE.MathUtils.lerp(anim.fromX, anim.toX, easeOutCubic(t))
          return t < 1
        })
      }

      // Delete (exit, either end) animations
      if (deleteExitAnimsRef.current.length > 0) {
        deleteExitAnimsRef.current = deleteExitAnimsRef.current.filter((anim) => {
          const t = Math.min(1, (now - anim.startedAt) / DELETE_EXIT_DURATION_MS)
          const eased = easeOutCubic(t)
          anim.mesh.position.x = THREE.MathUtils.lerp(anim.fromX, anim.toX, eased)
          anim.mesh.position.y = THREE.MathUtils.lerp(0, 0.9, eased) + BLOCK_CENTER_Y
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
        deleteExitAnimsRef.current.length === 0 &&
        shiftAnimsRef.current.length === 0
      ) {
        setIsBusy((busy) => (busy ? false : busy))
      }

      // Peek pulses — FRONT and REAR can each be peeked independently
      // (and even simultaneously when size === 1, since they're the
      // same element), so every occupied slot with an active pulse
      // decays back to the base emissive glow on its own.
      blockMeshesRef.current.forEach((entry) => {
        if (entry?.pulseStartedAt) {
          const t = Math.min(1, (now - entry.pulseStartedAt) / PULSE_MS)
          entry.mesh.material.emissiveIntensity = THREE.MathUtils.lerp(PEEK_EMISSIVE, BASE_EMISSIVE, easeOutCubic(t))
          if (t >= 1) entry.pulseStartedAt = null
        }
      })

      // FRONT indicator stays fixed over slot 0 always. REAR chases the
      // current last-occupied slot, or slot 0 when empty (the next
      // insertion's destination from either end).
      const count = blockMeshesRef.current.length
      const front_ = frontIndicatorRef.current
      const rear_ = rearIndicatorRef.current
      if (rear_) {
        const rearTargetX = count === 0 ? slotCenterX(0) : slotCenterX(count - 1)
        rear_.position.x = THREE.MathUtils.lerp(rear_.position.x, rearTargetX, 0.18)
      }

      // FRONT and REAR point at the SAME physical slot whenever the
      // deque holds 0 or 1 elements (both empty-state and the
      // single-element case land on slot 0). Left alone, their arrows
      // and labels would sit exactly on top of one another. Rather than
      // moving either indicator off its slot, nudge each one's arrow a
      // little to its own side of that slot and stack REAR's label a
      // little higher than FRONT's — both still visibly anchor to the
      // one element, but neither overlaps the other. With 2+ elements
      // this smoothly relaxes back to the normal centered layout.
      if (front_ && rear_) {
        const singleSlot = count <= 1
        const sideOffset = singleSlot ? 0.26 : 0
        const rearLabelLift = singleSlot ? 0.46 : 0
        const lerpFactor = 0.18

        const frontArrow = front_.userData.arrow
        const frontLabel = front_.userData.label
        const rearArrow = rear_.userData.arrow
        const rearLabel = rear_.userData.label

        if (frontArrow && frontLabel) {
          const targetX = THREE.MathUtils.lerp(frontArrow.position.x, -sideOffset, lerpFactor)
          frontArrow.position.x = targetX
          frontLabel.position.x = targetX
        }
        if (rearArrow && rearLabel) {
          const targetX = THREE.MathUtils.lerp(rearArrow.position.x, sideOffset, lerpFactor)
          rearArrow.position.x = targetX
          rearLabel.position.x = targetX
          rearLabel.position.y = THREE.MathUtils.lerp(
            rearLabel.position.y,
            rear_.userData.baseLabelY + rearLabelLift,
            lerpFactor
          )
        }
      }

      // Per-slot ghost outlines — one per open (not-yet-occupied) slot.
      // Occupied slots are always the contiguous range [0, count - 1].
      const ghostGroup = ghostGroupRef.current
      if (ghostGroup) {
        ghostGroup.children.forEach((outline, index) => {
          outline.visible = index >= count
        })
      }

      // Empty-state callout only shows while the deque is empty.
      if (emptyStateGroupRef.current) emptyStateGroupRef.current.visible = count === 0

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
      blockMeshesRef.current = []
      insertAnimsRef.current = []
      deleteExitAnimsRef.current = []
      shiftAnimsRef.current = []
      laneGroupRef.current = null
      ghostGroupRef.current = null
      emptyStateGroupRef.current = null
      frontIndicatorRef.current = null
      rearIndicatorRef.current = null
    }
  }, [])

  // ---------------------------------------------------------------------
  // Lane build/rebuild — runs on mount (building the default-capacity
  // lane) and every time `capacity` changes thereafter. Existing blocks
  // are never touched here: their slot X positions don't depend on
  // capacity, so only the lane structure around them and the camera
  // framing need to change.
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

    // The callout's card + connector target slot 0, which is
    // capacity-independent, so this group doesn't actually need to be
    // rebuilt per capacity — kept alongside the lane rebuild for a
    // single, easy-to-follow "everything static resets together" flow.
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
  // Operations — Insert Front / Insert Rear / Delete Front / Delete
  // Rear / Peek Front / Peek Rear / Is Empty / Is Full / Reset. Each
  // keeps `deque` (React state, drives the sidebar) and
  // `blockMeshesRef` (actual Three.js meshes) in sync, and animates the
  // mesh rather than snapping it.
  // ---------------------------------------------------------------------
  const handleInsertFront = useCallback(() => {
    if (isBusy) return
    const trimmed = inputValue.trim()
    if (trimmed === '' || Number.isNaN(Number(trimmed))) {
      showMessage('Enter a number to insert.')
      return
    }
    if (blockMeshesRef.current.length >= capacity) {
      showMessage('Deque Overflow — maximum capacity reached.')
      return
    }
    const scene = sceneRef.current
    if (!scene) return

    const value = Math.trunc(Number(trimmed))
    const mesh = createBlockMesh(value, colorSeedRef.current++)
    const spawnX = spawnFrontX()
    mesh.position.set(spawnX, BLOCK_CENTER_Y, 0)
    scene.add(mesh)

    const previousEntries = blockMeshesRef.current
    const entry = { mesh, value, pulseStartedAt: null }
    blockMeshesRef.current = [entry, ...previousEntries]

    setIsBusy(true)
    const startedAt = performance.now()
    insertAnimsRef.current.push({ mesh, fromX: spawnX, toX: slotCenterX(0), startedAt })

    // Every existing element moves one slot toward the rear to make
    // room for the newcomer at slot 0 — the mirror image of Delete
    // Front's compaction shift below.
    previousEntries.forEach((prevEntry, oldIndex) => {
      const toX = slotCenterX(oldIndex + 1)
      shiftAnimsRef.current.push({
        mesh: prevEntry.mesh,
        fromX: prevEntry.mesh.position.x,
        toX,
        startedAt,
      })
    })

    setDeque((prev) => [value, ...prev])
    setInputValue('')
    showMessage(`Inserted ${value} at FRONT.`)
    reportProgress('inserted')
  }, [isBusy, inputValue, capacity, showMessage, reportProgress])

  const handleInsertRear = useCallback(() => {
    if (isBusy) return
    const trimmed = inputValue.trim()
    if (trimmed === '' || Number.isNaN(Number(trimmed))) {
      showMessage('Enter a number to insert.')
      return
    }
    if (blockMeshesRef.current.length >= capacity) {
      showMessage('Deque Overflow — maximum capacity reached.')
      return
    }
    const scene = sceneRef.current
    if (!scene) return

    const value = Math.trunc(Number(trimmed))
    const index = blockMeshesRef.current.length
    const mesh = createBlockMesh(value, colorSeedRef.current++)
    const spawnX = spawnRearXFor(capacity)
    mesh.position.set(spawnX, BLOCK_CENTER_Y, 0)
    scene.add(mesh)

    const entry = { mesh, value, pulseStartedAt: null }
    blockMeshesRef.current = [...blockMeshesRef.current, entry]

    setIsBusy(true)
    insertAnimsRef.current.push({
      mesh,
      fromX: spawnX,
      toX: slotCenterX(index),
      startedAt: performance.now(),
    })

    setDeque((prev) => [...prev, value])
    setInputValue('')
    showMessage(`Inserted ${value} at REAR.`)
    reportProgress('inserted')
  }, [isBusy, inputValue, capacity, showMessage, reportProgress])

  const handleDeleteFront = useCallback(() => {
    if (isBusy) return
    if (blockMeshesRef.current.length === 0) {
      showMessage('Deque Underflow — deque is empty.')
      return
    }
    const scene = sceneRef.current
    if (!scene) return

    const [exiting, ...rest] = blockMeshesRef.current
    blockMeshesRef.current = rest

    setIsBusy(true)
    deleteExitAnimsRef.current.push({
      mesh: exiting.mesh,
      fromX: exiting.mesh.position.x,
      toX: exiting.mesh.position.x - 2.6,
      startedAt: performance.now(),
    })

    // The line compacts toward the front — every surviving element's
    // index (and therefore its target slot) drops by one.
    const startedAt = performance.now()
    rest.forEach((entry, newIndex) => {
      const toX = slotCenterX(newIndex)
      if (Math.abs(entry.mesh.position.x - toX) > 0.001) {
        shiftAnimsRef.current.push({ mesh: entry.mesh, fromX: entry.mesh.position.x, toX, startedAt })
      }
    })

    setDeque((prev) => prev.slice(1))
    showMessage(`Deleted ${exiting.value} from FRONT.`)
    reportProgress('deleted')
  }, [isBusy, showMessage, reportProgress])

  const handleDeleteRear = useCallback(() => {
    if (isBusy) return
    if (blockMeshesRef.current.length === 0) {
      showMessage('Deque Underflow — deque is empty.')
      return
    }
    const scene = sceneRef.current
    if (!scene) return

    const exiting = blockMeshesRef.current[blockMeshesRef.current.length - 1]
    blockMeshesRef.current = blockMeshesRef.current.slice(0, -1)

    setIsBusy(true)
    deleteExitAnimsRef.current.push({
      mesh: exiting.mesh,
      fromX: exiting.mesh.position.x,
      toX: exiting.mesh.position.x + 2.6,
      startedAt: performance.now(),
    })
    // No shift needed — every remaining element already sits in its
    // correct slot (the open end just moved inward by one).

    setDeque((prev) => prev.slice(0, -1))
    showMessage(`Deleted ${exiting.value} from REAR.`)
    reportProgress('deleted')
  }, [isBusy, showMessage, reportProgress])

  const handlePeekFront = useCallback(() => {
    if (blockMeshesRef.current.length === 0) {
      showMessage('Deque is empty — nothing to peek.')
      return
    }
    const entry = blockMeshesRef.current[0]
    entry.pulseStartedAt = performance.now()

    setPeekFrontHighlighted(true)
    if (peekFrontTimeoutRef.current) clearTimeout(peekFrontTimeoutRef.current)
    peekFrontTimeoutRef.current = setTimeout(() => setPeekFrontHighlighted(false), 2600)

    showMessage(`FRONT element is ${entry.value}.`)
    reportProgress('peeked')
  }, [showMessage, reportProgress])

  const handlePeekRear = useCallback(() => {
    if (blockMeshesRef.current.length === 0) {
      showMessage('Deque is empty — nothing to peek.')
      return
    }
    const entry = blockMeshesRef.current[blockMeshesRef.current.length - 1]
    entry.pulseStartedAt = performance.now()

    setPeekRearHighlighted(true)
    if (peekRearTimeoutRef.current) clearTimeout(peekRearTimeoutRef.current)
    peekRearTimeoutRef.current = setTimeout(() => setPeekRearHighlighted(false), 2600)

    showMessage(`REAR element is ${entry.value}.`)
    reportProgress('peeked')
  }, [showMessage, reportProgress])

  const handleIsEmpty = useCallback(() => {
    showMessage(size === 0 ? 'Deque is Empty.' : 'Deque is Not Empty.')
    reportProgress('checked_state')
  }, [size, showMessage, reportProgress])

  const handleIsFull = useCallback(() => {
    showMessage(size >= capacity ? 'Deque is Full.' : 'Deque is Not Full.')
    reportProgress('checked_state')
  }, [size, capacity, showMessage, reportProgress])

  const handleSelectTopic = useCallback(
    (key) => {
      setSelectedTopic((current) => (current === key ? null : key))
      reportProgress('viewed_info')
    },
    [reportProgress]
  )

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

  // Capacity control — +1/-1 per press. Shrinking below the number of
  // elements currently stored is rejected with a message rather than
  // silently dropping the student's data; growing (or shrinking with
  // room to spare) just resizes the lane via the effect above.
  const handleCapacityChange = useCallback(
    (delta) => {
      setCapacity((current) => {
        const next = THREE.MathUtils.clamp(current + delta, MIN_DEQUE_CAPACITY, MAX_DEQUE_CAPACITY)
        if (next === current) return current
        const count = blockMeshesRef.current.length
        if (next < current && count > next) {
          showMessage(`Current deque contains ${count} elements. Remove ${count - next} before reducing capacity to ${next}.`)
          return current
        }
        return next
      })
    },
    [showMessage]
  )

  // Hands off to the app's existing /ai-tutor route (see App.jsx) with
  // the current subject/topic passed as router state, using the exact
  // same navigation mechanism as the other DSA modules' "Ask AI Tutor"
  // buttons.
  const handleAskAITutor = useCallback(() => {
    navigate('/ai-tutor', { state: { context: { subject: 'DSA', topic: 'Deque' } } })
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
      deleteExitAnimsRef.current.forEach((anim) => {
        scene.remove(anim.mesh)
        disposeObject3D(anim.mesh)
      })
    }
    blockMeshesRef.current = []
    insertAnimsRef.current = []
    deleteExitAnimsRef.current = []
    shiftAnimsRef.current = []
    colorSeedRef.current = 0

    if (camera && controls) {
      const containerWidth = containerRef.current?.clientWidth ?? 1600
      const containerHeight = containerRef.current?.clientHeight ?? 900
      const { target, position } = computeFraming(capacity, containerWidth / containerHeight, containerWidth)
      if (cameraRef.current) cameraRef.current.userData.userMoved = false
      camera.position.copy(position)
      controls.target.copy(target)
      controls.update()
    }

    setDeque([])
    setInputValue('')
    setSelectedTopic(null)
    setMessage(null)
    setIsBusy(false)
  }, [capacity])

  useEffect(
    () => () => {
      if (messageTimeoutRef.current) clearTimeout(messageTimeoutRef.current)
      if (peekFrontTimeoutRef.current) clearTimeout(peekFrontTimeoutRef.current)
      if (peekRearTimeoutRef.current) clearTimeout(peekRearTimeoutRef.current)
    },
    []
  )

  return (
    <div className="deque-viewer-wrapper">
      {onBack && (
        <button onClick={onBack} className="deque-back-btn" title="Return to DSA">
          <ArrowLeft size={16} />
          <span>Back to DSA</span>
        </button>
      )}

      {message && <div className="deque-message-banner">{message}</div>}

      <div ref={containerRef} className="deque-canvas-container" />

      {/* Right-side explorer panel */}
      <aside className={`deque-sidebar ${!isSidebarOpen ? 'collapsed' : ''}`}>
        <div className="deque-sidebar-header">
          <button
            className="deque-sidebar-toggle-btn"
            onClick={() => setIsSidebarOpen((v) => !v)}
            title={isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          >
            <BookOpen size={17} color="#d946ef" />
            {isSidebarOpen && <span>Deque Explorer</span>}
          </button>
          {isSidebarOpen && (
            <span className="deque-sidebar-count-badge">
              {size} / {capacity}
            </span>
          )}
        </div>

        {isSidebarOpen && (
          <div className="deque-sidebar-content">
            <p className="deque-summary">{DEQUE_SUMMARY}</p>

            <div className="deque-state-row">
              <div className="deque-state-cell">
                <div className="deque-state-label">Front</div>
                <div className={`deque-state-value ${front === null ? 'empty' : ''}`}>
                  {front === null ? '—' : front}
                </div>
              </div>
              <div className="deque-state-cell">
                <div className="deque-state-label">Rear</div>
                <div className={`deque-state-value ${rear === null ? 'empty' : ''}`}>
                  {rear === null ? '—' : rear}
                </div>
              </div>
            </div>

            <div className="deque-state-row">
              <div className="deque-state-cell">
                <div className="deque-state-label">Size</div>
                <div className="deque-state-value">{size}</div>
              </div>
              <div className="deque-state-cell">
                <div className="deque-state-label">Capacity</div>
                <div className="deque-state-value">{capacity}</div>
              </div>
            </div>

            <div className="deque-state-row">
              <div className="deque-state-cell deque-state-cell-wide">
                <div className="deque-state-label">Status</div>
                <div className={`deque-state-value ${isEmpty ? 'empty' : ''} ${isFull ? 'full' : ''}`}>
                  {isEmpty ? 'Deque is Empty' : isFull ? 'Deque is Full' : 'Deque is Not Empty'}
                </div>
              </div>
            </div>

            {/* Slot-by-slot readout — every physical slot, in index
                order, so occupied vs. empty is just as clear here as it
                is on the lane itself. */}
            <div className="deque-dimension-section">
              <div className="deque-dimension-section-title">Slots</div>
              <div className="deque-slot-strip">
                {Array.from({ length: capacity }, (_, index) => deque[index] ?? null).map((value, index) => (
                  <div
                    key={index}
                    className={[
                      'deque-slot-chip',
                      value === null ? 'empty' : 'occupied',
                      !isEmpty && index === 0 ? 'is-front' : '',
                      !isEmpty && index === size - 1 ? 'is-rear' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    title={value === null ? `Slot ${index} — empty` : `Slot ${index} — ${value}`}
                  >
                    <span className="deque-slot-chip-index">{index}</span>
                    <span className="deque-slot-chip-value">{value === null ? '·' : value}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className={`deque-detail-card ${selectedTopic || peekFrontHighlighted || peekRearHighlighted ? 'active' : ''}`}>
              <div className="deque-detail-eyebrow">
                <ArrowLeftRight size={12} />
                <span>{copy.eyebrow}</span>
              </div>
              <h3 className="deque-detail-title">{copy.title}</h3>
              <p className="deque-detail-body">{copy.body}</p>
            </div>

            <div className="deque-dimension-section">
              <div className="deque-dimension-section-title">Learn About</div>
              <div className="deque-pill-row">
                {Object.keys(TOPIC_INFO).map((key) => (
                  <button
                    key={key}
                    className={`deque-pill ${selectedTopic === key ? 'active' : ''}`}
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

      {/* Bottom controls — grouped into FRONT and REAR clusters so the
          two-ended nature of the deque reads clearly in the controls,
          not just in the 3D scene. */}
      <div className="deque-toolbar-container">
        <div className="deque-toolbar-panel">
          <input
            type="number"
            inputMode="numeric"
            className="deque-value-input"
            placeholder="Value"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={(e) => {
              // A Deque has two insertion ends, so — unlike Queue's Value
              // input, where Enter unambiguously means "enqueue" — Enter
              // must NOT silently pick an end for the student. (Wired to
              // Insert Rear, it caused exactly that: press Enter out of
              // habit, the value lands at REAR and the box clears, so the
              // FRONT button then appears to do nothing.) Instead of
              // failing silently, Enter says which button to press.
              if (e.key === 'Enter') {
                e.preventDefault()
                showMessage('Choose an end: click Insert under FRONT or under REAR.')
              }
            }}
            aria-label="Value to insert"
          />

          <div className="deque-toolbar-group is-front">
            <span className="deque-toolbar-group-label">Front</span>
            <button
              className="deque-toolbar-btn"
              onClick={handleInsertFront}
              disabled={isBusy || !hasValue}
              title={hasValue ? 'Insert this value at the FRONT' : 'Enter a value first, then insert at the FRONT'}
            >
              <ArrowLeftToLine size={15} />
              <span>Insert</span>
            </button>
            <button
              className="deque-toolbar-btn"
              onClick={handleDeleteFront}
              disabled={isBusy}
              title="Remove the FRONT element"
            >
              <ArrowLeftFromLine size={15} />
              <span>Delete</span>
            </button>
            <button
              className={`deque-toolbar-btn ${peekFrontHighlighted ? 'active' : ''}`}
              onClick={handlePeekFront}
              title="Look at the FRONT element without removing it"
            >
              <Eye size={15} />
              <span>Peek</span>
            </button>
          </div>

          <div className="deque-toolbar-divider" />

          <div className="deque-toolbar-group is-rear">
            <span className="deque-toolbar-group-label">Rear</span>
            <button
              className="deque-toolbar-btn"
              onClick={handleInsertRear}
              disabled={isBusy || !hasValue}
              title={hasValue ? 'Insert this value at the REAR' : 'Enter a value first, then insert at the REAR'}
            >
              <ArrowRightToLine size={15} />
              <span>Insert</span>
            </button>
            <button
              className="deque-toolbar-btn"
              onClick={handleDeleteRear}
              disabled={isBusy}
              title="Remove the REAR element"
            >
              <ArrowRightFromLine size={15} />
              <span>Delete</span>
            </button>
            <button
              className={`deque-toolbar-btn ${peekRearHighlighted ? 'active' : ''}`}
              onClick={handlePeekRear}
              title="Look at the REAR element without removing it"
            >
              <Eye size={15} />
              <span>Peek</span>
            </button>
          </div>

          <button
            className="deque-toolbar-btn deque-ai-tutor-btn"
            onClick={handleAskAITutor}
            title="Get help from the AI Tutor on Deque (DSA)"
          >
            <Sparkles size={15} />
            <span>Ask AI Tutor</span>
          </button>

          <div className="deque-toolbar-divider" />

          <button className="deque-toolbar-btn" onClick={handleIsEmpty} title="Check whether the deque is empty">
            <XCircle size={15} />
            <span>Is Empty</span>
          </button>
          <button className="deque-toolbar-btn" onClick={handleIsFull} title="Check whether the deque is full">
            <CheckCircle2 size={15} />
            <span>Is Full</span>
          </button>

          <div className="deque-toolbar-divider" />

          <div className="deque-capacity-group" title="Deque capacity — how many slots the lane holds">
            <span className="deque-capacity-label">Size</span>
            <button
              className="deque-capacity-btn"
              onClick={() => handleCapacityChange(-1)}
              disabled={capacity <= MIN_DEQUE_CAPACITY}
              title="Decrease capacity"
              aria-label="Decrease deque capacity"
            >
              <Minus size={13} />
            </button>
            <span className="deque-capacity-value">{capacity}</span>
            <button
              className="deque-capacity-btn"
              onClick={() => handleCapacityChange(1)}
              disabled={capacity >= MAX_DEQUE_CAPACITY}
              title="Increase capacity"
              aria-label="Increase deque capacity"
            >
              <Plus size={13} />
            </button>
          </div>

          <div className="deque-toolbar-divider" />

          <button className="deque-toolbar-btn" onClick={handleReset} title="Clear the deque and reset the camera">
            <RotateCcw size={15} />
            <span>Reset</span>
          </button>

          <div className="deque-toolbar-divider" />

          <button className="deque-toolbar-btn" onClick={handleZoomIn} title="Zoom in">
            <ZoomIn size={15} />
            <span>Zoom In</span>
          </button>
          <button className="deque-toolbar-btn" onClick={handleZoomOut} title="Zoom out">
            <ZoomOut size={15} />
            <span>Zoom Out</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export default DequeViewer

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
  TABLET_MAX_PX,
} from '../../utils/crispText'
import {
  ArrowLeft,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  ArrowUpToLine,
  ArrowDownFromLine,
  Eye,
  BookOpen,
  Layers3,
  Minus,
  Plus,
  Sparkles,
} from 'lucide-react'
import {
  MIN_STACK_CAPACITY,
  MAX_STACK_CAPACITY,
  DEFAULT_STACK_CAPACITY,
  STACK_SUMMARY,
  TOPIC_INFO,
  getStackExplorerCopy,
} from '../../data/stackData'
import { useModuleProgress } from '../../hooks/useModuleProgress'
import './StackViewer.css'

// ---------------------------------------------------------------------
// Scene geometry — plain numbers, kept together the same way
// busTopologyData's constants are, so the whole layout can be re-tuned
// in one place. Anything that depends on how many slots the chamber
// has (its height, the camera framing, where a pushed block spawns
// from) is written as a function of `capacity` further down, since
// capacity is now a runtime value chosen by the student rather than a
// fixed constant.
// ---------------------------------------------------------------------
const BLOCK_WIDTH = 1.3
const BLOCK_HEIGHT = 0.6
const BLOCK_DEPTH = 1.3
const BLOCK_CORNER_RADIUS = 0.15
const SLOT_GAP = 0.08
const SLOT_HEIGHT = BLOCK_HEIGHT + SLOT_GAP

const BASE_Y = -1.9
const FIRST_SLOT_CENTER_Y = BASE_Y + BLOCK_HEIGHT / 2 + 0.14

const RAIL_OFFSET_X = BLOCK_WIDTH / 2 + 0.16
const RAIL_OFFSET_Z = BLOCK_DEPTH / 2 + 0.16
const RAIL_RADIUS = 0.045
const RIM_RADIUS = 1.28 // radius of the glowing top rim ring, capacity-independent

// Widest point of the chamber (the lower pedestal disc) and the small
// vertical margins the top rim / base pedestal add beyond the
// topmost/bottommost slot — computeFraming below uses these so its
// "does the whole object fit" math matches the actual geometry
// buildChamberGroup draws, instead of guessing.
const CHAMBER_HALF_WIDTH = 1.72
const CHAMBER_TOP_MARGIN = 0.06
const CHAMBER_BOTTOM_MARGIN = 0.16

const CAMERA_FOV_DEG = 45
const CAMERA_VERTICAL_HALF_FOV_RAD = THREE.MathUtils.degToRad(CAMERA_FOV_DEG / 2)
const FRAMING_MARGIN = 1.16 // >1 leaves breathing room beyond an exact "just fits" frame

const SPAWN_LIFT = 1.3 // how far above the chamber's top rim a pushed block spawns from
const PUSH_DURATION_MS = 460
const POP_DURATION_MS = 520
const PULSE_MS = 900

// Fixed viewing direction (unit vector) that the camera always sits
// along, at a distance computed per-capacity — this keeps the same
// three-quarter angle the original fixed camera used, just scaled to
// however tall the chamber currently is.
const CAMERA_DIR = new THREE.Vector3(4.4, 1.22, 6.9).normalize()

const BLOCK_COLORS = [0xa21caf, 0xd97706, 0x7e22ce] // magenta / amber / violet, cycling bottom to top
const BASE_EMISSIVE = 0.22
const PEEK_EMISSIVE = 1.6

function slotCenterY(index) {
  return FIRST_SLOT_CENTER_Y + index * SLOT_HEIGHT
}

/** Chamber height (base to top rim) for a given capacity — the single
 *  source of truth every capacity-dependent measurement below is
 *  derived from. */
function railHeightFor(capacity) {
  const railTopY = FIRST_SLOT_CENTER_Y + (capacity - 1) * SLOT_HEIGHT + BLOCK_HEIGHT / 2 + 0.5
  return railTopY - BASE_Y
}

function spawnYFor(capacity) {
  return BASE_Y + railHeightFor(capacity) + SPAWN_LIFT
}

/** Camera position + OrbitControls target that fits the ENTIRE chamber
 *  (top rim to base pedestal, full width) inside the visible viewport
 *  for the given capacity and aspect ratio — a real "fit object to
 *  frustum" calculation rather than a hand-tuned distance:
 *
 *  1. Get the chamber's actual vertical extent (top rim down to the
 *     base pedestal) and its vertical midpoint — the camera always
 *     targets that midpoint, so the whole object is centered instead
 *     of biased toward one end.
 *  2. Work out how far back the camera needs to be so that half-height
 *     fits inside the camera's vertical half-FOV, and separately how
 *     far back it needs to be so the chamber's width fits inside the
 *     *horizontal* half-FOV (derived from `aspect`, since a perspective
 *     camera's horizontal FOV widens/narrows with aspect while its
 *     vertical FOV stays fixed).
 *  3. Whichever of those two distances is larger is the binding
 *     constraint — use it (with a bit of margin for breathing room) so
 *     neither dimension gets cropped, on any capacity or screen size.
 */
function computeFraming(capacity, aspect = 16 / 9, heightFrac = 1, bounds = null) {
  // `bounds` (optional) is the REAL bounding box of the built chamber group
  // (top rim, rods, pedestal, bottom ring), so framing follows the actual
  // geometry. `aspect` / `heightFrac` describe the AVAILABLE area: its width
  // over the canvas height, and its height over the canvas height (panels,
  // toolbar and Explorer take the rest). On desktop both are the full canvas.
  let topY
  let bottomY
  let halfWidth
  if (bounds && Number.isFinite(bounds.max.y) && Number.isFinite(bounds.min.y)) {
    topY = bounds.max.y
    bottomY = bounds.min.y
    halfWidth = Math.max(bounds.max.x, -bounds.min.x, bounds.max.z, -bounds.min.z, CHAMBER_HALF_WIDTH)
  } else {
    topY = BASE_Y + railHeightFor(capacity) + CHAMBER_TOP_MARGIN
    bottomY = BASE_Y - CHAMBER_BOTTOM_MARGIN
    halfWidth = CHAMBER_HALF_WIDTH
  }
  const halfHeight = (topY - bottomY) / 2
  const centerY = (topY + bottomY) / 2

  // The camera looks slightly down on the stack, so the discs at the top
  // and bottom add a little to its projected height. Only added when the
  // available height is constrained, which keeps desktop framing unchanged.
  const tilt = Math.asin(CAMERA_DIR.y)
  const projectedHalfHeight = heightFrac < 0.999 ? halfHeight * Math.cos(tilt) + halfWidth * Math.sin(tilt) : halfHeight

  const horizontalHalfFovRad = Math.atan(Math.tan(CAMERA_VERTICAL_HALF_FOV_RAD) * Math.max(aspect, 0.05))
  const distanceForHeight = projectedHalfHeight / (Math.tan(CAMERA_VERTICAL_HALF_FOV_RAD) * Math.max(heightFrac, 0.05))
  const distanceForWidth = halfWidth / Math.tan(horizontalHalfFovRad)
  // No upper cap: a tall capacity on a narrow screen must still fit whole.
  const distance = Math.max(Math.max(distanceForHeight, distanceForWidth) * FRAMING_MARGIN, 3.6)

  const target = new THREE.Vector3(0, centerY, 0)
  const position = target.clone().addScaledVector(CAMERA_DIR, distance)
  return { target, position, distance }
}

/** Points the camera at the whole chamber, fitted to the area the panels
 *  leave free (measured by updateSafeViewOffset), and widens the zoom-out
 *  limit so a tall capacity can always be framed completely. */
function frameStackCamera(camera, controls, container, capacity, bounds) {
  const w = container.clientWidth
  const h = container.clientHeight
  if (!w || !h) return
  const free = camera.userData.free
  const aspect = free ? free.freeW / h : w / h
  const heightFrac = free ? free.freeH / h : 1
  let { target, position, distance } = computeFraming(capacity, aspect, heightFrac, bounds)
  // Only when panels/toolbar take part of the canvas (tablet / phone): verify the
  // closed-form distance against a real perspective projection of the whole
  // structure (top rim ring, rods' extent, base pedestal and bottom ring) and
  // back the camera off until every point is inside the free area. Desktop
  // (free area == canvas) keeps the original framing untouched.
  if (free && (window.innerWidth <= TABLET_MAX_PX || free.freeW < w - 1 || free.freeH < h - 1)) {
    const hw = bounds
      ? Math.max(bounds.max.x, -bounds.min.x, bounds.max.z, -bounds.min.z, CHAMBER_HALF_WIDTH)
      : CHAMBER_HALF_WIDTH
    const topY = bounds ? bounds.max.y : target.y + railHeightFor(capacity) / 2
    const bottomY = bounds ? bounds.min.y : BASE_Y - CHAMBER_BOTTOM_MARGIN
    const pts = []
    for (let k = 0; k < 32; k++) {
      const a = (2 * Math.PI * k) / 32
      const c = Math.cos(a)
      const sn = Math.sin(a)
      pts.push({ x: RIM_RADIUS * c, y: topY, z: RIM_RADIUS * sn })
      pts.push({ x: hw * c, y: bottomY, z: hw * sn })
      pts.push({ x: hw * c, y: bottomY + 0.2, z: hw * sn })
    }
    const dir = { x: CAMERA_DIR.x, y: CAMERA_DIR.y, z: CAMERA_DIR.z }
    distance = fitDistanceForPoints(pts, target, dir, distance, free.freeW, free.freeH, h, CAMERA_FOV_DEG)
    position = target.clone().addScaledVector(CAMERA_DIR, distance)
  }
  camera.position.copy(position)
  controls.target.copy(target)
  controls.minDistance = 3.5
  controls.maxDistance = Math.max(17, distance * 1.5)
  controls.update()
}

const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3)

/** Disposes geometries/materials/textures for an object and everything
 *  under it, without touching THREE.Sprite's internally-shared plane
 *  geometry (every Sprite in the app shares one geometry instance, so
 *  disposing it here would force every other label to re-upload). */
function disposeObject3D(root) {
  root.traverse((child) => {
    if ((child.isMesh || child.isLineSegments) && child.geometry) {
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

/** Small floating text label drawn onto a canvas texture — same approach
 *  BusTopologyViewer uses for its node/backbone labels, so every AR Lab
 *  module renders text the same way. Sprites always face the camera. */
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

/** Small glassmorphism callout card for the empty-chamber state — title
 *  + two body lines, dark translucent background, subtle purple
 *  border, a small gold accent dot. Sized to stay compact rather than
 *  dominate the scene. */
function makeEmptyStateCalloutSprite() {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const title = 'STACK IS EMPTY'
  const line1 = 'No elements are stored.'
  const line2 = 'Push a value to begin.'

  const width = 340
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
  ctx.font = "700 18px 'Segoe UI', sans-serif"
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

/** Empty-state callout: the card above, placed to the LEFT of the
 *  chamber (the Stack Explorer sidebar already owns the right side),
 *  plus a thin dashed connector line with a small arrowhead pointing
 *  at the first open slot — the same slot the TOP indicator points to
 *  when empty — so it's visually unambiguous which element the
 *  callout is talking about. Never overlaps the chamber itself. */
function buildEmptyStateGroup() {
  const group = new THREE.Group()

  const cardX = -3.05
  const cardY = slotCenterY(0) + 1.05
  const sprite = makeEmptyStateCalloutSprite()
  sprite.position.set(cardX, cardY, 0.3)
  group.add(sprite)

  const start = new THREE.Vector3(cardX + sprite.scale.x * 0.32, cardY - sprite.scale.y * 0.42, 0.3)
  const end = new THREE.Vector3(-RAIL_OFFSET_X - 0.16, slotCenterY(0) + 0.1, BLOCK_DEPTH * 0.15)
  const mid = new THREE.Vector3((start.x + end.x) / 2, Math.min(start.y, end.y) - 0.22, (start.z + end.z) / 2)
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

/** A rounded/beveled box built from an extruded rounded-rectangle
 *  profile — plain Three.js geometry (Shape + ExtrudeGeometry), no
 *  extra libraries — used for both real stack elements and their
 *  empty-slot ghost outlines, so a block reads as a polished card
 *  rather than a flat BoxGeometry cube. */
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

/** Builds one stack element: a rounded/beveled "card" with a soft
 *  glass-like finish, a thin glowing edge outline, and its value label
 *  floating just in front of it (the label sprite is always
 *  camera-facing, same convention as the node labels in
 *  BusTopologyViewer). */
function createBlockMesh(value, index) {
  const geometry = createRoundedBoxGeometry(BLOCK_WIDTH, BLOCK_HEIGHT, BLOCK_DEPTH, BLOCK_CORNER_RADIUS)
  const material = new THREE.MeshPhysicalMaterial({
    color: BLOCK_COLORS[index % BLOCK_COLORS.length],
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
  label.position.set(0, 0, BLOCK_DEPTH / 2 + 0.5)
  mesh.add(label)

  return mesh
}

/** Faint outlines marking every open slot, only shown while the stack
 *  is empty — a "ghost stack" that answers "how many elements fit
 *  here?" before the student has pushed anything. Built from a
 *  low-detail rounded box (fewer curve/bevel segments than the real
 *  blocks) with a wide EdgesGeometry threshold, so it reads as one
 *  clean rounded-rectangle outline per slot instead of the dense mesh
 *  of tiny bevel facets a full-detail block would produce as a
 *  wireframe. */
function buildEmptySlotGhosts(capacity) {
  const group = new THREE.Group()
  const geometry = createRoundedBoxGeometry(BLOCK_WIDTH, BLOCK_HEIGHT, BLOCK_DEPTH, BLOCK_CORNER_RADIUS, {
    curveSegments: 3,
    bevelSegments: 1,
  })
  const edgeGeometry = new THREE.EdgesGeometry(geometry, 30)
  const edgeMaterial = new THREE.LineBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.28 })
  geometry.dispose() // EdgesGeometry copies the vertex data it needs; the source can go

  for (let i = 0; i < capacity; i++) {
    const outline = new THREE.LineSegments(edgeGeometry, edgeMaterial)
    outline.position.set(0, slotCenterY(i), 0)
    group.add(outline)
  }
  return group
}

/** The stack "chamber": a beveled two-tier pedestal, a softly glowing
 *  base ring, the four support struts (rods), and a glowing top rim
 *  that marks the capacity ceiling. Deliberately no enclosing glass —
 *  just the pedestal, rods, and rim the original design used, refined
 *  rather than replaced with a different kind of object. */
function buildChamberGroup(capacity) {
  const group = new THREE.Group()
  const railHeight = railHeightFor(capacity)
  const railTopY = BASE_Y + railHeight

  const baseLower = new THREE.Mesh(
    new THREE.CylinderGeometry(1.58, 1.72, 0.14, 48),
    new THREE.MeshStandardMaterial({ color: 0x1c1030, metalness: 0.55, roughness: 0.4 })
  )
  baseLower.position.set(0, BASE_Y - 0.09, 0)
  group.add(baseLower)

  const baseUpper = new THREE.Mesh(
    new THREE.CylinderGeometry(1.36, 1.48, 0.12, 48),
    new THREE.MeshStandardMaterial({
      color: 0x2a1745,
      metalness: 0.65,
      roughness: 0.3,
      emissive: 0xd946ef,
      emissiveIntensity: 0.16,
    })
  )
  baseUpper.position.set(0, BASE_Y + 0.02, 0)
  group.add(baseUpper)

  const baseRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.38, 0.03, 12, 48),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      metalness: 0.8,
      roughness: 0.2,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.55,
    })
  )
  baseRing.rotation.x = Math.PI / 2
  baseRing.position.set(0, BASE_Y + 0.09, 0)
  group.add(baseRing)

  // The four support rods (struts) — same role and position as the
  // original design's rods, just with a slightly richer material.
  const strutGeometry = new THREE.CylinderGeometry(RAIL_RADIUS, RAIL_RADIUS, railHeight, 12)
  const strutMaterial = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    metalness: 0.75,
    roughness: 0.2,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.38,
    transparent: true,
    opacity: 0.7,
  })
  ;[
    [RAIL_OFFSET_X, RAIL_OFFSET_Z],
    [-RAIL_OFFSET_X, RAIL_OFFSET_Z],
    [RAIL_OFFSET_X, -RAIL_OFFSET_Z],
    [-RAIL_OFFSET_X, -RAIL_OFFSET_Z],
  ].forEach(([x, z]) => {
    const strut = new THREE.Mesh(strutGeometry, strutMaterial)
    strut.position.set(x, BASE_Y + railHeight / 2, z)
    group.add(strut)
  })

  // Top rim — glowing ring marking the capacity ceiling.
  const topRing = new THREE.Mesh(
    new THREE.TorusGeometry(RIM_RADIUS, 0.032, 12, 40),
    new THREE.MeshStandardMaterial({
      color: 0xd946ef,
      metalness: 0.7,
      roughness: 0.2,
      emissive: 0xd946ef,
      emissiveIntensity: 0.5,
    })
  )
  topRing.rotation.x = Math.PI / 2
  topRing.position.set(0, railTopY, 0)
  group.add(topRing)

  return group
}

/** TOP indicator: a small glowing arrow that points straight down at
 *  the current top element, with a "TOP" label above it — makes the
 *  relationship between the label and the actual element explicit,
 *  instead of a floating "TOP ▾" caption with nothing to anchor it.
 *  Stays visible even when the stack is empty, pointing at the first
 *  open slot, so the student always knows where the next Push lands. */
function makeTopIndicatorGroup() {
  const group = new THREE.Group()

  const arrow = new THREE.Mesh(
    new THREE.ConeGeometry(0.09, 0.22, 16),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      metalness: 0.6,
      roughness: 0.25,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.7,
    })
  )
  arrow.rotation.x = Math.PI
  arrow.position.set(0, -0.06, 0)
  group.add(arrow)
  group.userData.arrow = arrow

  const label = makeTextSprite('TOP', { color: '#fef08a', scale: 0.75 })
  label.position.set(0, 0.34, 0)
  group.add(label)

  return group
}

/**
 * StackViewer
 * ------------
 * The first DSA module: a real 3D Stack — a vertical column of blocks
 * inside a polished glass-and-strut chamber whose height tracks a
 * student-configurable capacity, built with the same Three.js
 * architecture as the Computer Networks viewers (scene/camera/renderer/
 * OrbitControls set up directly in this component, geometry constants
 * kept at the top of this file, pure content/copy kept in
 * ../../data/stackData.js) so it feels like part of the same product.
 *
 * State model: `stack` (a plain array of numbers, index 0 = bottom) is
 * the single source of truth for what the student sees in the sidebar;
 * `blockMeshesRef` mirrors it as actual Three.js meshes in the scene.
 * `capacity` is a separate piece of state driving only the chamber's
 * geometry and framing — block slot positions themselves never depend
 * on capacity, so changing capacity never has to move an existing
 * block, only resize the container around it. Push/Pop update both
 * `stack` and the meshes together, animating the mesh into or out of
 * place rather than snapping it — the same "animate, don't teleport"
 * convention BusTopologyViewer uses for its traveling signal packets.
 *
 * Only Stack is implemented here — no Queue/Linked List/Tree/etc. A
 * future DSA visualization would plug into ARLab.jsx next to this one
 * the same way this one plugs in next to the topology viewers.
 */
export const StackViewer = ({ onBack }) => {
  const containerRef = useRef(null)
  const sceneRef = useRef(null)
  const cameraRef = useRef(null)
  const rendererRef = useRef(null)
  const controlsRef = useRef(null)
  const rafRef = useRef(null)
  const resizeObserverRef = useRef(null)

  const chamberGroupRef = useRef(null)
  const ghostGroupRef = useRef(null)
  const emptyStateGroupRef = useRef(null)

  const blockMeshesRef = useRef([]) // [{ mesh, value }] bottom -> top, mirrors `stack`
  const pushAnimsRef = useRef([]) // in-flight push (drop-in) animations
  const popAnimsRef = useRef([]) // in-flight pop (exit) animations
  const topIndicatorRef = useRef(null)
  const messageTimeoutRef = useRef(null)
  const peekTimeoutRef = useRef(null)

  const [stack, setStack] = useState([]) // bottom -> top
  const [capacity, setCapacity] = useState(DEFAULT_STACK_CAPACITY)
  const capacityRef = useRef(DEFAULT_STACK_CAPACITY)
  const chamberBoundsRef = useRef(null)
  capacityRef.current = capacity
  const [inputValue, setInputValue] = useState('')
  const [selectedTopic, setSelectedTopic] = useState(null)
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)
  const [isBusy, setIsBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const [peekHighlighted, setPeekHighlighted] = useState(false)
  const reportProgress = useModuleProgress('stack', 'dsa')
  const navigate = useNavigate()

  const copy = getStackExplorerCopy(selectedTopic)
  const top = stack.length > 0 ? stack[stack.length - 1] : null
  const isEmpty = stack.length === 0

  const showMessage = useCallback((text) => {
    setMessage(text)
    if (messageTimeoutRef.current) clearTimeout(messageTimeoutRef.current)
    messageTimeoutRef.current = setTimeout(() => setMessage(null), 2200)
  }, [])

  // ---------------------------------------------------------------------
  // Scene setup — runs once on mount. Builds the renderer, camera,
  // lighting, controls, the animation loop, and the TOP indicator.
  // The chamber itself (base/glass/struts/rim) is NOT built here — the
  // capacity effect below builds it, so there's exactly one place that
  // creates/tears down chamber geometry whether it's the first render
  // or a capacity change.
  // ---------------------------------------------------------------------
  useEffect(() => {
    if (!containerRef.current) return
    const container = containerRef.current
    const width = container.clientWidth
    const height = container.clientHeight

    const scene = new THREE.Scene()
    sceneRef.current = scene

    const { target: initialTarget, position: initialPosition } = computeFraming(DEFAULT_STACK_CAPACITY, width / height)
    const camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEG, width / height, 0.1, 100)
    camera.position.copy(initialPosition)
    cameraRef.current = camera
    camera.userData.selfFraming = true // Stack frames itself from its real bounds (frameStackCamera)

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setSize(width, height)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.1
    container.appendChild(renderer.domElement)
    initTextQuality(renderer)
    rendererRef.current = renderer

    // Manual rotate/zoom/pan only — no ambient auto-rotate, matching the
    // existing CoaxialCableViewer's OrbitControls setup rather than the
    // topology viewers' idle auto-spin, so a mid-Push/Pop animation is
    // never fighting a camera that's also drifting on its own.
    const controls = new OrbitControls(camera, renderer.domElement)
    configureOrbitControls(controls, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.minDistance = 3.5
    controls.maxDistance = 17
    controls.target.copy(initialTarget)
    controlsRef.current = controls
    // Re-fit whenever the free canvas area changes: window resize, the
    // Explorer opening/closing, the toolbar wrapping.
    camera.userData.onAvailChange = () =>
      frameStackCamera(camera, controls, container, capacityRef.current, chamberBoundsRef.current)

    // Lighting — same magenta/marigold two-tone key lighting as the
    // other AR Lab modules.
    scene.add(new THREE.AmbientLight(0xffffff, 0.85))
    const magentaLight = new THREE.DirectionalLight(0xd946ef, 1.7)
    magentaLight.position.set(6, 6, 4)
    scene.add(magentaLight)
    const marigoldLight = new THREE.DirectionalLight(0xf59e0b, 1.2)
    marigoldLight.position.set(-5, -3, -4)
    scene.add(marigoldLight)

    // TOP indicator — arrow + label group that chases the current top
    // slot each frame (see the animate loop below).
    const topIndicator = makeTopIndicatorGroup()
    topIndicator.visible = true
    topIndicator.position.y = slotCenterY(0) + BLOCK_HEIGHT / 2 + 0.42 // starts pointing at the first slot
    scene.add(topIndicator)
    topIndicatorRef.current = topIndicator

    // ---------------------------------------------------------------------
    // Animation loop — drives OrbitControls damping, in-flight push/pop
    // animations, the peek pulse, and the TOP indicator's chase toward
    // its target slot.
    // ---------------------------------------------------------------------
    const animate = () => {
      rafRef.current = requestAnimationFrame(animate)
      const now = performance.now()
      updateSafeViewOffset(camera, container)

      // Push (drop-in) animations
      if (pushAnimsRef.current.length > 0) {
        pushAnimsRef.current = pushAnimsRef.current.filter((anim) => {
          const t = Math.min(1, (now - anim.startedAt) / PUSH_DURATION_MS)
          anim.mesh.position.y = THREE.MathUtils.lerp(anim.fromY, anim.toY, easeOutCubic(t))
          if (t >= 1) {
            anim.onComplete?.()
            return false
          }
          return true
        })
      }

      // Pop (exit) animations
      if (popAnimsRef.current.length > 0) {
        popAnimsRef.current = popAnimsRef.current.filter((anim) => {
          const t = Math.min(1, (now - anim.startedAt) / POP_DURATION_MS)
          const eased = easeOutCubic(t)
          anim.mesh.position.y = THREE.MathUtils.lerp(anim.fromY, anim.toY, eased)
          anim.mesh.position.x = THREE.MathUtils.lerp(0, 2.6, eased)
          anim.mesh.material.opacity = 1 - eased
          if (t >= 1) {
            scene.remove(anim.mesh)
            disposeObject3D(anim.mesh)
            return false
          }
          return true
        })
      }

      if (pushAnimsRef.current.length === 0 && popAnimsRef.current.length === 0) {
        setIsBusy((busy) => (busy ? false : busy))
      }

      // Peek pulse — decays back to the base emissive glow on its own,
      // applied to both the top block and the TOP indicator's arrow.
      const topEntry = blockMeshesRef.current[blockMeshesRef.current.length - 1]
      if (topEntry?.pulseStartedAt) {
        const t = Math.min(1, (now - topEntry.pulseStartedAt) / PULSE_MS)
        const eased = easeOutCubic(t)
        topEntry.mesh.material.emissiveIntensity = THREE.MathUtils.lerp(PEEK_EMISSIVE, BASE_EMISSIVE, eased)
        const arrow = topIndicatorRef.current?.userData.arrow
        if (arrow) arrow.material.emissiveIntensity = THREE.MathUtils.lerp(1.9, 0.7, eased)
        if (t >= 1) topEntry.pulseStartedAt = null
      }

      // TOP indicator — chases the current top slot. While the stack is
      // empty there's no top element yet, so it points at the first
      // open slot instead of hiding: "the next pushed element will
      // appear here" — the same slot the empty-state callout's
      // connector line points to.
      const indicator = topIndicatorRef.current
      if (indicator) {
        const count = blockMeshesRef.current.length
        indicator.visible = true
        const targetIndex = count === 0 ? 0 : count - 1
        const targetY = slotCenterY(targetIndex) + BLOCK_HEIGHT / 2 + 0.42
        indicator.position.y = THREE.MathUtils.lerp(indicator.position.y, targetY, 0.18)
      }

      // Empty-state ghosts + callout only show while the stack is empty.
      const emptyNow = blockMeshesRef.current.length === 0
      if (ghostGroupRef.current) ghostGroupRef.current.visible = emptyNow
      if (emptyStateGroupRef.current) emptyStateGroupRef.current.visible = emptyNow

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
      pushAnimsRef.current = []
      popAnimsRef.current = []
      chamberGroupRef.current = null
      ghostGroupRef.current = null
      emptyStateGroupRef.current = null
      topIndicatorRef.current = null
    }
  }, [])

  // ---------------------------------------------------------------------
  // Chamber build/rebuild — runs on mount (building the capacity-8
  // default chamber) and every time `capacity` changes thereafter.
  // Existing blocks are never touched here: their slot Y positions are
  // capacity-independent, so only the surrounding container geometry
  // and the camera framing need to change.
  // ---------------------------------------------------------------------
  useEffect(() => {
    const scene = sceneRef.current
    if (!scene) return

    if (chamberGroupRef.current) {
      scene.remove(chamberGroupRef.current)
      disposeObject3D(chamberGroupRef.current)
    }
    if (ghostGroupRef.current) {
      scene.remove(ghostGroupRef.current)
      disposeObject3D(ghostGroupRef.current)
    }
    if (emptyStateGroupRef.current) {
      scene.remove(emptyStateGroupRef.current)
      disposeObject3D(emptyStateGroupRef.current)
    }

    const chamber = buildChamberGroup(capacity)
    scene.add(chamber)
    chamberGroupRef.current = chamber

    const ghosts = buildEmptySlotGhosts(capacity)
    ghosts.visible = blockMeshesRef.current.length === 0
    scene.add(ghosts)
    ghostGroupRef.current = ghosts

    // The callout's card + connector target the first slot, which is
    // capacity-independent, so this group doesn't actually need to be
    // rebuilt per capacity — kept alongside the chamber rebuild for a
    // single, easy-to-follow "everything static resets together" flow.
    const emptyState = buildEmptyStateGroup()
    emptyState.visible = blockMeshesRef.current.length === 0
    scene.add(emptyState)
    emptyStateGroupRef.current = emptyState

    chamberBoundsRef.current = new THREE.Box3().setFromObject(chamber)

    const camera = cameraRef.current
    const controls = controlsRef.current
    if (camera && controls && containerRef.current) {
      updateSafeViewOffset(camera, containerRef.current, true) // refreshes the free area (calls onAvailChange)
      frameStackCamera(camera, controls, containerRef.current, capacity, chamberBoundsRef.current)
    }
  }, [capacity])

  // ---------------------------------------------------------------------
  // Operations — Push / Pop / Peek / Reset. Each keeps `stack` (React
  // state, drives the sidebar) and `blockMeshesRef` (actual Three.js
  // meshes) in sync, and animates the mesh rather than snapping it.
  // ---------------------------------------------------------------------
  const handlePush = useCallback(() => {
    if (isBusy) return
    const trimmed = inputValue.trim()
    if (trimmed === '' || Number.isNaN(Number(trimmed))) {
      showMessage('Enter a number to push.')
      return
    }
    if (blockMeshesRef.current.length >= capacity) {
      showMessage('Stack Overflow — maximum capacity reached.')
      return
    }
    const scene = sceneRef.current
    if (!scene) return

    const value = Math.trunc(Number(trimmed))
    const index = blockMeshesRef.current.length
    const mesh = createBlockMesh(value, index)
    mesh.position.set(0, spawnYFor(capacity), 0)
    scene.add(mesh)

    const entry = { mesh, value, pulseStartedAt: null }
    blockMeshesRef.current = [...blockMeshesRef.current, entry]

    setIsBusy(true)
    pushAnimsRef.current.push({
      mesh,
      fromY: spawnYFor(capacity),
      toY: slotCenterY(index),
      startedAt: performance.now(),
    })

    setStack((prev) => [...prev, value])
    setInputValue('')
    reportProgress('pushed')
  }, [isBusy, inputValue, capacity, showMessage, reportProgress])

  const handlePop = useCallback(() => {
    if (isBusy) return
    if (blockMeshesRef.current.length === 0) {
      showMessage('Stack Underflow — stack is empty.')
      return
    }
    const scene = sceneRef.current
    if (!scene) return

    const entry = blockMeshesRef.current[blockMeshesRef.current.length - 1]
    blockMeshesRef.current = blockMeshesRef.current.slice(0, -1)

    setIsBusy(true)
    popAnimsRef.current.push({
      mesh: entry.mesh,
      fromY: entry.mesh.position.y,
      toY: entry.mesh.position.y + 0.9,
      startedAt: performance.now(),
    })

    setStack((prev) => prev.slice(0, -1))
    reportProgress('popped')
  }, [isBusy, showMessage, reportProgress])

  const handlePeek = useCallback(() => {
    if (blockMeshesRef.current.length === 0) {
      showMessage('Stack is empty — nothing to peek.')
      return
    }
    const entry = blockMeshesRef.current[blockMeshesRef.current.length - 1]
    entry.pulseStartedAt = performance.now()

    setPeekHighlighted(true)
    if (peekTimeoutRef.current) clearTimeout(peekTimeoutRef.current)
    peekTimeoutRef.current = setTimeout(() => setPeekHighlighted(false), 2600)
    reportProgress('peeked')
  }, [showMessage, reportProgress])

  // Hands off to the app's existing /ai-tutor route (see App.jsx) with
  // the current subject/topic passed as router state, so a student who
  // gets stuck can jump straight into a conversation that already knows
  // they were looking at Stack in DSA — no new AI backend involved.
  const handleAskAITutor = useCallback(() => {
    navigate('/ai-tutor', { state: { context: { subject: 'DSA', topic: 'Stack' } } })
  }, [navigate])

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

  // Capacity control — +1/-1 per press. Shrinking below the number of
  // elements currently on the stack is rejected with a message rather
  // than silently dropping the student's data; growing (or shrinking
  // with room to spare) just resizes the chamber via the effect above.
  const handleCapacityChange = useCallback(
    (delta) => {
      setCapacity((current) => {
        const next = THREE.MathUtils.clamp(current + delta, MIN_STACK_CAPACITY, MAX_STACK_CAPACITY)
        if (next === current) return current
        const count = blockMeshesRef.current.length
        if (next < current && count > next) {
          showMessage(`Current stack contains ${count} elements. Remove ${count - next} before reducing capacity to ${next}.`)
          return current
        }
        return next
      })
    },
    [showMessage]
  )

  const handleReset = useCallback(() => {
    const scene = sceneRef.current
    const camera = cameraRef.current
    const controls = controlsRef.current

    if (scene) {
      blockMeshesRef.current.forEach(({ mesh }) => {
        scene.remove(mesh)
        disposeObject3D(mesh)
      })
      popAnimsRef.current.forEach((anim) => {
        scene.remove(anim.mesh)
        disposeObject3D(anim.mesh)
      })
    }
    blockMeshesRef.current = []
    pushAnimsRef.current = []
    popAnimsRef.current = []

    if (camera && controls && containerRef.current) {
      frameStackCamera(camera, controls, containerRef.current, capacity, chamberBoundsRef.current)
    }

    setStack([])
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
    <div className="stack-viewer-wrapper">
      {onBack && (
        <button onClick={onBack} className="stack-back-btn" title="Return to DSA">
          <ArrowLeft size={16} />
          <span>Back to DSA</span>
        </button>
      )}

      {message && <div className="stack-message-banner">{message}</div>}

      <div ref={containerRef} className="stack-canvas-container" />

      {/* Right-side explorer panel */}
      <aside className={`stack-sidebar ${!isSidebarOpen ? 'collapsed' : ''}`}>
        <div className="stack-sidebar-header">
          <button
            className="stack-sidebar-toggle-btn"
            onClick={() => setIsSidebarOpen((v) => !v)}
            title={isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          >
            <BookOpen size={17} color="#d946ef" />
            {isSidebarOpen && <span>Stack Explorer</span>}
          </button>
          {isSidebarOpen && (
            <span className="stack-sidebar-count-badge">
              {stack.length} / {capacity}
            </span>
          )}
        </div>

        {isSidebarOpen && (
          <div className="stack-sidebar-content">
            <p className="stack-summary">{STACK_SUMMARY}</p>

            <div className="stack-state-row">
              <div className="stack-state-cell">
                <div className="stack-state-label">Top</div>
                <div className={`stack-state-value ${top === null ? 'empty' : ''}`}>
                  {top === null ? '—' : top}
                </div>
              </div>
              <div className="stack-state-cell">
                <div className="stack-state-label">Status</div>
                <div className={`stack-state-value ${isEmpty ? 'empty' : ''}`}>
                  {isEmpty ? 'Stack is Empty' : 'Stack is Not Empty'}
                </div>
              </div>
            </div>

            <div className={`stack-detail-card ${selectedTopic || peekHighlighted ? 'active' : ''}`}>
              <div className="stack-detail-eyebrow">
                <Layers3 size={12} />
                <span>{copy.eyebrow}</span>
              </div>
              <h3 className="stack-detail-title">{copy.title}</h3>
              <p className="stack-detail-body">{copy.body}</p>
            </div>

            <div className="stack-dimension-section">
              <div className="stack-dimension-section-title">Learn About</div>
              <div className="stack-pill-row">
                {Object.keys(TOPIC_INFO).map((key) => (
                  <button
                    key={key}
                    className={`stack-pill ${selectedTopic === key ? 'active' : ''}`}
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
      <div className="stack-toolbar-container">
        <div className="stack-toolbar-panel">
          <input
            type="number"
            inputMode="numeric"
            className="stack-value-input"
            placeholder="Value"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handlePush()
            }}
            aria-label="Value to push"
          />
          <button
            className="stack-toolbar-btn"
            onClick={handlePush}
            disabled={isBusy}
            title="Push this value onto the top of the stack"
          >
            <ArrowDownFromLine size={15} />
            <span>Push</span>
          </button>
          <button
            className="stack-toolbar-btn"
            onClick={handlePop}
            disabled={isBusy}
            title="Remove the top element"
          >
            <ArrowUpToLine size={15} />
            <span>Pop</span>
          </button>
          <button
            className={`stack-toolbar-btn ${peekHighlighted ? 'active' : ''}`}
            onClick={handlePeek}
            title="Look at the top element without removing it"
          >
            <Eye size={15} />
            <span>Peek</span>
          </button>
          <button
            className="stack-toolbar-btn stack-ai-tutor-btn"
            onClick={handleAskAITutor}
            title="Get help from the AI Tutor on Stack (DSA)"
          >
            <Sparkles size={15} />
            <span>Ask AI Tutor</span>
          </button>

          <div className="stack-toolbar-divider" />

          <div className="stack-capacity-group" title="Stack capacity — how many elements the chamber holds">
            <span className="stack-capacity-label">Size</span>
            <button
              className="stack-capacity-btn"
              onClick={() => handleCapacityChange(-1)}
              disabled={capacity <= MIN_STACK_CAPACITY}
              title="Decrease capacity"
              aria-label="Decrease stack capacity"
            >
              <Minus size={13} />
            </button>
            <span className="stack-capacity-value">{capacity}</span>
            <button
              className="stack-capacity-btn"
              onClick={() => handleCapacityChange(1)}
              disabled={capacity >= MAX_STACK_CAPACITY}
              title="Increase capacity"
              aria-label="Increase stack capacity"
            >
              <Plus size={13} />
            </button>
          </div>

          <div className="stack-toolbar-divider" />

          <button className="stack-toolbar-btn" onClick={handleReset} title="Clear the stack and reset the camera">
            <RotateCcw size={15} />
            <span>Reset</span>
          </button>

          <div className="stack-toolbar-divider" />

          <button className="stack-toolbar-btn" onClick={handleZoomIn} title="Zoom in">
            <ZoomIn size={15} />
            <span>Zoom In</span>
          </button>
          <button className="stack-toolbar-btn" onClick={handleZoomOut} title="Zoom out">
            <ZoomOut size={15} />
            <span>Zoom Out</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export default StackViewer

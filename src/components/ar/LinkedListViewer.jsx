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
  ArrowRightToLine,
  ListPlus,
  Trash2,
  Eye,
  Play,
  BookOpen,
  Link2,
  Sparkles,
} from 'lucide-react'
import {
  LINKED_LIST_CAPACITY,
  LINKED_LIST_SUMMARY,
  TOPIC_INFO,
  getLinkedListExplorerCopy,
  createEmptyList,
  getSize,
  toOrderedArray,
  insertAtBeginning,
  insertAtEnd,
  insertAtPosition,
  deleteAtBeginning,
  deleteAtEnd,
  deleteAtPosition,
} from '../../data/linkedListData'
import { useModuleProgress } from '../../hooks/useModuleProgress'
import './LinkedListViewer.css'

// ---------------------------------------------------------------------
// Scene geometry — plain numbers, kept together the same way every
// other DSA module's constants are, so the whole layout can be re-tuned
// in one place. Unlike the queue-family modules, a node here is drawn
// as two side-by-side compartments (DATA | NEXT) rather than a single
// cube, and nodes are connected by explicit 3D arrows rather than just
// sitting in adjacent slots — the arrows themselves are the point:
// they're what make this a "linked" structure rather than an array.
// ---------------------------------------------------------------------
const CAPACITY = LINKED_LIST_CAPACITY
// Node proportions — deliberately card-like (taller than wide-and-flat)
// so a node reads as a "memory record with two fields", not as a queue
// slot or a stack block. DATA is the wider field (it carries the value);
// NEXT is narrower and reads as the pointer cell.
const DATA_WIDTH = 1.15
// Widened slightly (was 0.8) to give the simulated NEXT address text
// (e.g. "0xB3C8") room to breathe without overflowing the compartment —
// spec section 4/14's "slightly increase the width of the NEXT section
// while preserving overall node proportions". Every other dimension
// below is already derived from this constant, so nothing else needed
// hand-adjusting.
const NEXT_WIDTH = 0.95
const DIVIDER_WIDTH = 0.05
const NODE_HEIGHT = 1.15
const NODE_DEPTH = 0.8
const NODE_TOTAL_WIDTH = DATA_WIDTH + DIVIDER_WIDTH + NEXT_WIDTH

const DATA_LOCAL_X = -NODE_TOTAL_WIDTH / 2 + DATA_WIDTH / 2
const DIVIDER_LOCAL_X = -NODE_TOTAL_WIDTH / 2 + DATA_WIDTH + DIVIDER_WIDTH / 2
const NEXT_LOCAL_X = NODE_TOTAL_WIDTH / 2 - NEXT_WIDTH / 2

// Gap between node edges. Wide enough that the NEXT arrow between two
// nodes is unmistakably a connector with a visible shaft and head —
// spec section 14's [NODE] ───→ [NODE], not [NODE][NODE] — but not so
// wide that the chain stops reading as one connected structure.
const SLOT_GAP = 1.25
const SLOT_WIDTH = NODE_TOTAL_WIDTH + SLOT_GAP
// Slot 0 is pinned at a fixed X and the chain grows rightward from it.
// Centering is NOT done by shifting geometry (that made a 2-node list
// sit off in a corner of a lane sized for 9); it's done by the camera
// framing below, which centers on whatever the list's CURRENT extent
// actually is, inside the usable area beside the Explorer panel.
const FIRST_SLOT_X = 0

const BASE_Y = -1.1
const NODE_CENTER_Y = BASE_Y + NODE_HEIGHT / 2 + 0.14
const NULL_TERMINAL_RADIUS = 0.3

const INSERT_DURATION_MS = 520
const DELETE_EXIT_DURATION_MS = 480
const SHIFT_DURATION_MS = 420
const SELECT_LERP = 0.15
const TRAVERSAL_PULSE_MS = 700
const TRAVERSAL_STEP_MS = 1100
const NULL_TERMINAL_LERP = 0.14

// --- Camera framing -------------------------------------------------
// Per spec sections 9 and 21: never one hard-coded camera position that
// only works for one list length. The camera is computed from the
// list's actual extent, the viewport's aspect ratio, and the space the
// Explorer panel covers, so the complete chain (HEAD label, every node,
// every arrow, the NULL terminal, and the empty-state callout) is
// already fully visible on open at any size, as large as will fit.
const CAMERA_DIR = new THREE.Vector3(2.2, 2.7, 9.4).normalize()
const CAMERA_FOV_DEG = 45
const CAMERA_VERTICAL_HALF_FOV_RAD = THREE.MathUtils.degToRad(CAMERA_FOV_DEG / 2)
const FRAMING_MARGIN = 1.16 // >1 leaves breathing room beyond an exact "just fits" frame

// Vertical extent to keep in frame: the HEAD label floats well above the
// nodes, so the top bound is driven by it rather than by the nodes.
// Vertical extent to keep in frame: the HEAD indicator (node top + 0.6)
// plus its own label height is the tallest thing in the scene.
const FRAME_TOP_Y = NODE_CENTER_Y + NODE_HEIGHT / 2 + 0.6 + 0.35
const FRAME_BOTTOM_Y = BASE_Y - 0.2
// Extra room reserved to the LEFT of slot 0. The empty-state callout no
// longer sits far out to the left (it now annotates from above), so this
// is just comfortable breathing room before the first node.
const CALLOUT_CLEARANCE = 0.9
// While empty, the callout card floats above the structure, so the frame
// must reach higher than the HEAD indicator alone.
const EMPTY_STATE_TOP_Y = NODE_CENTER_Y + NODE_HEIGHT / 2 + 1.55 + 0.4

// The right-side Explorer panel is a fixed-width overlay — it doesn't
// shrink the canvas, but it DOES cover it, so framing must treat that
// band as unusable rather than centring on the full canvas width.
const SIDEBAR_RESERVED_PX = 390
// Comfortable gap kept between the structure and the Explorer panel's
// left edge, so the two never visually touch (spec section 8).
const VIEWPORT_GUTTER_PX = 48
// Matching breathing room on the left, clear of the Back button.
const VIEWPORT_LEFT_PAD_PX = 48

/**
 * computeFraming
 * ----------------
 * Camera position + OrbitControls target that fit the whole chain for
 * `nodeCount` nodes INSIDE THE USABLE 3D AREA — that is, the canvas
 * minus the Explorer panel on the right and a little padding on the
 * left (spec sections 7/8/11/13).
 *
 * The Explorer panel is a fixed-pixel overlay on top of a full-width
 * canvas, so this works in two steps rather than by nudging the camera:
 *   1. pick a distance such that the content spans at most the usable
 *      FRACTION of the frustum's width (so it can physically fit beside
 *      the panel), and
 *   2. offset the camera target so the content's centre lands on the
 *      centre of that usable region on screen.
 * Step 2 is exact: screenFraction(x) = (x - (targetX - halfW)) / (2·halfW),
 * so solving for the targetX that maps contentCentre to the desired
 * fraction gives targetX = contentCentre + halfW·(1 − 2·fraction).
 */
function computeFraming(nodeCount, aspect = 16 / 9, viewportWidthPx = 1600) {
  const isEmptyList = nodeCount === 0
  // Rightmost thing in the scene is the NULL terminal, one slot past the
  // last node (and past slot 0 even when the list is empty, where the
  // dashed HEAD → NULL link runs out to slot 1).
  const lastSlot = Math.max(nodeCount, 1)
  const rightX = slotCenterX(lastSlot) + NULL_TERMINAL_RADIUS + 0.6
  const leftX = slotCenterX(0) - NODE_TOTAL_WIDTH / 2 - CALLOUT_CLEARANCE

  // While empty, the callout floats above the structure, so the frame
  // has to reach higher than it does once nodes exist.
  const topY = isEmptyList ? EMPTY_STATE_TOP_Y : FRAME_TOP_Y

  const contentCenterX = (leftX + rightX) / 2
  const contentWidth = rightX - leftX
  const centerY = (topY + FRAME_BOTTOM_Y) / 2
  const halfHeight = (topY - FRAME_BOTTOM_Y) / 2

  // --- Usable horizontal band, as fractions of the canvas width ------
  const leftPadFrac = THREE.MathUtils.clamp(VIEWPORT_LEFT_PAD_PX / viewportWidthPx, 0, 0.2)
  // Right-hand Explorer only above the 768px breakpoint (a bottom sheet below it).
  const rightPadFrac = THREE.MathUtils.clamp(
    (typeof window !== 'undefined' && window.innerWidth <= 768 ? VIEWPORT_GUTTER_PX : SIDEBAR_RESERVED_PX + VIEWPORT_GUTTER_PX) /
      viewportWidthPx,
    0,
    0.6
  )
  // Guard against absurdly narrow windows leaving no usable band at all.
  const usableFrac = Math.max(1 - leftPadFrac - rightPadFrac, 0.25)
  const usableCenterFrac = leftPadFrac + usableFrac / 2

  const horizontalHalfFovRad = Math.atan(Math.tan(CAMERA_VERTICAL_HALF_FOV_RAD) * aspect)

  // Step 1 — distance. Width must fit within `usableFrac` of the frustum;
  // height still uses the full frustum height (nothing overlays top/bottom
  // except the toolbar, which FRAME_BOTTOM_Y already accounts for).
  const distanceForWidth = contentWidth / (2 * usableFrac * Math.tan(horizontalHalfFovRad))
  const distanceForHeight = halfHeight / Math.tan(CAMERA_VERTICAL_HALF_FOV_RAD)
  const distance = THREE.MathUtils.clamp(
    Math.max(distanceForWidth, distanceForHeight) * FRAMING_MARGIN,
    4,
    60
  )

  // Step 2 — offset so the content sits centred in the usable band.
  const visibleHalfWidth = Math.tan(horizontalHalfFovRad) * distance
  const targetX = contentCenterX + visibleHalfWidth * (1 - 2 * usableCenterFrac)

  const target = new THREE.Vector3(targetX, centerY, 0)
  const position = target.clone().addScaledVector(CAMERA_DIR, distance)
  return { target, position }
}

const DATA_COLOR = 0xa21caf // magenta — always the DATA half, on every node
const NEXT_COLOR = 0xd97706 // marigold — always the NEXT half, on every node
const BASE_EMISSIVE = 0.22
const SELECT_EMISSIVE = 1.3
const TRAVERSAL_EMISSIVE = 1.6

const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3)

function slotCenterX(index) {
  return FIRST_SLOT_X + index * SLOT_WIDTH
}

/**
 * nodeAddressFromId
 * -------------------
 * A stable, deterministic-looking simulated hex memory address for a
 * node, derived purely from that node's own id — never from Math.random
 * or from render/insertion order. Because it's a pure function of the
 * id (and node ids, assigned by `makeId` below, are never reused or
 * mutated once a node exists), the SAME node always maps to the SAME
 * address across re-renders, camera moves, selection, and resizing
 * (spec section 6), without needing any extra address registry to keep
 * in sync.
 *
 * Purely an educational simulation (spec sections 1/13) — this has no
 * relationship to real JS memory addresses/object references.
 */
function nodeAddressFromId(id) {
  const n = Number(id) || 0
  // 32-bit golden-ratio multiplicative hash — spreads small sequential
  // ids (1, 2, 3, ...) across the hex space so consecutively-created
  // nodes don't get visually-adjacent-looking addresses.
  const hashed = (n * 0x9e3779b1 + 0xa1f0) >>> 0
  const hex = (hashed & 0xffff).toString(16).toUpperCase().padStart(4, '0')
  return `0x${hex}`
}

/** The NEXT field's displayed contents for a node: the simulated
 *  address of the node it actually points to, or NULL for the last
 *  node — always derived from the CURRENT `nextId`, so it can never
 *  drift from the real linked-list state (spec sections 2/17). */
function nextFieldContent(node) {
  return node.nextId ? nodeAddressFromId(node.nextId) : 'NULL'
}

/** Small floating text label drawn onto a canvas texture — same
 *  approach every other DSA module uses for its labels. Sprites always
 *  face the camera. */
function makeTextSprite(text, { color = '#fdf4ff', scale = 1, border = 'rgba(217, 70, 239, 0.55)' } = {}) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const fontSize = 42
  ctx.font = `700 ${fontSize}px 'Segoe UI', sans-serif`
  const textWidth = ctx.measureText(text).width
  const logicalW = textWidth + 44
  const logicalH = fontSize + 30
  setupSpriteCanvas(canvas, ctx, logicalW, logicalH)

  ctx.font = `700 ${fontSize}px 'Segoe UI', sans-serif`
  ctx.fillStyle = 'rgba(23, 15, 36, 0.82)'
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

/** Sets opacity on every material inside a group at once — used while a
 *  freshly-spawned node fades in. */
function setGroupOpacity(group, opacity) {
  group.traverse((obj) => {
    if (obj.material) obj.material.opacity = opacity
  })
}

/**
 * Draws the front face of one node compartment onto a canvas: a small
 * uppercase field name at the top (DATA / NEXT) and the field's contents
 * below it. Putting the field names ON the node — rather than floating
 * labels above it — is what makes a node read as a labelled record
 * (spec section 2/22's │ DATA │ NEXT │ picture) instead of a coloured
 * box with text hovering nearby.
 */
function makeNodeFaceTexture(fieldName, contents, { accent = '#f5d0fe', contentColor = '#ffffff' } = {}) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const logicalW = 256
  const logicalH = 256
  setupSpriteCanvas(canvas, ctx, logicalW, logicalH)
  

  ctx.clearRect(0, 0, 256, 256)

  // Field name, small and tracked-out along the top of the face.
  ctx.fillStyle = accent
  ctx.font = "700 30px 'Segoe UI', sans-serif"
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.letterSpacing = '4px'
  ctx.fillText(fieldName, 128, 52)

  // Thin rule separating the field name from its contents.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(54, 80)
  ctx.lineTo(202, 80)
  ctx.stroke()

  // Contents — the stored value, or (for a NEXT cell) the simulated
  // address of the next node, or NULL.
  ctx.fillStyle = contentColor
  ctx.letterSpacing = '0px'
  // NEXT now holds text like "0xB3C8" or "NULL" instead of a single →
  // glyph, so it needs its own length-aware scale (spec section 4: keep
  // it readable, never let it overflow the compartment). DATA's sizing
  // is untouched — values there stay short, as before.
  const size =
    fieldName === 'NEXT'
      ? contents.length <= 4
        ? 60 // NULL
        : contents.length <= 5
          ? 52
          : contents.length <= 6
            ? 46 // 0xB3C8
            : 40
      : contents.length > 3
        ? 68
        : 86
  ctx.font = `700 ${size}px 'Segoe UI', sans-serif`
  ctx.fillText(contents, 128, 160)

  const texture = finishTextTexture(canvas)
  return texture
}

/** Rounded/beveled box profile — gives the node card soft edges that
 *  catch the light, rather than the hard cube silhouette that reads as a
 *  stack block. Plain Three.js Shape + ExtrudeGeometry, no extra libs. */
function createRoundedBoxGeometry(width, height, depth, radius) {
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
    bevelThickness: 0.035,
    bevelSize: 0.035,
    bevelSegments: 2,
    curveSegments: 6,
  })
  geometry.center()
  return geometry
}

/**
 * Builds one linked-list node: a single rounded card split into two
 * labelled compartments — DATA (magenta, carries the value) and NEXT
 * (marigold, carries the → pointer glyph) — divided by a thin seam, with
 * each field's name and contents printed directly on its front face.
 *
 * Keeps the same public contract the rest of the component relies on:
 * `userData.dataMesh` / `userData.nextMesh` for the traversal and
 * selection glow, and `userData.part` on each compartment for
 * click-to-inspect raycasting. Adds `userData.nextFaceMesh`, so the
 * NEXT compartment's printed text (a simulated address, or NULL) can be
 * refreshed later in place when a node's `nextId` changes — e.g. the
 * node just before a deleted one — without rebuilding the whole node.
 *
 * `nextContent` is the simulated address of the node this one's NEXT
 * points to (or the literal string 'NULL' for the last node) — see
 * `nextFieldContent` above.
 */
function createNodeMesh(value, nextContent) {
  const group = new THREE.Group()

  const dataMaterial = new THREE.MeshStandardMaterial({
    color: DATA_COLOR,
    metalness: 0.3,
    roughness: 0.42,
    emissive: 0x4c0519,
    emissiveIntensity: BASE_EMISSIVE,
    transparent: true,
    opacity: 1,
  })
  const dataBox = new THREE.Mesh(
    createRoundedBoxGeometry(DATA_WIDTH, NODE_HEIGHT, NODE_DEPTH, 0.1),
    dataMaterial
  )
  dataBox.position.x = DATA_LOCAL_X
  dataBox.userData.part = 'data'
  group.add(dataBox)

  // DATA field face, printed on the front of the compartment.
  const dataFace = new THREE.Mesh(
    new THREE.PlaneGeometry(DATA_WIDTH * 0.84, NODE_HEIGHT * 0.84),
    new THREE.MeshBasicMaterial({
      map: makeNodeFaceTexture('DATA', String(value), { accent: '#f5d0fe' }),
      transparent: true,
      depthWrite: false,
    })
  )
  dataFace.position.set(DATA_LOCAL_X, 0, NODE_DEPTH / 2 + 0.045)
  dataFace.userData.part = 'data'
  group.add(dataFace)

  const dividerMaterial = new THREE.MeshStandardMaterial({
    color: 0x1c1030,
    metalness: 0.2,
    roughness: 0.6,
    transparent: true,
    opacity: 1,
  })
  const divider = new THREE.Mesh(
    new THREE.BoxGeometry(DIVIDER_WIDTH, NODE_HEIGHT * 0.9, NODE_DEPTH * 1.04),
    dividerMaterial
  )
  divider.position.x = DIVIDER_LOCAL_X
  group.add(divider)

  const nextMaterial = new THREE.MeshStandardMaterial({
    color: NEXT_COLOR,
    metalness: 0.3,
    roughness: 0.42,
    emissive: 0x4c0519,
    emissiveIntensity: BASE_EMISSIVE,
    transparent: true,
    opacity: 1,
  })
  const nextBox = new THREE.Mesh(
    createRoundedBoxGeometry(NEXT_WIDTH, NODE_HEIGHT, NODE_DEPTH, 0.1),
    nextMaterial
  )
  nextBox.position.x = NEXT_LOCAL_X
  nextBox.userData.part = 'next'
  group.add(nextBox)

  // NEXT field face — the simulated address of the next node (or NULL),
  // the visual proof that this cell holds a reference, which the
  // connector arrow then follows through on (spec section 3).
  const nextFace = new THREE.Mesh(
    new THREE.PlaneGeometry(NEXT_WIDTH * 0.84, NODE_HEIGHT * 0.84),
    new THREE.MeshBasicMaterial({
      map: makeNodeFaceTexture('NEXT', nextContent, { accent: '#fde68a', contentColor: '#fef3c7' }),
      transparent: true,
      depthWrite: false,
    })
  )
  nextFace.position.set(NEXT_LOCAL_X, 0, NODE_DEPTH / 2 + 0.045)
  nextFace.userData.part = 'next'
  group.add(nextFace)

  group.userData.value = value
  group.userData.dataMesh = dataBox
  group.userData.nextMesh = nextBox
  group.userData.nextFaceMesh = nextFace
  return group
}

/**
 * updateNodeNextFace
 * ---------------------
 * Refreshes an existing node's NEXT compartment text in place (new
 * canvas texture swapped onto the same plane) without rebuilding the
 * node or disturbing its position/selection/glow state. Used when a
 * node's `nextId` changes because of an insert/delete elsewhere in the
 * list (e.g. the node just before a deleted one now points somewhere
 * new) — spec sections 7/8's "existing nodes' addresses stay put, only
 * the affected NEXT value updates".
 */
function updateNodeNextFace(nextFaceMesh, nextContent) {
  if (!nextFaceMesh || !nextFaceMesh.material) return
  const oldTexture = nextFaceMesh.material.map
  nextFaceMesh.material.map = makeNodeFaceTexture('NEXT', nextContent, {
    accent: '#fde68a',
    contentColor: '#fef3c7',
  })
  nextFaceMesh.material.needsUpdate = true
  if (oldTexture) oldTexture.dispose()
}

/** The NULL terminal — a small dim marker every list ends at, so
 *  "the last node's NEXT points to NULL" (and, for an empty list, "HEAD
 *  points directly to NULL") always has something concrete to point at. */
function createNullTerminal() {
  const group = new THREE.Group()
  const material = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    metalness: 0.4,
    roughness: 0.5,
    emissive: 0x334155,
    emissiveIntensity: 0.4,
    transparent: true,
    opacity: 0.85,
  })
  const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(NULL_TERMINAL_RADIUS, 0), material)
  group.add(mesh)
  const label = makeTextSprite('NULL', { color: '#cbd5e1', scale: 0.75, border: 'rgba(148, 163, 184, 0.5)' })
  label.position.set(0, 0.62, 0)
  group.add(label)
  return group
}

/** Glassmorphism callout card shown when the list has no nodes — same
 *  card treatment as the Stack/Queue/Deque empty states, so the empty
 *  screen looks deliberate rather than broken. */
function makeEmptyStateCalloutSprite() {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const title = 'LIST IS EMPTY'
  const line1 = 'HEAD points to NULL.'
  const line2 = 'Insert a node to begin.'

  // Deliberately compact — the previous card was 3.2 world units wide,
  // nearly twice a node, so it competed with the structure instead of
  // annotating it (spec section 9).
  const width = 300
  const height = 118
  const logicalW = width
  const logicalH = height
  setupSpriteCanvas(canvas, ctx, logicalW, logicalH)

  ctx.fillStyle = 'rgba(20, 12, 36, 0.78)'
  ctx.strokeStyle = 'rgba(192, 132, 252, 0.45)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(2, 2, width - 4, height - 4, 16)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = '#f59e0b'
  ctx.beginPath()
  ctx.arc(24, 28, 4, 0, Math.PI * 2)
  ctx.fill()

  ctx.textAlign = 'left'
  ctx.fillStyle = '#f0abfc'
  ctx.font = "700 15px 'Segoe UI', sans-serif"
  ctx.fillText(title, 38, 33)

  ctx.fillStyle = 'rgba(226, 232, 240, 0.82)'
  ctx.font = "400 13px 'Segoe UI', sans-serif"
  ctx.fillText(line1, 22, 68)
  ctx.fillText(line2, 22, 91)

  const texture = finishTextTexture(canvas)
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false })
  const sprite = new THREE.Sprite(material)
  const worldHeight = 0.72
  sprite.scale.set(worldHeight * (width / height), worldHeight, 1)
  return sprite
}

/**
 * Empty-state group. Rather than only showing a card, this renders the
 * actual degenerate case of the data structure — HEAD pointing straight
 * at NULL with a dashed (not solid) arrow, because there is no node in
 * between yet — so the scene still teaches the concept while empty
 * (spec section 10). The compact callout sits ABOVE that, annotating it,
 * instead of occupying the space where the first node will appear.
 * A dashed outline marks the empty slot the first node will land in.
 */
function buildEmptyStateGroup() {
  const group = new THREE.Group()

  const slot0 = slotCenterX(0)

  // Dashed "ghost" outline of the first node position — shows exactly
  // where an inserted node will land, without placeholder cubes.
  const gw = NODE_TOTAL_WIDTH / 2
  const gh = NODE_HEIGHT / 2
  const ghostPts = [
    new THREE.Vector3(slot0 - gw, NODE_CENTER_Y - gh, 0),
    new THREE.Vector3(slot0 + gw, NODE_CENTER_Y - gh, 0),
    new THREE.Vector3(slot0 + gw, NODE_CENTER_Y + gh, 0),
    new THREE.Vector3(slot0 - gw, NODE_CENTER_Y + gh, 0),
    new THREE.Vector3(slot0 - gw, NODE_CENTER_Y - gh, 0),
  ]
  const ghost = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(ghostPts),
    new THREE.LineDashedMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.4,
      dashSize: 0.1,
      gapSize: 0.08,
    })
  )
  ghost.computeLineDistances()
  group.add(ghost)

  // HEAD label above the empty slot, mirroring where the real HEAD
  // indicator sits once a node exists.
  const headLabel = makeTextSprite('\u25be HEAD', { color: '#fef08a', scale: 0.8 })
  headLabel.position.set(slot0, NODE_CENTER_Y + NODE_HEIGHT / 2 + 0.6, 0)
  group.add(headLabel)

  // Dashed HEAD → NULL connector: the list's actual current state.
  const linkStart = new THREE.Vector3(slot0 + gw + 0.08, NODE_CENTER_Y, 0)
  const linkEnd = new THREE.Vector3(slotCenterX(1) - NULL_TERMINAL_RADIUS - 0.5, NODE_CENTER_Y, 0)
  const link = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([linkStart, linkEnd]),
    new THREE.LineDashedMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.6,
      dashSize: 0.12,
      gapSize: 0.09,
    })
  )
  link.computeLineDistances()
  group.add(link)

  const head = new THREE.Mesh(
    new THREE.ConeGeometry(0.07, 0.2, 12),
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.4,
      roughness: 0.4,
      emissive: 0x475569,
      emissiveIntensity: 0.5,
    })
  )
  head.position.copy(linkEnd)
  head.rotation.z = -Math.PI / 2
  group.add(head)

  // Compact callout, above the structure so it annotates rather than
  // covers the area where the first node will appear.
  const sprite = makeEmptyStateCalloutSprite()
  sprite.position.set(slot0 + SLOT_WIDTH * 0.35, NODE_CENTER_Y + NODE_HEIGHT / 2 + 1.55, 0.3)
  group.add(sprite)

  return group
}

/** A straight 3D arrow from `fromX` to `toX` along the lane (constant y,
 *  z) — the actual "pointer" every NEXT reference is drawn as. */
function createArrow(fromX, toX, color) {
  const group = new THREE.Group()
  const length = Math.max(toX - fromX, 0.1)
  const headLength = 0.26
  const shaftLength = Math.max(length - headLength, 0.04)

  const material = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.4,
    transparent: true,
    opacity: 0.85,
  })

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, shaftLength, 10), material)
  shaft.rotation.z = Math.PI / 2
  shaft.position.x = fromX + shaftLength / 2
  group.add(shaft)

  const head = new THREE.Mesh(new THREE.ConeGeometry(0.09, headLength, 12), material)
  head.rotation.z = -Math.PI / 2
  head.position.x = fromX + shaftLength + headLength / 2
  group.add(head)

  // Sit on the nodes' own centreline. These meshes are built at y = 0
  // in group-local space, but the nodes live at NODE_CENTER_Y — without
  // this the whole connector floated above the chain instead of
  // emerging from the NEXT compartment's face, which is exactly what
  // made the nodes and arrows read as unrelated floating objects.
  group.position.y = NODE_CENTER_Y

  return group
}

/**
 * LinkedListViewer
 * ------------------
 * The sixth DSA module: a real 3D Singly Linked List — a horizontal
 * chain of two-compartment [DATA | NEXT] nodes connected by explicit 3D
 * arrows and ending at a NULL terminal, built with the same Three.js
 * architecture as the other DSA modules (scene/camera/renderer/
 * OrbitControls set up directly in this component, geometry constants
 * kept at the top of this file, the actual linked-list logic kept in
 * ../../data/linkedListData.js) so it feels like part of the same
 * product.
 *
 * The one thing genuinely different from every queue-family module so
 * far: node order is NEVER stored as an array position. `list` (React
 * state) is `{ headId, nodes }`, where each node only knows its own
 * `nextId` — a reference to another node, not a slot index. The visual
 * order used to lay nodes out along the lane (`toOrderedArray`) is
 * *derived* by walking those references starting at `headId`, exactly
 * like a real traversal, every time the list changes. `applyListUpdate`
 * is the one place that derived order gets turned into mesh positions,
 * spawn/shift/exit animations, and rebuilt connector arrows — every
 * insert/delete handler below just computes the new `{ headId, nodes }`
 * with the pure functions from linkedListData.js and hands it to
 * `applyListUpdate`, so the 3D scene can never drift from the actual
 * data structure.
 */
export const LinkedListViewer = ({ onBack }) => {
  const containerRef = useRef(null)
  const sceneRef = useRef(null)
  const cameraRef = useRef(null)
  const rendererRef = useRef(null)
  const controlsRef = useRef(null)
  const rafRef = useRef(null)
  const resizeObserverRef = useRef(null)
  const raycasterRef = useRef(null)

  // nodeMeshesRef: Map<nodeId, { group, dataMesh, nextMesh, pulseStartedAt }>
  // — the live Three.js objects, keyed by the SAME node id the data layer
  // uses, so a node's identity survives across re-orderings.
  const nodeMeshesRef = useRef(new Map())
  const connectorsGroupRef = useRef(null)
  const nullTerminalRef = useRef(null)
  const groundShadowRef = useRef(null)
  const emptyStateGroupRef = useRef(null)
  const nullTerminalTargetXRef = useRef(slotCenterX(0))
  const nullTerminalDisplayXRef = useRef(slotCenterX(0))
  const headIndicatorRef = useRef(null)

  const insertAnimsRef = useRef([]) // in-flight "spawn into slot" animations
  const deleteExitAnimsRef = useRef([]) // in-flight "lift and fade out" animations
  const shiftAnimsRef = useRef([]) // in-flight "slide to new slot" animations

  const traversalRef = useRef(null) // { orderIds, index, nextStepAt } | null

  const pointerDownRef = useRef(null) // { x, y } — to distinguish a click from an orbit-drag

  const messageTimeoutRef = useRef(null)

  // Refs mirroring the latest `selectedNodeId`/`order` so the animation
  // loop (set up once, on mount, inside the scene-setup effect below)
  // can read current values without needing to be torn down and rebuilt
  // on every state change. Kept in sync via the two small effects right
  // after `order`/`selectedNodeId` are computed below.
  const selectedNodeIdRef = useRef(null)
  const orderRef = useRef([])

  const [list, setList] = useState(() => createEmptyList())
  const sizeFitRef = useRef(0)
  const [inputValue, setInputValue] = useState('')
  const reportProgress = useModuleProgress('linked_list', 'dsa')
  const navigate = useNavigate()
  const [inputPosition, setInputPosition] = useState('')
  const [selectedTopic, setSelectedTopic] = useState(null)
  const [selectedNodeId, setSelectedNodeId] = useState(null)
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)
  const [isBusy, setIsBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const [traversalStatus, setTraversalStatus] = useState(null)

  const copy = getLinkedListExplorerCopy(selectedTopic)
  const order = toOrderedArray(list)
  const size = order.length
  sizeFitRef.current = size
  const isEmpty = size === 0
  const isFull = size >= CAPACITY
  const selectedIndex = selectedNodeId ? order.findIndex((n) => n.id === selectedNodeId) : -1
  const selectedNode = selectedIndex >= 0 ? order[selectedIndex] : null
  const isTraversing = traversalRef.current !== null

  // Auto-reframe whenever the chain gets longer or shorter, so the
  // complete list (HEAD label through NULL terminal) stays fully
  // visible and as large as fits — per spec sections 8/9/21, rather
  // than one fixed camera that only suits one length. Resize only
  // updates the aspect ratio (see handleResize), so a student's manual
  // Zoom In/Out is never yanked away mid-inspection.
  useEffect(() => {
    const camera = cameraRef.current
    const controls = controlsRef.current
    const container = containerRef.current
    if (!camera || !controls || !container) return
    const w = container.clientWidth || 1600
    const h = container.clientHeight || 900
    const { target, position } = computeFraming(size, w / h, w)
    if (cameraRef.current) cameraRef.current.userData.userMoved = false
    camera.position.copy(position)
    controls.target.copy(target)
    controls.update()
  }, [size])

  useEffect(() => {
    selectedNodeIdRef.current = selectedNodeId
  }, [selectedNodeId])
  useEffect(() => {
    orderRef.current = order
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list])

  const showMessage = useCallback((text) => {
    setMessage(text)
    if (messageTimeoutRef.current) clearTimeout(messageTimeoutRef.current)
    messageTimeoutRef.current = setTimeout(() => setMessage(null), 2800)
  }, [])

  // ---------------------------------------------------------------------
  // applyListUpdate — the single place a new `{ headId, nodes }` gets
  // turned into mesh spawns/shifts/exits and rebuilt connector arrows.
  // Every operation handler below calls this instead of touching
  // Three.js objects directly.
  // ---------------------------------------------------------------------
  const applyListUpdate = useCallback((newList) => {
    const scene = sceneRef.current
    if (!scene) return
    const newOrder = toOrderedArray(newList)
    const newIndexById = new Map(newOrder.map((n, i) => [n.id, i]))
    const meshMap = nodeMeshesRef.current
    const now = performance.now()

    // Removed nodes — play the exit animation, then drop them from the map.
    Array.from(meshMap.keys()).forEach((id) => {
      if (!newIndexById.has(id)) {
        const entry = meshMap.get(id)
        deleteExitAnimsRef.current.push({ group: entry.group, fromY: entry.group.position.y, startedAt: now })
        meshMap.delete(id)
      }
    })

    // Persisting nodes — shift to their new slot if it changed, and
    // refresh the printed NEXT address in place if this node's nextId
    // changed (e.g. it now bypasses a node that was just deleted, or a
    // new node was just spliced in right after it). The node's OWN
    // simulated address never changes here — only what its NEXT field
    // points at (spec sections 7/8).
    meshMap.forEach((entry, id) => {
      const newIndex = newIndexById.get(id)
      const toX = slotCenterX(newIndex)
      if (Math.abs(entry.group.position.x - toX) > 0.001) {
        shiftAnimsRef.current.push({ group: entry.group, fromX: entry.group.position.x, toX, startedAt: now })
      }
      const node = newList.nodes[id]
      if (node) {
        const nextContent = nextFieldContent(node)
        if (entry.nextContent !== nextContent) {
          updateNodeNextFace(entry.nextFaceMesh, nextContent)
          entry.nextContent = nextContent
        }
      }
    })

    // New nodes — create the mesh (NEXT face pre-populated with the
    // address of whatever it currently points to, or NULL) and spawn it
    // into its slot.
    newOrder.forEach((node, index) => {
      if (meshMap.has(node.id)) return
      const nextContent = nextFieldContent(node)
      const group = createNodeMesh(node.value, nextContent)
      const targetX = slotCenterX(index)
      const from = new THREE.Vector3(targetX, NODE_CENTER_Y + 2.6, 0)
      const to = new THREE.Vector3(targetX, NODE_CENTER_Y, 0)
      group.position.copy(from)
      setGroupOpacity(group, 0)
      scene.add(group)
      insertAnimsRef.current.push({ group, from, to, startedAt: now })
      meshMap.set(node.id, {
        group,
        dataMesh: group.userData.dataMesh,
        nextMesh: group.userData.nextMesh,
        nextFaceMesh: group.userData.nextFaceMesh,
        nextContent,
        pulseStartedAt: null,
      })
    })

    // Connectors are cheap to rebuild from scratch every time — no
    // identity to track, just "arrow from slot i to slot i+1 (or to the
    // NULL terminal, for the last node)".
    if (connectorsGroupRef.current) {
      scene.remove(connectorsGroupRef.current)
      connectorsGroupRef.current.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose()
        if (obj.material) obj.material.dispose()
      })
    }
    const connectorsGroup = new THREE.Group()
    for (let i = 0; i < newOrder.length; i += 1) {
      const isLastLink = i === newOrder.length - 1
      const fromX = slotCenterX(i) + NODE_TOTAL_WIDTH / 2 + 0.06
      const toX = isLastLink
        ? slotCenterX(i + 1) - NULL_TERMINAL_RADIUS - 0.16
        : slotCenterX(i + 1) - NODE_TOTAL_WIDTH / 2 - 0.06
      connectorsGroup.add(createArrow(fromX, toX, isLastLink ? 0x94a3b8 : 0xf59e0b))
    }
    scene.add(connectorsGroup)
    connectorsGroupRef.current = connectorsGroup

    // NULL terminal glides to just past the new last node (or to slot 0
    // if the list is now empty, so HEAD reads directly into it).
    nullTerminalTargetXRef.current = slotCenterX(newOrder.length)

    // If the selected node just got deleted, clear the selection rather
    // than pointing the inspector card at nothing.
    setSelectedNodeId((current) => (current && !newIndexById.has(current) ? null : current))

    setList(newList)
  }, [])

  // ---------------------------------------------------------------------
  // Scene setup — runs once on mount.
  // ---------------------------------------------------------------------
  useEffect(() => {
    if (!containerRef.current) return
    const container = containerRef.current
    const width = container.clientWidth
    const height = container.clientHeight

    const scene = new THREE.Scene()
    sceneRef.current = scene

    const initialFraming = computeFraming(0, width / height, width)
    const camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEG, width / height, 0.1, 100)
    camera.position.copy(initialFraming.position)
    cameraRef.current = camera

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setSize(width, height)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.1
    container.appendChild(renderer.domElement)
    initTextQuality(renderer)
    rendererRef.current = renderer

    raycasterRef.current = new THREE.Raycaster()

    // Manual rotate/zoom/pan only — no ambient auto-rotate, matching
    // every other DSA module's OrbitControls setup.
    const controls = new OrbitControls(camera, renderer.domElement)
    configureOrbitControls(controls, renderer.domElement)
    camera.userData.selfFraming = true // own framing (see computeFraming); shared helper adds only the vertical offset
    camera.userData.verticalOnly = true
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    // Range is wide enough to hold the computed framing for every list
    // length (a full 8-node chain frames much further back than a
    // 1-node one), so Reset/auto-reframe is never clamped short of the
    // ideal distance.
    controls.minDistance = 4
    controls.maxDistance = 60
    controls.target.copy(initialFraming.target)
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

    // Lane base plate — a long platform the nodes sit on, same
    // convention as QueueViewer's/PriorityQueueViewer's lane.
    // No lane/platform slab. The previous build drew a 25-unit purple
    // plate sized for the full 9-slot capacity no matter how short the
    // list was — it dominated the scene, ran underneath the Explorer
    // panel, and made the module read as "a platform" rather than "a
    // linked list" (spec section 6). Instead: a subtle, soft contact
    // shadow that sits under the nodes only, purely for depth
    // reference, resized each frame to the list's actual extent.
    const groundShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        color: 0x4c1d95,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      })
    )
    groundShadow.rotation.x = -Math.PI / 2
    groundShadow.position.set(slotCenterX(0), BASE_Y + 0.02, 0)
    groundShadow.renderOrder = -1
    scene.add(groundShadow)
    groundShadowRef.current = groundShadow

    // NULL terminal — persistent object, just repositioned as the list
    // grows/shrinks (see the animation loop below).
    const nullTerminal = createNullTerminal()
    nullTerminal.position.set(slotCenterX(0), NODE_CENTER_Y, 0)
    scene.add(nullTerminal)
    nullTerminalRef.current = nullTerminal

    // Empty-state callout — built once, then shown/hidden by the
    // animation loop as the list empties and fills.
    const emptyStateGroup = buildEmptyStateGroup()
    scene.add(emptyStateGroup)
    emptyStateGroupRef.current = emptyStateGroup

    // HEAD indicator — always sits over slot 0, since `toOrderedArray`
    // guarantees the head node (if any) is always rendered there.
    // Unlike Deque's FRONT/REAR, this never needs to glide to a moving
    // target: HEAD is either visible over slot 0, or hidden (empty
    // list). Positioning reuses the same deliberate vertical-band gap
    // used to fix the FRONT/REAR label overlap in CircularQueueViewer —
    // value label sits at world Y = NODE_CENTER_Y + NODE_HEIGHT/2 + 0.42,
    // and HEAD sits a further full 0.75 above that, so it never touches
    // the value text it points down at.
    const headIndicator = makeTextSprite('\u25be HEAD', { color: '#fef08a', scale: 0.85 })
    headIndicator.visible = false
    // HEAD sits directly above the first node's DATA field. The value no
    // longer floats above the node (it's printed on the node's face), so
    // HEAD can sit closer than before — near enough to read as pointing
    // at this node, with a clear gap so it never touches the card.
    const HEAD_INDICATOR_Y = NODE_CENTER_Y + NODE_HEIGHT / 2 + 0.6
    headIndicator.position.set(slotCenterX(0) + DATA_LOCAL_X, HEAD_INDICATOR_Y, 0)
    scene.add(headIndicator)
    headIndicatorRef.current = headIndicator

    // ---------------------------------------------------------------------
    // Animation loop — drives OrbitControls damping, in-flight insert/
    // delete/shift animations, the NULL terminal gliding to its new
    // slot, the click-selection glow, and the traversal step sequence.
    // ---------------------------------------------------------------------
    const animate = () => {
      rafRef.current = requestAnimationFrame(animate)
      const now = performance.now()
      updateSafeViewOffset(camera, container)

      // Insert (spawn into slot) animations
      if (insertAnimsRef.current.length > 0) {
        insertAnimsRef.current = insertAnimsRef.current.filter((anim) => {
          const t = Math.min(1, (now - anim.startedAt) / INSERT_DURATION_MS)
          const eased = easeOutCubic(t)
          anim.group.position.lerpVectors(anim.from, anim.to, eased)
          setGroupOpacity(anim.group, Math.min(1, eased * 1.3))
          if (t >= 1) {
            anim.group.position.copy(anim.to)
            setGroupOpacity(anim.group, 1)
            return false
          }
          return true
        })
      }

      // Shift (slide to new slot) animations
      if (shiftAnimsRef.current.length > 0) {
        shiftAnimsRef.current = shiftAnimsRef.current.filter((anim) => {
          const t = Math.min(1, (now - anim.startedAt) / SHIFT_DURATION_MS)
          anim.group.position.x = THREE.MathUtils.lerp(anim.fromX, anim.toX, easeOutCubic(t))
          return t < 1
        })
      }

      // Delete (lift + fade) exit animations
      if (deleteExitAnimsRef.current.length > 0) {
        deleteExitAnimsRef.current = deleteExitAnimsRef.current.filter((anim) => {
          const t = Math.min(1, (now - anim.startedAt) / DELETE_EXIT_DURATION_MS)
          const eased = easeOutCubic(t)
          anim.group.position.y = anim.fromY + eased * 1.4
          setGroupOpacity(anim.group, 1 - eased)
          anim.group.scale.setScalar(1 - eased * 0.35)
          if (t >= 1) {
            scene.remove(anim.group)
            anim.group.traverse((obj) => {
              if (obj.geometry) obj.geometry.dispose()
              if (obj.material) obj.material.dispose()
            })
            return false
          }
          return true
        })
      }

      if (
        insertAnimsRef.current.length === 0 &&
        shiftAnimsRef.current.length === 0 &&
        deleteExitAnimsRef.current.length === 0
      ) {
        setIsBusy((busy) => (busy ? false : busy))
      }

      // NULL terminal glides toward its target slot (grows/shrinks with
      // the list) and always faces the camera edge-on the same way the
      // node labels do.
      nullTerminalDisplayXRef.current = THREE.MathUtils.lerp(
        nullTerminalDisplayXRef.current,
        nullTerminalTargetXRef.current,
        NULL_TERMINAL_LERP
      )
      if (nullTerminalRef.current) {
        nullTerminalRef.current.position.x = nullTerminalDisplayXRef.current
        nullTerminalRef.current.rotation.y += 0.01
      }

      // HEAD indicator — visible whenever the list isn't empty; it never
      // needs to move, since the head node always renders at slot 0.
      if (headIndicatorRef.current) {
        headIndicatorRef.current.visible = nodeMeshesRef.current.size > 0
      }

      // Empty-state callout — the exact inverse: shown only while there
      // are no nodes at all, so it never sits over live list geometry.
      if (emptyStateGroupRef.current) {
        emptyStateGroupRef.current.visible = nodeMeshesRef.current.size === 0
      }

      // Contact shadow tracks the list's real extent (first node through
      // the NULL terminal), so it never sprawls past the structure into
      // the Explorer panel's side of the view.
      const shadow = groundShadowRef.current
      if (shadow) {
        const count = nodeMeshesRef.current.size
        if (count === 0) {
          shadow.visible = false
        } else {
          shadow.visible = true
          const leftEdge = slotCenterX(0) - NODE_TOTAL_WIDTH / 2 - 0.3
          const rightEdge = nullTerminalDisplayXRef.current + NULL_TERMINAL_RADIUS + 0.3
          const span = Math.max(rightEdge - leftEdge, 0.1)
          shadow.scale.set(span, NODE_DEPTH + 0.9, 1)
          shadow.position.x = (leftEdge + rightEdge) / 2
        }
      }

      // Click-selection glow — steady highlight while a node stays
      // selected (not a decaying pulse), so the student can take their
      // time reading the inspector card. Every non-selected node relaxes
      // back to its base glow, EXCEPT while it's mid-traversal-pulse
      // (handled just below), so the two never fight.
      const traversal = traversalRef.current
      const traversalCurrentId = traversal ? traversal.orderIds[traversal.index] : null
      nodeMeshesRef.current.forEach((entry, id) => {
        if (id === traversalCurrentId) return
        const target = id === selectedNodeIdRef.current ? SELECT_EMISSIVE : BASE_EMISSIVE
        entry.dataMesh.material.emissiveIntensity = THREE.MathUtils.lerp(
          entry.dataMesh.material.emissiveIntensity,
          target,
          SELECT_LERP
        )
        entry.nextMesh.material.emissiveIntensity = THREE.MathUtils.lerp(
          entry.nextMesh.material.emissiveIntensity,
          target,
          SELECT_LERP
        )
      })

      // Traversal sequencing — advances one node at a time on its own
      // clock, independent of React renders, so the highlight timing
      // stays smooth even while other state updates.
      if (traversal) {
        const entry = nodeMeshesRef.current.get(traversalCurrentId)
        if (entry) {
          entry.dataMesh.material.emissiveIntensity = TRAVERSAL_EMISSIVE
          entry.nextMesh.material.emissiveIntensity = TRAVERSAL_EMISSIVE
        }
        if (now >= traversal.nextStepAt) {
          const nextIndex = traversal.index + 1
          if (nextIndex >= traversal.orderIds.length) {
            traversalRef.current = null
            setTraversalStatus('Traversal Complete')
            setTimeout(() => setTraversalStatus(null), 2200)
          } else {
            traversal.index = nextIndex
            traversal.nextStepAt = now + TRAVERSAL_STEP_MS
            const currentNode = orderRef.current.find((n) => n.id === traversal.orderIds[nextIndex])
            const nextNode = orderRef.current.find((n) => n.id === currentNode?.nextId)
            setTraversalStatus(
              `Visiting Node: ${currentNode ? currentNode.value : '?'} \u2014 Next \u2192 ${
                nextNode ? `Node ${nextNode.value}` : 'NULL'
              }`
            )
          }
        }
      }

      controls.update()
      renderer.render(scene, camera)
    }
    animate()

    // ---------------------------------------------------------------------
    // Click-to-inspect — a real click (not a drag that ends up over a
    // node) selects that node and populates the sidebar's inspector card.
    // ---------------------------------------------------------------------
    const handlePointerDown = (event) => {
      if (!event.isPrimary) return
      pointerDownRef.current = { x: event.clientX, y: event.clientY }
    }
    const handlePointerUp = (event) => {
      if (!event.isPrimary) return
      const down = pointerDownRef.current
      pointerDownRef.current = null
      if (!down) return
      const movedDistance = Math.hypot(event.clientX - down.x, event.clientY - down.y)
      if (movedDistance > 6) return // this was an orbit-drag, not a click

      const rect = renderer.domElement.getBoundingClientRect()
      const pointer = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      )
      raycasterRef.current.setFromCamera(pointer, camera)
      const targets = []
      nodeMeshesRef.current.forEach((entry) => {
        targets.push(entry.dataMesh, entry.nextMesh)
      })
      const hits = raycasterRef.current.intersectObjects(targets, false)
      if (hits.length > 0) {
        const hitGroup = hits[0].object.parent
        let hitId = null
        nodeMeshesRef.current.forEach((entry, id) => {
          if (entry.group === hitGroup) hitId = id
        })
        if (hitId !== null) {
          setSelectedNodeId((current) => (current === hitId ? null : hitId))
        }
      }
    }
    renderer.domElement.addEventListener('pointerdown', handlePointerDown)
    renderer.domElement.addEventListener('pointerup', handlePointerUp)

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
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown)
      renderer.domElement.removeEventListener('pointerup', handlePointerUp)
      controls.dispose()
      renderer.dispose()
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement)
      }
      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose()
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose())
          else obj.material.dispose()
        }
      })
      // eslint-disable-next-line react-hooks/exhaustive-deps
      nodeMeshesRef.current = new Map()
      insertAnimsRef.current = []
      deleteExitAnimsRef.current = []
      shiftAnimsRef.current = []
      connectorsGroupRef.current = null
    }
  }, [])

  // ---------------------------------------------------------------------
  // Operations — Insert Beginning / Insert End / Insert at Position /
  // Delete Beginning / Delete End / Delete at Position / Peek (Head) /
  // Traverse / Reset. Every insert/delete handler computes the next
  // `{ headId, nodes }` with the pure functions from linkedListData.js,
  // then hands it to applyListUpdate — nothing here touches a Three.js
  // object directly.
  // ---------------------------------------------------------------------
  const nextNodeIdRef = useRef(1)
  const makeId = () => String(nextNodeIdRef.current++)

  const readValue = useCallback(() => {
    const trimmed = inputValue.trim()
    if (trimmed === '' || Number.isNaN(Number(trimmed))) return null
    return Math.trunc(Number(trimmed))
  }, [inputValue])

  const handleInsertBeginning = useCallback(() => {
    if (isBusy || isTraversing) return
    const value = readValue()
    if (value === null) {
      showMessage('Enter a numeric value to insert.')
      return
    }
    if (getSize(list) >= CAPACITY) {
      showMessage(`Maximum visual capacity reached (${CAPACITY} nodes).`)
      return
    }
    const newList = insertAtBeginning(list, makeId(), value)
    applyListUpdate(newList)
    setIsBusy(true)
    setInputValue('')
    showMessage(`Inserted ${value} at Beginning. It is the new HEAD.`)
    reportProgress('inserted')
  }, [isBusy, isTraversing, readValue, list, applyListUpdate, showMessage, reportProgress])

  const handleInsertEnd = useCallback(() => {
    if (isBusy || isTraversing) return
    const value = readValue()
    if (value === null) {
      showMessage('Enter a numeric value to insert.')
      return
    }
    if (getSize(list) >= CAPACITY) {
      showMessage(`Maximum visual capacity reached (${CAPACITY} nodes).`)
      return
    }
    const newList = insertAtEnd(list, makeId(), value)
    applyListUpdate(newList)
    setIsBusy(true)
    setInputValue('')
    showMessage(`Inserted ${value} at End.`)
    reportProgress('inserted')
  }, [isBusy, isTraversing, readValue, list, applyListUpdate, showMessage, reportProgress])

  const handleInsertPosition = useCallback(() => {
    if (isBusy || isTraversing) return
    const value = readValue()
    if (value === null) {
      showMessage('Enter a numeric value to insert.')
      return
    }
    const position = Number(inputPosition.trim())
    if (getSize(list) >= CAPACITY) {
      showMessage(`Maximum visual capacity reached (${CAPACITY} nodes).`)
      return
    }
    const result = insertAtPosition(list, makeId(), value, position)
    if (!result.ok) {
      showMessage(result.error)
      return
    }
    applyListUpdate(result.list)
    setIsBusy(true)
    setInputValue('')
    setInputPosition('')
    showMessage(`Inserted ${value} at position ${position}.`)
    reportProgress('inserted')
  }, [isBusy, isTraversing, readValue, inputPosition, list, applyListUpdate, showMessage, reportProgress])

  const handleDeleteBeginning = useCallback(() => {
    if (isBusy || isTraversing) return
    const result = deleteAtBeginning(list)
    if (!result.ok) {
      showMessage('List is Empty — nothing to delete.')
      return
    }
    applyListUpdate(result.list)
    setIsBusy(true)
    showMessage(`Deleted ${result.removedValue} from Beginning.`)
    reportProgress('deleted')
  }, [isBusy, isTraversing, list, applyListUpdate, showMessage, reportProgress])

  const handleDeleteEnd = useCallback(() => {
    if (isBusy || isTraversing) return
    const result = deleteAtEnd(list)
    if (!result.ok) {
      showMessage('List is Empty — nothing to delete.')
      return
    }
    applyListUpdate(result.list)
    setIsBusy(true)
    showMessage(`Deleted ${result.removedValue} from End.`)
    reportProgress('deleted')
  }, [isBusy, isTraversing, list, applyListUpdate, showMessage, reportProgress])

  const handleDeletePosition = useCallback(() => {
    if (isBusy || isTraversing) return
    const position = Number(inputPosition.trim())
    const result = deleteAtPosition(list, position)
    if (!result.ok) {
      showMessage(result.error)
      return
    }
    applyListUpdate(result.list)
    setIsBusy(true)
    setInputPosition('')
    showMessage(`Deleted ${result.removedValue} from position ${position}.`)
    reportProgress('deleted')
  }, [isBusy, isTraversing, inputPosition, list, applyListUpdate, showMessage, reportProgress])

  const handlePeekHead = useCallback(() => {
    if (list.headId === null) {
      showMessage('List is empty — nothing to peek.')
      return
    }
    setSelectedNodeId(list.headId)
    showMessage(`HEAD element is ${list.nodes[list.headId].value}.`)
    reportProgress('peeked')
  }, [list, showMessage, reportProgress])

  const handleTraverse = useCallback(() => {
    if (isTraversing) return
    if (isEmpty) {
      showMessage('List is Empty — nothing to traverse.')
      return
    }
    const orderIds = order.map((n) => n.id)
    traversalRef.current = { orderIds, index: 0, nextStepAt: performance.now() + TRAVERSAL_STEP_MS }
    setSelectedNodeId(null)
    const firstNode = order[0]
    const secondNode = order[1]
    setTraversalStatus(
      `Visiting Node: ${firstNode.value} \u2014 Next \u2192 ${secondNode ? `Node ${secondNode.value}` : 'NULL'}`
    )
    reportProgress('traversed')
  }, [isTraversing, isEmpty, order, showMessage, reportProgress])

  // Hands off to the app's existing /ai-tutor route with the current
  // subject/topic as router state — the exact same navigation mechanism
  // Stack, Queue, Circular Queue, Priority Queue, and Deque use. No new
  // page, no change to the tutor's own chat logic.
  const handleAskAITutor = useCallback(() => {
    navigate('/ai-tutor', { state: { context: { subject: 'DSA', topic: 'Singly Linked List' } } })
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

  const handleReset = useCallback(() => {
    const scene = sceneRef.current
    const camera = cameraRef.current
    const controls = controlsRef.current

    if (scene) {
      nodeMeshesRef.current.forEach((entry) => {
        scene.remove(entry.group)
        entry.group.traverse((obj) => {
          if (obj.geometry) obj.geometry.dispose()
          if (obj.material) obj.material.dispose()
        })
      })
      ;[...insertAnimsRef.current, ...deleteExitAnimsRef.current].forEach((anim) => {
        scene.remove(anim.group)
        anim.group.traverse((obj) => {
          if (obj.geometry) obj.geometry.dispose()
          if (obj.material) obj.material.dispose()
        })
      })
      if (connectorsGroupRef.current) {
        scene.remove(connectorsGroupRef.current)
        connectorsGroupRef.current.traverse((obj) => {
          if (obj.geometry) obj.geometry.dispose()
          if (obj.material) obj.material.dispose()
        })
        connectorsGroupRef.current = null
      }
    }
    nodeMeshesRef.current = new Map()
    insertAnimsRef.current = []
    deleteExitAnimsRef.current = []
    shiftAnimsRef.current = []
    traversalRef.current = null
    nullTerminalTargetXRef.current = slotCenterX(0)
    nullTerminalDisplayXRef.current = slotCenterX(0)
    nextNodeIdRef.current = 1

    if (camera && controls) {
      // Reset returns to the IDEAL framing for the current list length
      // (empty, after this reset) at the CURRENT viewport size — not a
      // fixed position that only suits one size.
      const w = containerRef.current?.clientWidth ?? 1600
      const h = containerRef.current?.clientHeight ?? 900
      const { target, position } = computeFraming(0, w / h, w)
      if (cameraRef.current) cameraRef.current.userData.userMoved = false
      camera.position.copy(position)
      controls.target.copy(target)
      controls.update()
    }

    setList(createEmptyList())
    setInputValue('')
    setInputPosition('')
    setSelectedTopic(null)
    setSelectedNodeId(null)
    setMessage(null)
    setTraversalStatus(null)
    setIsBusy(false)
  }, [])

  useEffect(
    () => () => {
      if (messageTimeoutRef.current) clearTimeout(messageTimeoutRef.current)
    },
    []
  )

  return (
    <div className="linked-list-viewer-wrapper">
      {onBack && (
        <button onClick={onBack} className="linked-list-back-btn" title="Return to DSA">
          <ArrowLeft size={16} />
          <span>Back to DSA</span>
        </button>
      )}

      {message && <div className="linked-list-message-banner">{message}</div>}
      {traversalStatus && (
        <div className="linked-list-traversal-banner">
          <span className="linked-list-traversal-banner-dot" />
          <span>{traversalStatus}</span>
        </div>
      )}

      <div ref={containerRef} className="linked-list-canvas-container" />

      {/* Right-side explorer panel */}
      <aside className={`linked-list-sidebar ${!isSidebarOpen ? 'collapsed' : ''}`}>
        <div className="linked-list-sidebar-header">
          <button
            className="linked-list-sidebar-toggle-btn"
            onClick={() => setIsSidebarOpen((v) => !v)}
            title={isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          >
            <BookOpen size={17} color="#d946ef" />
            {isSidebarOpen && <span>Linked List Explorer</span>}
          </button>
          {isSidebarOpen && (
            <span className="linked-list-sidebar-count-badge">
              {size} / {CAPACITY}
            </span>
          )}
        </div>

        {isSidebarOpen && (
          <div className="linked-list-sidebar-content">
            <p className="linked-list-summary">{LINKED_LIST_SUMMARY}</p>

            <div className="linked-list-state-row">
              <div className="linked-list-state-cell">
                <div className="linked-list-state-label">HEAD</div>
                <div className={`linked-list-state-value ${isEmpty ? 'empty' : ''}`}>
                  {isEmpty ? 'NULL' : order[0].value}
                </div>
              </div>
              <div className="linked-list-state-cell">
                <div className="linked-list-state-label">Size</div>
                <div className="linked-list-state-value">{size}</div>
              </div>
            </div>

            <div className="linked-list-state-row">
              <div className="linked-list-state-cell linked-list-state-cell-wide">
                <div className="linked-list-state-label">Status</div>
                <div className={`linked-list-state-value ${isEmpty ? 'empty' : ''} ${isFull ? 'full' : ''}`}>
                  {isEmpty ? 'List is Empty' : isFull ? 'Maximum Visual Capacity' : 'List is Not Empty'}
                </div>
              </div>
            </div>

            {/* Selected Node inspector — populated by clicking any node
                in the 3D scene, or by Peek (Head). */}
            <div className="linked-list-node-card">
              <div className="linked-list-node-card-title">Selected Node</div>
              {selectedNode ? (
                <>
                  <div className="linked-list-node-card-row">
                    <span>Data</span>
                    <strong>{selectedNode.value}</strong>
                  </div>
                  <div className="linked-list-node-card-row">
                    <span>Position</span>
                    <strong>{selectedIndex + 1}</strong>
                  </div>
                  <div className="linked-list-node-card-row">
                    <span>Next</span>
                    <strong>
                      {selectedIndex + 1 < order.length ? `Node ${order[selectedIndex + 1].value}` : 'NULL'}
                    </strong>
                  </div>
                  <div className="linked-list-node-card-badges">
                    {selectedIndex === 0 && <span className="linked-list-node-card-badge">HEAD</span>}
                    {selectedIndex === order.length - 1 && (
                      <span className="linked-list-node-card-badge">Last Node</span>
                    )}
                  </div>
                </>
              ) : (
                <p className="linked-list-node-card-empty">Click any node in the scene to inspect it.</p>
              )}
            </div>

            <div className={`linked-list-detail-card ${selectedTopic ? 'active' : ''}`}>
              <div className="linked-list-detail-eyebrow">
                <Link2 size={12} />
                <span>{copy.eyebrow}</span>
              </div>
              <h3 className="linked-list-detail-title">{copy.title}</h3>
              <p className="linked-list-detail-body">{copy.body}</p>
            </div>

            <div className="linked-list-dimension-section">
              <div className="linked-list-dimension-section-title">Learn About</div>
              <div className="linked-list-pill-row">
                {Object.keys(TOPIC_INFO).map((key) => (
                  <button
                    key={key}
                    className={`linked-list-pill ${selectedTopic === key ? 'active' : ''}`}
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

      {/* Bottom controls — grouped into Insert and Delete clusters so the
          operation set reads clearly (spec section 15/19). */}
      <div className="linked-list-toolbar-container">
        <div className="linked-list-toolbar-panel">
          <div className="linked-list-input-group">
            <input
              type="number"
              inputMode="numeric"
              className="linked-list-value-input"
              placeholder="Value"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              aria-label="Value"
            />
          </div>
          <div className="linked-list-input-group">
            <input
              type="number"
              inputMode="numeric"
              min="1"
              step="1"
              className="linked-list-position-input"
              placeholder="Position"
              value={inputPosition}
              onChange={(e) => setInputPosition(e.target.value)}
              aria-label="Position (1 = beginning)"
              title="1 = beginning"
            />
          </div>

          <div className="linked-list-toolbar-group is-insert">
            <span className="linked-list-toolbar-group-label">Insert</span>
            <button
              className="linked-list-toolbar-btn"
              onClick={handleInsertBeginning}
              disabled={isBusy || isTraversing}
              title="Insert this value at the Beginning"
            >
              <ArrowLeftToLine size={15} />
              <span>Begin</span>
            </button>
            <button
              className="linked-list-toolbar-btn"
              onClick={handleInsertEnd}
              disabled={isBusy || isTraversing}
              title="Insert this value at the End"
            >
              <ArrowRightToLine size={15} />
              <span>End</span>
            </button>
            <button
              className="linked-list-toolbar-btn"
              onClick={handleInsertPosition}
              disabled={isBusy || isTraversing}
              title="Insert this value at the given Position"
            >
              <ListPlus size={15} />
              <span>Position</span>
            </button>
          </div>

          <div className="linked-list-toolbar-divider" />

          <div className="linked-list-toolbar-group is-delete">
            <span className="linked-list-toolbar-group-label">Delete</span>
            <button
              className="linked-list-toolbar-btn"
              onClick={handleDeleteBeginning}
              disabled={isBusy || isTraversing}
              title="Delete the Beginning node"
            >
              <Trash2 size={15} />
              <span>Begin</span>
            </button>
            <button
              className="linked-list-toolbar-btn"
              onClick={handleDeleteEnd}
              disabled={isBusy || isTraversing}
              title="Delete the End node"
            >
              <Trash2 size={15} />
              <span>End</span>
            </button>
            <button
              className="linked-list-toolbar-btn"
              onClick={handleDeletePosition}
              disabled={isBusy || isTraversing}
              title="Delete the node at the given Position"
            >
              <Trash2 size={15} />
              <span>Position</span>
            </button>
          </div>

          <div className="linked-list-toolbar-divider" />

          <button
            className={`linked-list-toolbar-btn ${isTraversing ? 'active' : ''}`}
            onClick={handleTraverse}
            disabled={isTraversing}
            title="Traverse the list from HEAD to NULL"
          >
            <Play size={15} />
            <span>Traverse</span>
          </button>
          <button className="linked-list-toolbar-btn" onClick={handlePeekHead} title="Look at the HEAD node">
            <Eye size={15} />
            <span>Peek</span>
          </button>

          <button
            className="linked-list-toolbar-btn linked-list-ai-tutor-btn"
            onClick={handleAskAITutor}
            title="Get help from the AI Tutor on Singly Linked List (DSA)"
          >
            <Sparkles size={15} />
            <span>Ask AI Tutor</span>
          </button>

          <div className="linked-list-toolbar-divider" />

          <button className="linked-list-toolbar-btn" onClick={handleReset} title="Clear the list and reset the camera">
            <RotateCcw size={15} />
            <span>Reset</span>
          </button>

          <div className="linked-list-toolbar-divider" />

          <button className="linked-list-toolbar-btn" onClick={handleZoomIn} title="Zoom in">
            <ZoomIn size={15} />
            <span>Zoom In</span>
          </button>
          <button className="linked-list-toolbar-btn" onClick={handleZoomOut} title="Zoom out">
            <ZoomOut size={15} />
            <span>Zoom Out</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export default LinkedListViewer

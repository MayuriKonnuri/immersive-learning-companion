import React, { useEffect, useRef, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import {
  initTextQuality,
  baseTextureWidth,
  createScaledCanvas,
  finishTextTexture,
  textPlaneMaterialProps,
  updateLabelResolution,
  getPixelRatio,
  LABEL_SURFACE_Z,
  TAP_MOVE_TOLERANCE_PX,
  addMoveModeToggle,
} from '../../utils/crispText'
import { ArrowLeft, RotateCcw, ZoomIn, ZoomOut, Play, Pause, BookOpen, GitBranch, Sparkles } from 'lucide-react'
import {
  MAX_VISUAL_N,
  DEFAULT_N,
  FACTORIAL_SUMMARY,
  TOPIC_INFO,
  getFactorialExplorerCopy,
  buildFactorialChain,
  layoutTree,
  buildAnimationEvents,
  validateInput,
  getCurrentCallExplanation,
} from '../../data/factorialRecursionData'
import { useModuleProgress } from '../../hooks/useModuleProgress'
import './FactorialRecursionViewer.css'

// ---------------------------------------------------------------------
// Scene geometry — plain numbers, kept together the same way every
// other DSA module's constants are. A node here is a single labelled
// card, same as FibonacciRecursionViewer, because a recursive call has
// one identity — F(n) — not two fields; what matters is the PARENT ->
// CHILD connection, drawn as an explicit directional connector below
// each card.
//
// Unlike Fibonacci's binary tree, a factorial chain never has more than
// one node per depth (n + 1 calls total, max), so — unlike
// computeLayoutMetrics in the Fibonacci module — node size never needs
// to shrink for a "wider" tree: it only ever gets TALLER. Fixed metrics
// keep every card exactly as readable at n = 15 as at n = 5.
// ---------------------------------------------------------------------
const METRICS = {
  nodeW: 1.3,
  nodeH: 0.98,
  nodeD: 0.5,
  spacingX: 1.62,
  spacingY: 1.7,
}
// Small per-depth horizontal offset — the "slightly diagonal" chain the
// spec asks for instead of a perfectly straight vertical stack, purely
// so consecutive cards and connectors stay visually distinct.
const DIAGONAL_SLOTS_PER_DEPTH = 0.55

const BASE_EMISSIVE = 0.22
const RESOLVED_EMISSIVE = 0.6
const BASE_CASE_EMISSIVE = 0.5
const SELECT_EMISSIVE = 1.55

// Teaching-mode pacing: every Play step stays visible for this long
// before the next one is revealed (5s). COUNTDOWN_TICK_MS only drives
// the "next step in Ns" readout — it never itself advances the animation.
const STEP_DELAY_MS = 5000
const COUNTDOWN_TICK_MS = 250
const CAMERA_TRANSITION_MS = 650

const CALL_COLOR = 0x7e22ce // violet — every non-base-case call, resolved or not
const BASE_COLOR = 0xf59e0b // marigold — the base case (F(0))

// --- Camera framing --------------------------------------------------
// Never one hard-coded camera position that only works for one n. The
// camera is computed from the chain's actual width/depth, the
// viewport's aspect ratio, and the space the Explorer panel covers —
// the same computation shape every other DSA viewer's computeFraming
// uses.
const CAMERA_DIR = new THREE.Vector3(1.5, 0.55, 3.1).normalize()
const CAMERA_FOV_DEG = 45
const CAMERA_VERTICAL_HALF_FOV_RAD = THREE.MathUtils.degToRad(CAMERA_FOV_DEG / 2)
const FRAMING_MARGIN = 1.08

const SIDEBAR_RESERVED_PX = 380
const VIEWPORT_GUTTER_PX = 48
const VIEWPORT_LEFT_PAD_PX = 48

/**
 * computeFraming
 * ----------------
 * Camera position + OrbitControls target that fit a bounding box
 * [minX, maxX] x [topY, bottomY] inside the usable area beside the
 * fixed-width Explorer panel.
 */
const NARROW_VIEWPORT_PX = 768 // mirrors the CSS breakpoint where the Explorer becomes a bottom sheet
const TABLET_VIEWPORT_PX = 1100 // mirrors the tablet breakpoint where the Explorer narrows
const TABLET_SIDEBAR_RESERVED_PX = 300

function computeFraming(
  minX,
  maxX,
  topY,
  bottomY,
  aspect = 16 / 9,
  viewportWidthPx = 1600,
  viewportHeightPx = 900
) {
  const contentCenterX = (minX + maxX) / 2
  const contentWidth = Math.max(maxX - minX, 1)
  const centerY = (topY + bottomY) / 2
  const halfHeight = Math.max((topY - bottomY) / 2, 0.6)

  // Phones: the Explorer is a bottom sheet (not a right-hand column), so keep
  // the full width and reserve the lower part of the screen instead.
  const narrow = viewportWidthPx <= NARROW_VIEWPORT_PX
  const sidebarReserved =
    viewportWidthPx <= TABLET_VIEWPORT_PX ? TABLET_SIDEBAR_RESERVED_PX : SIDEBAR_RESERVED_PX

  const leftPadFrac = narrow
    ? THREE.MathUtils.clamp(16 / viewportWidthPx, 0, 0.1)
    : THREE.MathUtils.clamp(VIEWPORT_LEFT_PAD_PX / viewportWidthPx, 0, 0.2)
  const rightPadFrac = narrow
    ? THREE.MathUtils.clamp(16 / viewportWidthPx, 0, 0.1)
    : THREE.MathUtils.clamp((sidebarReserved + VIEWPORT_GUTTER_PX) / viewportWidthPx, 0, 0.6)
  const usableFrac = Math.max(1 - leftPadFrac - rightPadFrac, 0.25)
  const usableCenterFrac = leftPadFrac + usableFrac / 2

  const topPadFracV = narrow ? THREE.MathUtils.clamp(64 / viewportHeightPx, 0, 0.2) : 0
  const bottomPadFracV = narrow
    ? Math.min((0.28 * viewportHeightPx + 256) / viewportHeightPx, 0.65)
    : 0
  const usableFracV = Math.max(1 - topPadFracV - bottomPadFracV, 0.3)
  const usableCenterFracV = topPadFracV + usableFracV / 2

  const horizontalHalfFovRad = Math.atan(Math.tan(CAMERA_VERTICAL_HALF_FOV_RAD) * aspect)
  const distanceForWidth = contentWidth / (2 * usableFrac * Math.tan(horizontalHalfFovRad))
  const distanceForHeight = halfHeight / (usableFracV * Math.tan(CAMERA_VERTICAL_HALF_FOV_RAD))
  const distance = THREE.MathUtils.clamp(
    Math.max(distanceForWidth, distanceForHeight) * FRAMING_MARGIN,
    4,
    42
  )

  const visibleHalfWidth = Math.tan(horizontalHalfFovRad) * distance
  const visibleHalfHeight = Math.tan(CAMERA_VERTICAL_HALF_FOV_RAD) * distance
  const targetX = contentCenterX + visibleHalfWidth * (1 - 2 * usableCenterFrac)
  const targetY = centerY - visibleHalfHeight * (1 - 2 * usableCenterFracV)

  const target = new THREE.Vector3(targetX, targetY, 0)
  const position = target.clone().addScaledVector(CAMERA_DIR, distance)
  return { target, position }
}

const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3)

/** Disposes geometries/materials/textures for an object and everything
 *  under it. */
function disposeObject3D(root) {
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose()
    if (obj.material) {
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material]
      materials.forEach((mat) => {
        if (mat.map) mat.map.dispose()
        mat.dispose()
      })
    }
  })
}

/** Rounded/beveled box profile — soft edges that catch the light,
 *  giving each call a "card" silhouette rather than a plain cube. Same
 *  plain Shape + ExtrudeGeometry approach every other DSA module's
 *  rounded node uses, no extra libs. */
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
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 6,
  })
  geometry.center()
  return geometry
}

/**
 * makeNodeLabelTexture
 * -----------------------
 * Two (or three, for the base case) lines printed straight onto a
 * transparent canvas, laid over the card's own colored face: line 1 is
 * always "F(n)"; line 2 is the equation while unresolved, or the actual
 * computed value once `resolved` is true, or "BASE CASE" / the returned
 * value for the base case. The label always reflects the REAL state of
 * that exact call, never a hardcoded guess.
 */
function makeNodeLabelTexture(node, resolved, metrics, texW = 768) {
  const aspect = metrics.nodeW / metrics.nodeH
  const canvasW = 384
  const canvasH = Math.round(canvasW / aspect)
  // Drawing stays in the logical canvasW x canvasH space; the canvas itself
  // is texW physical pixels wide (DPR/zoom-aware, see utils/crispText.js).
  const { canvas, ctx } = createScaledCanvas(canvasW, canvasH, texW)
  ctx.clearRect(0, 0, canvasW, canvasH)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  const maxTextWidth = canvasW * 0.86

  /** Shrinks `text` at `weight` starting from `startSize` until it fits
   *  maxTextWidth, never going below `minSize`, so long numbers/
   *  expressions never get cut off. */
  const fitFont = (text, weight, startSize, minSize) => {
    let size = startSize
    ctx.font = `${weight} ${size}px 'Segoe UI', sans-serif`
    while (ctx.measureText(text).width > maxTextWidth && size > minSize) {
      size -= 2
      ctx.font = `${weight} ${size}px 'Segoe UI', sans-serif`
    }
    return size
  }

  const heading = `F(${node.n})`

  if (node.isBaseCase) {
    // Three-line hierarchy for the base case, matching the call itself /
    // "BASE CASE" caption / returned value.
    const headSize = fitFont(heading, 800, canvasH * 0.34, canvasH * 0.2)
    ctx.font = `800 ${headSize}px 'Segoe UI', sans-serif`
    ctx.fillStyle = '#ffffff'
    ctx.fillText(heading, canvasW / 2, canvasH * 0.32)

    const captionSize = Math.max(canvasH * 0.12, 14)
    ctx.font = `700 ${captionSize}px 'Segoe UI', sans-serif`
    ctx.fillStyle = '#fde68a'
    ctx.fillText('BASE CASE', canvasW / 2, canvasH * 0.58)

    const valueText = `\u2192 ${node.result}`
    const valueSize = fitFont(valueText, 800, canvasH * 0.22, canvasH * 0.14)
    ctx.font = `800 ${valueSize}px 'Segoe UI', sans-serif`
    ctx.fillStyle = '#fff7d6'
    ctx.fillText(valueText, canvasW / 2, canvasH * 0.8)
  } else {
    // Two-line hierarchy: F(n) stays the single most prominent thing on
    // the card; the equation/result underneath is readable but visibly
    // secondary.
    const headSize = fitFont(heading, 800, canvasH * 0.36, canvasH * 0.22)
    ctx.font = `800 ${headSize}px 'Segoe UI', sans-serif`
    ctx.fillStyle = '#ffffff'
    ctx.fillText(heading, canvasW / 2, canvasH * 0.38)

    const resolvedNow = resolved && node.result !== null
    const sub = resolvedNow ? `= ${node.result}` : `${node.n} \u00d7 F(${node.n - 1})`
    const subColor = resolvedNow ? '#fff7d6' : '#e9d5ff'
    const subWeight = resolvedNow ? 800 : 700
    const subSize = fitFont(sub, subWeight, canvasH * 0.22, canvasH * 0.12)
    ctx.font = `${subWeight} ${subSize}px 'Segoe UI', sans-serif`
    ctx.fillStyle = subColor
    ctx.fillText(sub, canvasW / 2, canvasH * 0.7)
  }

  return finishTextTexture(canvas)
}

/** Small downward chevron sprite — the directional connection cue
 *  (F(n) ↓ F(n-1)) without needing full 3D arrow geometry per edge.
 *  Built once and reused since every connector's arrow looks identical. */
const ARROW_TEXTURE = (() => {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#f5d0fe'
  ctx.beginPath()
  ctx.moveTo(32, 52)
  ctx.lineTo(10, 16)
  ctx.lineTo(54, 16)
  ctx.closePath()
  ctx.fill()
  return new THREE.CanvasTexture(canvas)
})()

/** One node = one rounded card + its printed label. `userData.node`
 *  carries the recursion-call data this mesh represents, so a click
 *  raycast can walk straight back from "which mesh got hit" to "which
 *  recursive call is that". */
function createNodeMesh(node, metrics, baseTexW) {
  const group = new THREE.Group()
  const isBase = node.isBaseCase

  const boxMaterial = new THREE.MeshStandardMaterial({
    color: isBase ? BASE_COLOR : CALL_COLOR,
    metalness: 0.32,
    roughness: 0.42,
    emissive: isBase ? 0x78350f : 0x3b0764,
    emissiveIntensity: BASE_EMISSIVE,
    transparent: true,
    opacity: 1,
  })
  const box = new THREE.Mesh(
    createRoundedBoxGeometry(metrics.nodeW, metrics.nodeH, metrics.nodeD, 0.09),
    boxMaterial
  )
  group.add(box)

  const labelMaterial = new THREE.MeshBasicMaterial({
    map: makeNodeLabelTexture(node, true, metrics, baseTexW),
    ...textPlaneMaterialProps(),
  })
  const label = new THREE.Mesh(new THREE.PlaneGeometry(metrics.nodeW * 0.96, metrics.nodeH * 0.96), labelMaterial)
  label.position.z = metrics.nodeD / 2 + LABEL_SURFACE_Z
  group.add(label)

  group.userData.node = node
  group.userData.box = box
  group.userData.label = label
  group.userData.metrics = metrics
  group.userData.labelResolvedState = true
  group.userData.baseTexW = baseTexW
  group.userData.texW = baseTexW
  return group
}

/** Swaps one node's label for a texture of `texW` px (zoom-based LOD). */
function rebuildNodeLabel(group, texW) {
  const label = group.userData.label
  const old = label.material.map
  label.material.map = makeNodeLabelTexture(group.userData.node, group.userData.labelResolvedState, group.userData.metrics, texW)
  if (old) old.dispose()
  group.userData.texW = texW
}

/** Applies the current revealed / resolved / selected state to one
 *  node's meshes. Called both right after Build (everything revealed +
 *  resolved at once) and, imperatively, on every animation tick or
 *  selection change — this is the single place that decides what a
 *  node LOOKS like, so the visuals can never drift from the underlying
 *  recursion-chain data. */
function applyNodeVisual(group, { revealed, resolved, selected }) {
  group.visible = revealed
  if (!revealed) return
  const node = group.userData.node
  const box = group.userData.box
  const label = group.userData.label

  const emissiveIntensity = selected
    ? SELECT_EMISSIVE
    : node.isBaseCase
      ? BASE_CASE_EMISSIVE
      : resolved
        ? RESOLVED_EMISSIVE
        : BASE_EMISSIVE
  box.material.emissiveIntensity = emissiveIntensity

  if (group.userData.labelResolvedState !== resolved) {
    const oldTexture = label.material.map
    label.material.map = makeNodeLabelTexture(node, resolved, group.userData.metrics, group.userData.texW)
    label.material.needsUpdate = true
    if (oldTexture) oldTexture.dispose()
    group.userData.labelResolvedState = resolved
  }
}

/** One connector = a thin line from the bottom edge of a parent card to
 *  the top edge of a child card, plus a small arrow sprite partway
 *  along it pointing toward the child — "F(n) calls F(n-1)", not just
 *  "these two boxes are related". */
function createConnector(fromV, toV) {
  const group = new THREE.Group()
  const material = new THREE.LineBasicMaterial({ color: 0xf0abfc, transparent: true, opacity: 0.55 })
  const geometry = new THREE.BufferGeometry().setFromPoints([fromV, toV])
  const line = new THREE.Line(geometry, material)
  group.add(line)

  const arrowMaterial = new THREE.SpriteMaterial({
    map: ARROW_TEXTURE,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  })
  const arrow = new THREE.Sprite(arrowMaterial)
  arrow.scale.set(0.22, 0.22, 1)
  arrow.position.copy(fromV.clone().lerp(toV, 0.6))
  group.add(arrow)

  return { group, line, arrow }
}

/**
 * FactorialRecursionViewer
 * ---------------------------
 * The eighth DSA 3D viewer, alongside Stack, Simple Queue, Circular
 * Queue, Priority Queue, Deque, Singly Linked List, and Fibonacci Using
 * Recursion. Like Fibonacci, this one visualizes a PROCESS rather than
 * a live data structure the student mutates: the actual call chain
 * recursive factorial makes for a chosen n, built once by
 * factorialRecursionData.buildFactorialChain (the single authoritative
 * calculation) and then either shown solved right away (Build Tree) or
 * replayed call-by-call, then return-by-return (Play), exactly as
 * recorded. Unlike Fibonacci, factorial makes exactly ONE recursive
 * call per level, so the chain never branches — every node has at most
 * one child.
 */
export const FactorialRecursionViewer = ({ onBack }) => {
  const containerRef = useRef(null)
  const sceneRef = useRef(null)
  const cameraRef = useRef(null)
  const rendererRef = useRef(null)
  const controlsRef = useRef(null)
  const rafRef = useRef(null)
  const resizeObserverRef = useRef(null)
  const raycasterRef = useRef(new THREE.Raycaster())
  const pointerRef = useRef(new THREE.Vector2())

  const chainGroupRef = useRef(null)
  const chainRef = useRef(null)
  const nodeMeshesRef = useRef(new Map())
  const labelBaseTexWRef = useRef(768)
  const connectorMeshesRef = useRef(new Map())
  const revealedIdsRef = useRef(new Set())
  const resolvedIdsRef = useRef(new Set())
  const eventsRef = useRef([])
  const eventIndexRef = useRef(0)
  const playTimerRef = useRef(null)
  // Teaching-mode pacing: countdownIntervalRef only re-renders the "next
  // step in Ns" readout; stepStartedAtRef/stepDurationRef are what let
  // Pause compute exact remaining time so Play resumes mid-step instead
  // of restarting the step's countdown.
  const countdownIntervalRef = useRef(null)
  const stepStartedAtRef = useRef(0)
  const stepDurationRef = useRef(STEP_DELAY_MS)
  const pausedRemainingRef = useRef(null)
  const isPausedRef = useRef(false)
  const selectedNodeIdRef = useRef(null)
  const cameraTransitionRef = useRef(null)
  const messageTimeoutRef = useRef(null)

  const [inputValue, setInputValue] = useState(String(DEFAULT_N))
  const [hasTree, setHasTree] = useState(false)
  const [stats, setStats] = useState(null)
  const [selectedNodeId, setSelectedNodeId] = useState(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [isPaused, setIsPaused] = useState(false)
  const [playbackDone, setPlaybackDone] = useState(false)
  const [stepCountdownSec, setStepCountdownSec] = useState(null)
  const [stepNumberInfo, setStepNumberInfo] = useState(null)
  const [selectedTopic, setSelectedTopic] = useState(null)
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)
  const [message, setMessage] = useState(null)

  const reportProgress = useModuleProgress('factorial_recursion', 'dsa')
  const navigate = useNavigate()
  const copy = getFactorialExplorerCopy(selectedTopic)

  const showMessage = useCallback((text) => {
    setMessage(text)
    if (messageTimeoutRef.current) clearTimeout(messageTimeoutRef.current)
    messageTimeoutRef.current = setTimeout(() => setMessage(null), 3200)
  }, [])

  // ---------------------------------------------------------------------
  // refreshAllVisuals — re-derives every node's and connector's on-screen
  // state from the current ref data (revealed/resolved sets, selection).
  // Cheap even at MAX_VISUAL_N (16 calls), so it's simplest to just call
  // this after ANY change rather than track per-node diffs by hand.
  // ---------------------------------------------------------------------
  const refreshAllVisuals = useCallback(() => {
    const chain = chainRef.current
    if (!chain) return
    const selectedId = selectedNodeIdRef.current

    nodeMeshesRef.current.forEach((group, id) => {
      const revealed = revealedIdsRef.current.has(id)
      const resolved = resolvedIdsRef.current.has(id)
      const selected = id === selectedId
      applyNodeVisual(group, { revealed, resolved, selected })
    })

    connectorMeshesRef.current.forEach((entry, childId) => {
      const revealed = revealedIdsRef.current.has(childId)
      entry.group.visible = revealed
    })
  }, [])

  const clearSceneObjects = useCallback(() => {
    const scene = sceneRef.current
    if (chainGroupRef.current && scene) {
      scene.remove(chainGroupRef.current)
      disposeObject3D(chainGroupRef.current)
    }
    chainGroupRef.current = null
    nodeMeshesRef.current = new Map()
    connectorMeshesRef.current = new Map()
  }, [])

  const flyCameraTo = useCallback((target, position) => {
    const camera = cameraRef.current
    const controls = controlsRef.current
    if (!camera || !controls) return
    cameraTransitionRef.current = {
      fromPos: camera.position.clone(),
      toPos: position,
      fromTarget: controls.target.clone(),
      toTarget: target,
      startedAt: performance.now(),
    }
  }, [])

  const frameCameraToChain = useCallback(
    (chain) => {
      const container = containerRef.current
      if (!container) return
      const aspect = container.clientWidth / container.clientHeight
      const positions = Object.values(chain.nodesById).map((n) => n._pos.x)
      const minX = Math.min(...positions) - METRICS.nodeW / 2 - 0.6
      const maxX = Math.max(...positions) + METRICS.nodeW / 2 + 0.6
      const topY = METRICS.nodeH / 2 + 0.65
      const bottomY = -chain.stats.maxDepth * METRICS.spacingY - METRICS.nodeH / 2 - 0.55
      const { target, position } = computeFraming(minX, maxX, topY, bottomY, aspect, container.clientWidth, container.clientHeight)
      flyCameraTo(target, position)
    },
    [flyCameraTo]
  )

  const resetCameraToIdle = useCallback(() => {
    const container = containerRef.current
    if (!container) return
    const aspect = container.clientWidth / container.clientHeight
    const { target, position } = computeFraming(-1.4, 1.4, 1.1, -1.4, aspect, container.clientWidth, container.clientHeight)
    flyCameraTo(target, position)
  }, [flyCameraTo])

  // ---------------------------------------------------------------------
  // Scene setup — runs once on mount. Builds the renderer, camera,
  // lighting, controls, the animation loop (incl. the camera fly-to
  // transition), resize handling, and click-to-inspect raycasting.
  // Building the chain itself happens later, in handleBuildTree.
  // ---------------------------------------------------------------------
  useEffect(() => {
    if (!containerRef.current) return
    const container = containerRef.current
    const width = container.clientWidth
    const height = container.clientHeight

    const scene = new THREE.Scene()
    sceneRef.current = scene

    const camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEG, width / height, 0.3, 100)
    const idle = computeFraming(-1.4, 1.4, 1.1, -1.4, width / height, width, height)
    camera.position.copy(idle.position)
    cameraRef.current = camera

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setSize(width, height)
    renderer.setPixelRatio(getPixelRatio())
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.1
    container.appendChild(renderer.domElement)
    initTextQuality(renderer)
    rendererRef.current = renderer

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.minDistance = 3.5
    controls.maxDistance = 40
    controls.target.copy(idle.target)
    // Rotate / pan / zoom are distinct, on desktop and touch:
    //   left-drag = rotate, right-drag or Shift+left-drag = pan, wheel = zoom (towards the pointer);
    //   one finger = rotate, two fingers = pinch-zoom + pan; arrow keys pan once the canvas has focus.
    controls.enablePan = true
    controls.screenSpacePanning = true
    controls.zoomToCursor = true
    controls.panSpeed = 1.2
    controls.rotateSpeed = 0.8
    controls.keyPanSpeed = 20
    addMoveModeToggle(controls, renderer.domElement)
    controls.object.userData.controls = controls
    controls.addEventListener('start', () => { camera.userData.userMoved = true })
    controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }
    renderer.domElement.tabIndex = 0
    controls.listenToKeyEvents(renderer.domElement)
    // A user drag/zoom takes over from any running fly-to animation instead of fighting it.
    const handleControlsStart = () => {
      cameraTransitionRef.current = null
    }
    controls.addEventListener('start', handleControlsStart)
    const handleContextMenu = (event) => event.preventDefault()
    renderer.domElement.addEventListener('contextmenu', handleContextMenu)
    controlsRef.current = controls

    scene.add(new THREE.AmbientLight(0xffffff, 0.85))
    const magentaLight = new THREE.DirectionalLight(0xd946ef, 1.6)
    magentaLight.position.set(6, 6, 4)
    scene.add(magentaLight)
    const marigoldLight = new THREE.DirectionalLight(0xf59e0b, 1.1)
    marigoldLight.position.set(-5, -3, -4)
    scene.add(marigoldLight)

    let lastLabelLodAt = 0
    const animate = () => {
      rafRef.current = requestAnimationFrame(animate)
      const now = performance.now()

      const transition = cameraTransitionRef.current
      if (transition) {
        const t = Math.min(1, (now - transition.startedAt) / CAMERA_TRANSITION_MS)
        const eased = easeOutCubic(t)
        camera.position.lerpVectors(transition.fromPos, transition.toPos, eased)
        controls.target.lerpVectors(transition.fromTarget, transition.toTarget, eased)
        if (t >= 1) cameraTransitionRef.current = null
      }

      controls.update()

      // Re-render only the labels that are large on screen at a higher
      // resolution (and drop them back when the camera moves away).
      if (now - lastLabelLodAt > 160) {
        lastLabelLodAt = now
        updateLabelResolution({
          camera,
          renderer,
          items: nodeMeshesRef.current.values(),
          fovDeg: CAMERA_FOV_DEG,
          baseW: labelBaseTexWRef.current,
          labelWorldWidth: (g) => g.userData.metrics.nodeW * 0.96,
          rebuild: rebuildNodeLabel,
        })
      }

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
      renderer.setSize(w, h)
    }
    const resizeObserver = new ResizeObserver(handleResize)
    resizeObserver.observe(container)
    resizeObserverRef.current = resizeObserver

    const selectAt = (event) => {
      if (!chainRef.current) return
      const rect = renderer.domElement.getBoundingClientRect()
      pointerRef.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      pointerRef.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
      raycasterRef.current.setFromCamera(pointerRef.current, camera)
      const visibleGroups = Array.from(nodeMeshesRef.current.values()).filter((g) => g.visible)
      const intersects = raycasterRef.current.intersectObjects(visibleGroups, true)
      if (intersects.length === 0) return
      let obj = intersects[0].object
      while (obj && !obj.userData?.node && obj.parent) obj = obj.parent
      if (obj?.userData?.node) {
        selectedNodeIdRef.current = obj.userData.node.id
        setSelectedNodeId(obj.userData.node.id)
        refreshAllVisuals()
        reportProgress('selected_node')
      }
    }

    // Select on a genuine click/tap only — a rotate/pan drag that happens to
    // start over a node (very common with touch) must not change the selection.
    const down = { x: 0, y: 0, button: -1, modified: false }
    const handlePointerDown = (event) => {
      down.x = event.clientX
      down.y = event.clientY
      down.button = event.isPrimary ? event.button : -1
      down.modified = event.shiftKey || event.ctrlKey || event.metaKey
    }
    const handlePointerUp = (event) => {
      if (down.button !== 0 || down.modified) return
      if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > TAP_MOVE_TOLERANCE_PX) return
      selectAt(event)
    }
    renderer.domElement.addEventListener('pointerdown', handlePointerDown)
    renderer.domElement.addEventListener('pointerup', handlePointerUp)

    return () => {
      cancelAnimationFrame(rafRef.current)
      resizeObserver.disconnect()
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown)
      renderer.domElement.removeEventListener('pointerup', handlePointerUp)
      renderer.domElement.removeEventListener('contextmenu', handleContextMenu)
      controls.removeEventListener('start', handleControlsStart)
      controls.dispose()
      renderer.dispose()
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement)
      }
      if (chainGroupRef.current) disposeObject3D(chainGroupRef.current)
      disposeObject3D(scene)
      if (playTimerRef.current) clearTimeout(playTimerRef.current)
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current)
      if (messageTimeoutRef.current) clearTimeout(messageTimeoutRef.current)
    }
    // Mount-once setup — refreshAllVisuals/reportProgress are stable
    // callbacks, so omitting them from deps never causes stale closures.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---------------------------------------------------------------------
  // Teaching-mode pacing helpers. clearStepTimer stops both the pending
  // step's setTimeout and its countdown ticker together (used by Build
  // Tree, Reset, entering a new n, and unmount) so no duplicate timers
  // can ever accumulate across repeated Play/Pause/Reset presses.
  // applyEventAt reveals/resolves exactly one recorded call/return event
  // (from buildAnimationEvents) and updates the step-number readout.
  // scheduleNextStep is what actually waits — it never touches the
  // Three.js render loop, only the moment the NEXT step is revealed.
  // ---------------------------------------------------------------------
  const clearStepTimer = useCallback(() => {
    if (playTimerRef.current) {
      clearTimeout(playTimerRef.current)
      playTimerRef.current = null
    }
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current)
      countdownIntervalRef.current = null
    }
  }, [])

  const applyEventAt = useCallback(
    (idx) => {
      const events = eventsRef.current
      const chain = chainRef.current
      const event = events[idx]
      if (!event || !chain) return
      const node = chain.nodesById[event.id]
      if (event.type === 'call') {
        revealedIdsRef.current.add(event.id)
        if (node.isBaseCase) resolvedIdsRef.current.add(event.id)
      } else {
        resolvedIdsRef.current.add(event.id)
      }
      selectedNodeIdRef.current = event.id
      setSelectedNodeId(event.id)
      refreshAllVisuals()
      setStepNumberInfo({ current: idx + 1, total: events.length })
    },
    [refreshAllVisuals]
  )

  const startCountdownTicker = useCallback((durationMs) => {
    if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current)
    const tick = () => {
      const elapsed = performance.now() - stepStartedAtRef.current
      setStepCountdownSec(Math.max(0, Math.ceil((durationMs - elapsed) / 1000)))
    }
    tick()
    countdownIntervalRef.current = setInterval(tick, COUNTDOWN_TICK_MS)
  }, [])

  const finishPlayback = useCallback(() => {
    clearStepTimer()
    setIsPlaying(false)
    setPlaybackDone(true)
    setStepCountdownSec(null)
    const finishedChain = chainRef.current
    if (finishedChain) {
      showMessage(`Recursion complete — F(${finishedChain.stats.input}) = ${finishedChain.stats.result}.`)
    }
    reportProgress('played_animation')
  }, [clearStepTimer, showMessage, reportProgress])

  const scheduleNextStep = useCallback(
    (delayMs) => {
      stepStartedAtRef.current = performance.now()
      stepDurationRef.current = delayMs
      startCountdownTicker(delayMs)
      playTimerRef.current = setTimeout(() => {
        const idx = eventIndexRef.current
        const events = eventsRef.current
        if (idx >= events.length) {
          finishPlayback()
          return
        }
        applyEventAt(idx)
        eventIndexRef.current = idx + 1
        if (eventIndexRef.current >= events.length) {
          finishPlayback()
          return
        }
        scheduleNextStep(STEP_DELAY_MS)
      }, delayMs)
    },
    [applyEventAt, finishPlayback, startCountdownTicker]
  )

  // ---------------------------------------------------------------------
  // Build Tree — the ONE place a new recursion chain is created. Runs
  // the real recursive algorithm (buildFactorialChain), lays it out,
  // builds one mesh per call and one connector per parent/child edge,
  // and shows the whole thing already solved. Any in-progress Play
  // animation is stopped first.
  // ---------------------------------------------------------------------
  const handleBuildTree = useCallback(() => {
    const validated = validateInput(inputValue)
    if (!validated.ok) {
      showMessage(validated.error)
      return
    }
    const scene = sceneRef.current
    if (!scene) return

    clearStepTimer()
    isPausedRef.current = false
    pausedRemainingRef.current = null
    setIsPlaying(false)
    setIsPaused(false)
    setStepCountdownSec(null)
    setStepNumberInfo(null)

    clearSceneObjects()

    const chain = layoutTree(buildFactorialChain(validated.value))
    chainRef.current = chain

    const xs = Object.values(chain.nodesById).map((n) => n.x)
    const centerOffset = (Math.min(...xs) + Math.max(...xs)) / 2

    const group = new THREE.Group()
    scene.add(group)
    chainGroupRef.current = group

    const baseTexW = baseTextureWidth(Object.keys(chain.nodesById).length, METRICS.nodeW / METRICS.nodeH)
    labelBaseTexWRef.current = baseTexW
    const nodeMeshes = new Map()
    Object.values(chain.nodesById).forEach((node) => {
      const mesh = createNodeMesh(node, METRICS, baseTexW)
      const posX = (node.x - centerOffset) * METRICS.spacingX
      const posY = -node.depth * METRICS.spacingY
      mesh.position.set(posX, posY, 0)
      node._pos = { x: posX, y: posY }
      group.add(mesh)
      nodeMeshes.set(node.id, mesh)
    })

    const connectorMeshes = new Map()
    Object.values(chain.nodesById).forEach((node) => {
      if (!node.parentId) return
      const parentNode = chain.nodesById[node.parentId]
      const fromV = new THREE.Vector3(parentNode._pos.x, parentNode._pos.y - METRICS.nodeH / 2, 0.02)
      const toV = new THREE.Vector3(node._pos.x, node._pos.y + METRICS.nodeH / 2, 0.02)
      const connector = createConnector(fromV, toV)
      group.add(connector.group)
      connectorMeshes.set(node.id, connector)
    })

    nodeMeshesRef.current = nodeMeshes
    connectorMeshesRef.current = connectorMeshes

    const allIds = Object.keys(chain.nodesById)
    revealedIdsRef.current = new Set(allIds)
    resolvedIdsRef.current = new Set(allIds)
    eventsRef.current = buildAnimationEvents(chain)
    eventIndexRef.current = eventsRef.current.length
    selectedNodeIdRef.current = null

    refreshAllVisuals()

    setHasTree(true)
    setStats(chain.stats)
    setSelectedNodeId(null)
    setPlaybackDone(true)
    showMessage(
      `Built the recursion chain for F(${validated.value}) — ${chain.stats.totalCalls} calls, result ${chain.stats.result}.`
    )
    reportProgress('built_tree')

    frameCameraToChain(chain)
  }, [inputValue, showMessage, clearSceneObjects, refreshAllVisuals, reportProgress, frameCameraToChain, clearStepTimer])

  // ---------------------------------------------------------------------
  // Play / Pause — "teaching mode": steps through the SAME events
  // buildAnimationEvents derived from the chain (every call in the
  // order it was first entered, then every return in the order it
  // actually resolved), but each step now stays on screen for a full
  // STEP_DELAY_MS (5s) before the next one is revealed, so the
  // explanation panel has time to actually be read. Pause freezes the
  // exact remaining time on the current step; Play resumes from there
  // instead of restarting the step's countdown or the whole animation.
  // ---------------------------------------------------------------------
  const handlePlay = useCallback(() => {
    const chain = chainRef.current
    if (!chain || eventsRef.current.length === 0) return
    if (playTimerRef.current) return // a step is already scheduled — never stack timers

    if (isPausedRef.current) {
      // Resume mid-step: the current step's content is already on
      // screen, so just pick the countdown back up from where it froze.
      isPausedRef.current = false
      setIsPaused(false)
      setIsPlaying(true)
      setPlaybackDone(false)
      scheduleNextStep(pausedRemainingRef.current ?? STEP_DELAY_MS)
      return
    }

    // Fresh start (first Play, or Play again after playback finished).
    revealedIdsRef.current = new Set()
    resolvedIdsRef.current = new Set()
    eventIndexRef.current = 0
    selectedNodeIdRef.current = null
    setSelectedNodeId(null)
    refreshAllVisuals()
    setIsPaused(false)
    setIsPlaying(true)
    setPlaybackDone(false)

    // Step 1 appears immediately — the wait is for getting TO the
    // next step, not for seeing the first one.
    applyEventAt(0)
    eventIndexRef.current = 1
    if (eventsRef.current.length > 1) {
      scheduleNextStep(STEP_DELAY_MS)
    } else {
      finishPlayback()
    }
  }, [applyEventAt, scheduleNextStep, finishPlayback, refreshAllVisuals])

  const handlePause = useCallback(() => {
    if (playTimerRef.current) {
      const elapsed = performance.now() - stepStartedAtRef.current
      pausedRemainingRef.current = Math.max(0, stepDurationRef.current - elapsed)
    }
    clearStepTimer()
    isPausedRef.current = true
    setIsPlaying(false)
    setIsPaused(true)
  }, [clearStepTimer])

  const handleReset = useCallback(() => {
    clearStepTimer()
    clearSceneObjects()
    chainRef.current = null
    revealedIdsRef.current = new Set()
    resolvedIdsRef.current = new Set()
    eventsRef.current = []
    eventIndexRef.current = 0
    selectedNodeIdRef.current = null
    isPausedRef.current = false
    pausedRemainingRef.current = null
    stepDurationRef.current = STEP_DELAY_MS

    setHasTree(false)
    setStats(null)
    setSelectedNodeId(null)
    setIsPlaying(false)
    setIsPaused(false)
    setPlaybackDone(false)
    setStepCountdownSec(null)
    setStepNumberInfo(null)
    setInputValue(String(DEFAULT_N))
    setMessage(null)

    resetCameraToIdle()
  }, [clearSceneObjects, resetCameraToIdle, clearStepTimer])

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

  const handleAskAITutor = useCallback(() => {
    navigate('/ai-tutor', { state: { context: { subject: 'DSA', topic: 'Factorial Using Recursion' } } })
  }, [navigate])

  const handleSelectTopic = useCallback(
    (key) => {
      setSelectedTopic((current) => (current === key ? null : key))
      reportProgress('viewed_info')
    },
    [reportProgress]
  )

  useEffect(
    () => () => {
      if (messageTimeoutRef.current) clearTimeout(messageTimeoutRef.current)
    },
    []
  )

  const chain = chainRef.current
  const selectedNode = chain && selectedNodeId ? chain.nodesById[selectedNodeId] : null
  const isSelectedResolved = selectedNode
    ? selectedNode.isBaseCase || resolvedIdsRef.current.has(selectedNode.id)
    : false
  const explanation = getCurrentCallExplanation(selectedNode, chain?.nodesById, isSelectedResolved)

  return (
    <div className="fac-viewer-wrapper">
      {onBack && (
        <button onClick={onBack} className="fac-back-btn" title="Return to DSA">
          <ArrowLeft size={16} />
          <span>Back to DSA</span>
        </button>
      )}

      {message && <div className="fac-message-banner">{message}</div>}

      <div ref={containerRef} className="fac-canvas-container" />

      {/* Empty state — never a blank/broken-looking Three.js scene
          before the student has entered anything. */}
      {!hasTree && (
        <div className="fac-empty-state">
          <div className="fac-empty-state-icon">
            <GitBranch size={30} />
          </div>
          <h2>Factorial Using Recursion</h2>
          <p>Enter a value of n below and press Build Tree to see F(n) = n × F(n-1) unfold as a real recursive call chain.</p>
          <p className="fac-empty-state-hint">Supports n from 0 to {MAX_VISUAL_N} — every step must stay a safe, exact whole number.</p>
        </div>
      )}

      {/* Right-side explorer panel */}
      <aside className={`fac-sidebar ${!isSidebarOpen ? 'collapsed' : ''}`}>
        <div className="fac-sidebar-header">
          <button
            className="fac-sidebar-toggle-btn"
            onClick={() => setIsSidebarOpen((v) => !v)}
            title={isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          >
            <BookOpen size={17} color="#d946ef" />
            {isSidebarOpen && <span>Recursion Explorer</span>}
          </button>
          {isSidebarOpen && stats && <span className="fac-sidebar-count-badge">{stats.totalCalls} calls</span>}
        </div>

        {isSidebarOpen && (
          <div className="fac-sidebar-content">
            <p className="fac-summary">{FACTORIAL_SUMMARY}</p>

            {/* Current Call panel — updates dynamically whenever a node
                is selected (by click or during Play). */}
            <div className={`fac-current-call-card ${selectedNode ? 'active' : ''}`}>
              {stepNumberInfo && (
                <div className="fac-step-indicator">
                  <span className="fac-step-indicator-label">
                    Step {stepNumberInfo.current} of {stepNumberInfo.total}
                  </span>
                  {isPlaying && stepCountdownSec !== null && (
                    <span className="fac-step-indicator-countdown">Next step in {stepCountdownSec}s</span>
                  )}
                  {isPaused && <span className="fac-step-indicator-countdown">Paused</span>}
                </div>
              )}
              <div className="fac-current-call-eyebrow">
                <GitBranch size={12} />
                <span>Current Call</span>
              </div>
              {explanation ? (
                <>
                  <div className="fac-current-call-heading-row">
                    <h3 className="fac-current-call-heading">{explanation.heading}</h3>
                    <span className={`fac-current-call-badge ${selectedNode.isBaseCase ? 'base' : ''}`}>
                      {explanation.badge}
                    </span>
                  </div>
                  <ul className="fac-current-call-lines">
                    {explanation.lines.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="fac-current-call-empty">
                  {hasTree ? 'Click any node in the chain to inspect that call.' : 'Build a chain to start inspecting calls.'}
                </p>
              )}
            </div>

            {/* Statistics — computed straight from the actual recursion
                (buildFactorialChain's stats), never hardcoded — plus a
                compact, fixed Time/Space Complexity readout. */}
            {stats && (
              <div className="fac-stats-grid">
                <div className="fac-stats-cell">
                  <div className="fac-stats-label">Input n</div>
                  <div className="fac-stats-value">{stats.input}</div>
                </div>
                <div className="fac-stats-cell">
                  <div className="fac-stats-label">Result</div>
                  <div className="fac-stats-value">{stats.result}</div>
                </div>
                <div className="fac-stats-cell">
                  <div className="fac-stats-label">Function Calls</div>
                  <div className="fac-stats-value">{stats.totalCalls}</div>
                </div>
                <div className="fac-stats-cell">
                  <div className="fac-stats-label">Max Depth</div>
                  <div className="fac-stats-value">{stats.maxDepth}</div>
                </div>
                <div className="fac-stats-cell">
                  <div className="fac-stats-label">Time Complexity</div>
                  <div className="fac-stats-value">O(n)</div>
                </div>
                <div className="fac-stats-cell">
                  <div className="fac-stats-label">Space Complexity</div>
                  <div className="fac-stats-value">O(n)</div>
                </div>
              </div>
            )}

            <div className={`fac-detail-card ${selectedTopic ? 'active' : ''}`}>
              <div className="fac-detail-eyebrow">
                <GitBranch size={12} />
                <span>{copy.eyebrow}</span>
              </div>
              <h3 className="fac-detail-title">{copy.title}</h3>
              <p className="fac-detail-body">{copy.body}</p>
            </div>

            <div className="fac-dimension-section">
              <div className="fac-dimension-section-title">Learn About</div>
              <div className="fac-pill-row">
                {Object.keys(TOPIC_INFO).map((key) => (
                  <button
                    key={key}
                    className={`fac-pill ${selectedTopic === key ? 'active' : ''}`}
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
      <div className="fac-toolbar-container">
        <div className="fac-toolbar-panel">
          <div className="fac-input-group">
            <span className="fac-input-label">n =</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={MAX_VISUAL_N}
              className="fac-value-input"
              placeholder="5"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleBuildTree()
              }}
              aria-label="Value of n"
            />
          </div>

          <button className="fac-toolbar-btn fac-build-btn" onClick={handleBuildTree} title="Build the recursion chain for this n">
            <GitBranch size={15} />
            <span>Build Tree</span>
          </button>

          <div className="fac-toolbar-divider" />

          <button
            className={`fac-toolbar-btn ${isPlaying ? 'active' : ''}`}
            onClick={handlePlay}
            disabled={!hasTree || isPlaying}
            title={isPaused ? 'Resume from this step' : 'Teach the recursion one step at a time (~5s per step)'}
          >
            <Play size={15} />
            <span>Play</span>
          </button>
          <button className="fac-toolbar-btn" onClick={handlePause} disabled={!isPlaying} title="Pause the animation">
            <Pause size={15} />
            <span>Pause</span>
          </button>

          <button
            className="fac-toolbar-btn fac-ai-tutor-btn"
            onClick={handleAskAITutor}
            title="Get help from the AI Tutor on Factorial Using Recursion (DSA)"
          >
            <Sparkles size={15} />
            <span>Ask AI Tutor</span>
          </button>

          <div className="fac-toolbar-divider" />

          <button className="fac-toolbar-btn" onClick={handleReset} title="Clear the chain and reset the camera">
            <RotateCcw size={15} />
            <span>Reset</span>
          </button>

          <div className="fac-toolbar-divider" />

          <button className="fac-toolbar-btn" onClick={handleZoomIn} title="Zoom in">
            <ZoomIn size={15} />
            <span>Zoom In</span>
          </button>
          <button className="fac-toolbar-btn" onClick={handleZoomOut} title="Zoom out">
            <ZoomOut size={15} />
            <span>Zoom Out</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export default FactorialRecursionViewer

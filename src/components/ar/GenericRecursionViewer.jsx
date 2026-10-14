import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react'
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
  measureFreeRect,
  TABLET_MAX_PX,
  addMoveModeToggle,
} from '../../utils/crispText'
import {
  ArrowLeft,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Maximize2,
  Sparkles,
  Box,
  Code2,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Eraser,
  GitBranch,
} from 'lucide-react'
import { RECURSION_LANGUAGES, DEFAULT_LANGUAGE_KEY, getLanguage, buildExecutionRequest } from '../../data/genericRecursionLanguages'
import { runRecursiveProgram } from '../../data/genericRecursionInterpreter'
import {
  buildRecursionModel,
  getPlaybackView,
  stateLabel,
  argsText,
  explainNodeInView,
  PHASE_LABEL,
} from '../../data/genericRecursionModel'
import { useModuleProgress } from '../../hooks/useModuleProgress'
import './GenericRecursionViewer.css'

// ---------------------------------------------------------------------
// OPTIONAL demos behind the "Try an example" toggle. Nothing here is ever
// loaded automatically: the editor and test case start empty, and an
// example only fills them when the student explicitly clicks it. The
// visualizer itself never looks at these — it runs whatever code is in
// the editor.
// ---------------------------------------------------------------------
const RECURSION_EXAMPLES = [
  {
    key: 'factorial',
    label: 'Factorial',
    language: 'c',
    testCase: '5',
    code: `int factorial(int n) {
    if (n <= 1)
        return 1;

    return n * factorial(n - 1);
}`,
  },
  {
    key: 'fibonacci',
    label: 'Fibonacci',
    language: 'python',
    testCase: '5',
    code: `def fib(n):
    if n <= 1:
        return n
    return fib(n - 1) + fib(n - 2)`,
  },
  {
    key: 'countdown',
    label: 'Countdown',
    language: 'java',
    testCase: '4',
    code: `public class Main {
    static void countdown(int n) {
        if (n == 0) {
            System.out.println("Liftoff!");
            return;
        }
        System.out.println(n);
        countdown(n - 1);
    }
}`,
  },
  {
    key: 'sum',
    label: 'Sum of n',
    language: 'cpp',
    testCase: '6',
    code: `int sum(int n) {
    if (n == 0)
        return 0;

    return n + sum(n - 1);
}`,
  },
  {
    key: 'print-up',
    label: 'Print 1 to n',
    language: 'python',
    testCase: 'n = 4',
    code: `def print_numbers(n):
    if n == 0:
        return
    print_numbers(n - 1)
    print(n)`,
  },
  {
    key: 'print-down',
    label: 'Print n to 1',
    language: 'python',
    testCase: 'n = 4',
    code: `def print_numbers(n):
    if n == 0:
        return

    print(n)
    print_numbers(n - 1)`,
  },
  {
    key: 'gcd',
    label: 'GCD',
    language: 'c',
    testCase: '48, 18',
    code: `int gcd(int a, int b) {
    if (b == 0)
        return a;

    return gcd(b, a % b);
}`,
  },
  {
    key: 'power',
    label: 'Power',
    language: 'python',
    testCase: '2, 5',
    code: `def power(base, exp):
    if exp == 0:
        return 1
    if exp % 2 == 0:
        half = power(base, exp // 2)
        return half * half
    return base * power(base, exp - 1)`,
  },
]

// ---------------------------------------------------------------------
// Scene geometry — same card-and-connector language as the Fibonacci and
// Factorial viewers. Layout positions come from the recursion model
// (slotX / row); these numbers only turn slots into world units.
// ---------------------------------------------------------------------
const METRICS = { nodeW: 2.0, nodeH: 1.3, nodeD: 0.5, spacingX: 2.25, spacingY: 2.0 }

export const COLORS = {
  call: 0x7e22ce, // violet — an ordinary call
  base: 0xf59e0b, // marigold — base case
  active: 0xd946ef, // magenta — executing right now
  returning: 0x22c55e, // green — handing its result back
  waiting: 0x5b21b6, // deep violet — waiting on its own calls
}
const EMISSIVE = {
  WAITING: [0x2e1065, 0.25],
  ACTIVE: [0xa21caf, 1.15],
  ACTIVE_BASE: [0xb45309, 1.15],
  RETURNING: [0x15803d, 1.1],
  COMPLETED: [0x3b0764, 0.6],
  COMPLETED_BASE: [0x78350f, 0.5],
}
const SELECT_EMISSIVE = 1.55

// Teaching pacing: 5s per step by default, same as Fibonacci/Factorial.
export const SPEED_OPTIONS = [
  { label: 'Teaching (5s)', ms: 5000 },
  { label: 'Normal (2.5s)', ms: 2500 },
  { label: 'Fast (1s)', ms: 1000 },
]
const DEFAULT_SPEED_MS = 5000
const LONG_TRACE_EVENTS = 40 // longer traces default to the Normal speed
const VERY_LONG_TRACE_EVENTS = 150 // ... and the very long ones to Fast
const FOLLOW_CAMERA_NODES = 31 // bigger trees: camera follows the active call
export const CAMERA_TRANSITION_MS = 650

export const CAMERA_DIR = new THREE.Vector3(1.5, 0.55, 3.1).normalize()
const CAMERA_VERTICAL_HALF_FOV_RAD = THREE.MathUtils.degToRad(45 / 2)
const FRAMING_MARGIN = 1.08
export const PANEL_RESERVED_PX = 400 // width an open side panel covers on desktop
export const NARROW_BREAKPOINT_PX = 900 // below this the panels overlay the canvas

/** How much of the canvas the floating panels cover, in pixels per side.
 *  Above TABLET_MAX_PX (desktop) this is the original fixed reservation, so
 *  desktop framing is unchanged. At tablet/phone widths it is MEASURED from
 *  the panels' real on-screen rectangles (Explorer, explanation sheet, code
 *  panel, toolbar), so the model is centred in what is actually visible. */
export function availableInsets(container, inputOpen, sidebarOpen) {
  if (typeof window !== 'undefined' && window.innerWidth <= TABLET_MAX_PX) {
    const f = measureFreeRect(container)
    return { leftPx: f.left, rightPx: f.w - f.right, topPx: f.top, bottomPx: f.h - f.bottom }
  }
  return {
    leftPx: inputOpen ? PANEL_RESERVED_PX : 48,
    rightPx: sidebarOpen ? PANEL_RESERVED_PX : 48,
    topPx: 0,
    bottomPx: 0,
  }
}

/** Camera position + OrbitControls target fitting a bounding box inside
 *  the part of the viewport the panels leave free (horizontally and, when
 *  topPx/bottomPx are given, vertically). The orbit target is moved along the
 *  camera's own right/up axes so the content lands in the middle of the free
 *  area. With zero top/bottom insets this is the original calculation. */
export function computeFraming(
  minX,
  maxX,
  topY,
  bottomY,
  aspect,
  viewportWidthPx,
  leftPx,
  rightPx,
  topPx = 0,
  bottomPx = 0,
  viewportHeightPx = 0
) {
  const contentCenterX = (minX + maxX) / 2
  const contentWidth = Math.max(maxX - minX, 1)
  const centerY = (topY + bottomY) / 2
  const halfHeight = Math.max((topY - bottomY) / 2, 0.6)

  const leftFrac = THREE.MathUtils.clamp(leftPx / viewportWidthPx, 0, 0.45)
  const rightFrac = THREE.MathUtils.clamp(rightPx / viewportWidthPx, 0, 0.45)
  const usableFrac = Math.max(1 - leftFrac - rightFrac, 0.25)
  const usableCenterFrac = leftFrac + usableFrac / 2

  const topFrac = viewportHeightPx ? THREE.MathUtils.clamp(topPx / viewportHeightPx, 0, 0.6) : 0
  const bottomFrac = viewportHeightPx ? THREE.MathUtils.clamp(bottomPx / viewportHeightPx, 0, 0.6) : 0
  const usableFracV = Math.max(1 - topFrac - bottomFrac, 0.25)
  const usableCenterFracV = topFrac + usableFracV / 2

  const tanV = Math.tan(CAMERA_VERTICAL_HALF_FOV_RAD)
  const horizontalHalfFov = Math.atan(tanV * aspect)
  const distanceForWidth = contentWidth / (2 * usableFrac * Math.tan(horizontalHalfFov))
  const distanceForHeight = halfHeight / (tanV * usableFracV)
  const distance = THREE.MathUtils.clamp(Math.max(distanceForWidth, distanceForHeight) * FRAMING_MARGIN, 4, 170)

  const visibleHalfWidth = Math.tan(horizontalHalfFov) * distance
  const visibleHalfHeight = tanV * distance
  const shiftX = visibleHalfWidth * (1 - 2 * usableCenterFrac) // + => content sits left of the view centre
  const shiftY = visibleHalfHeight * (1 - 2 * usableCenterFracV) // + => content sits above the view centre
  let target
  if (shiftY === 0) {
    target = new THREE.Vector3(contentCenterX + shiftX, centerY, 0)
  } else {
    // Move the target along the camera's right/up axes (not world X/Y) so
    // the shift is exactly horizontal/vertical on screen.
    const forward = CAMERA_DIR.clone().negate()
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize()
    const up = new THREE.Vector3().crossVectors(right, forward).normalize()
    target = new THREE.Vector3(contentCenterX, centerY, 0).addScaledVector(right, shiftX).addScaledVector(up, -shiftY)
  }
  return { target, position: target.clone().addScaledVector(CAMERA_DIR, distance) }
}

export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3)

export function disposeObject3D(root) {
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose()
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      mats.forEach((m) => {
        if (m.map) m.map.dispose()
        m.dispose()
      })
    }
  })
}

export function createRoundedBoxGeometry(width, height, depth, radius) {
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

let arrowTexture = null
function getArrowTexture() {
  if (arrowTexture) return arrowTexture
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 64
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#f0abfc'
  ctx.beginPath()
  ctx.moveTo(32, 56) // tip points DOWN (parent -> child)
  ctx.lineTo(10, 14)
  ctx.lineTo(54, 14)
  ctx.closePath()
  ctx.fill()
  arrowTexture = new THREE.CanvasTexture(c)
  return arrowTexture
}

const ACTION_TAG = {
  'Entered the call': 'CALLED ↓',
  'Evaluating a condition': 'CHECKING CONDITION',
  'Executing a statement': 'RUNNING',
  'Calling child recursion': 'CALLING CHILD ↓',
  'Printing output': 'PRINTING',
  'Base case reached': 'BASE CASE',
}

/** What a node's card says for its state at the current playback step.
 *  Printed output and the returned value are separate lines. */
function labelSpec(node, rec) {
  const state = rec ? rec.state : 'WAITING'
  const returned = state === 'RETURNING' || state === 'COMPLETED'
  let tag
  let tagColor = '#e9d5ff'
  if (state === 'RETURNING') {
    tag = node.isBaseCase ? 'BASE · RETURNING ↑' : 'RETURNING ↑'
    tagColor = '#bbf7d0'
  } else if (state === 'COMPLETED') {
    tag = node.isBaseCase ? 'BASE CASE · RETURNED' : 'RETURNED'
    tagColor = node.isBaseCase ? '#fef3c7' : '#e9d5ff'
  } else if (state === 'ACTIVE') {
    tag = ACTION_TAG[rec.action] || 'ACTIVE'
    tagColor = '#fff7ed'
  } else {
    tag = 'WAITING…'
  }
  const lines = [
    { text: node.callText, weight: 800, start: 0.2, min: 0.1, color: '#ffffff' },
    { text: tag, weight: 700, start: 0.105, min: 0.07, color: tagColor },
  ]
  if (rec && rec.outputs.length) {
    lines.push({ text: `Output: ${rec.outputs.join(' ')}`, weight: 700, start: 0.12, min: 0.07, color: '#bae6fd' })
  }
  if (returned && node.hasValue) {
    lines.push({ text: `Return: ${node.valueText}`, weight: 800, start: 0.14, min: 0.08, color: '#fde68a' })
  }
  return { lines, key: lines.map((l) => l.text).join('\u0001') }
}

function makeLabelTexture(node, rec, metrics, texW = 768) {
  const canvasW = 512
  const canvasH = Math.round((canvasW * metrics.nodeH) / metrics.nodeW)
  // Drawing stays in the logical canvasW x canvasH space; the canvas itself
  // is texW physical pixels wide (DPR/zoom-aware, see utils/crispText.js).
  const { canvas, ctx } = createScaledCanvas(canvasW, canvasH, texW)
  ctx.clearRect(0, 0, canvasW, canvasH)

  const { lines } = labelSpec(node, rec)
  const slotsByCount = { 2: [0.3, 0.7], 3: [0.22, 0.5, 0.78], 4: [0.17, 0.39, 0.61, 0.83] }
  const slots = slotsByCount[lines.length]
  lines.forEach((ln, i) => {
    let size = Math.round(canvasH * ln.start)
    const min = Math.round(canvasH * ln.min)
    ctx.font = `${ln.weight} ${size}px Inter, system-ui, sans-serif`
    while (ctx.measureText(ln.text).width > canvasW * 0.9 && size > min) {
      size -= 2
      ctx.font = `${ln.weight} ${size}px Inter, system-ui, sans-serif`
    }
    ctx.fillStyle = ln.color
    ctx.fillText(ln.text, canvasW / 2, canvasH * slots[i])
  })

  return finishTextTexture(canvas)
}

function createNodeMesh(node, metrics, baseTexW) {
  const group = new THREE.Group()
  const material = new THREE.MeshStandardMaterial({
    color: COLORS.call,
    metalness: 0.32,
    roughness: 0.42,
    emissive: 0x3b0764,
    emissiveIntensity: 0.25,
  })
  const box = new THREE.Mesh(createRoundedBoxGeometry(metrics.nodeW, metrics.nodeH, metrics.nodeD, 0.09), material)
  group.add(box)

  const labelMat = new THREE.MeshBasicMaterial({
    map: makeLabelTexture(node, null, metrics, baseTexW),
    ...textPlaneMaterialProps(),
  })
  const label = new THREE.Mesh(new THREE.PlaneGeometry(metrics.nodeW * 0.96, metrics.nodeH * 0.96), labelMat)
  label.position.z = metrics.nodeD / 2 + LABEL_SURFACE_Z
  group.add(label)

  group.userData = { node, box, label, metrics, labelKey: labelSpec(node, null).key, rec: null, baseTexW, texW: baseTexW }
  return group
}

/** Swaps one node's label for a texture of `texW` px (zoom-based LOD). */
function rebuildNodeLabel(group, texW) {
  const label = group.userData.label
  const old = label.material.map
  label.material.map = makeLabelTexture(group.userData.node, group.userData.rec, group.userData.metrics, texW)
  if (old) old.dispose()
  group.userData.texW = texW
}

/** The single place that decides what a node LOOKS like for a given
 *  state — visuals can never drift from the recursion model. */
function applyNodeVisual(group, { revealed, rec, selected }) {
  group.visible = revealed
  if (!revealed || !rec) return
  const { node, box, label, metrics } = group.userData
  const base = node.isBaseCase
  const state = rec.state

  let color = COLORS.waiting
  let key = 'WAITING'
  if (state === 'ACTIVE') {
    color = base ? COLORS.base : COLORS.active
    key = base ? 'ACTIVE_BASE' : 'ACTIVE'
  } else if (state === 'RETURNING') {
    color = COLORS.returning
    key = 'RETURNING'
  } else if (state === 'COMPLETED') {
    color = base ? COLORS.base : COLORS.call
    key = base ? 'COMPLETED_BASE' : 'COMPLETED'
  }
  const [emissive, intensity] = EMISSIVE[key]
  box.material.color.setHex(color)
  box.material.emissive.setHex(emissive)
  box.material.emissiveIntensity = selected ? SELECT_EMISSIVE : intensity

  // The card text comes from the call's state at this step (action,
  // printed output so far, returned value) — rebuilt only when it changes.
  group.userData.rec = rec
  const spec = labelSpec(node, rec)
  if (group.userData.labelKey !== spec.key) {
    const old = label.material.map
    label.material.map = makeLabelTexture(node, rec, metrics, group.userData.texW)
    label.material.needsUpdate = true
    if (old) old.dispose()
    group.userData.labelKey = spec.key
  }
}

function createConnector(fromV, toV) {
  const group = new THREE.Group()
  const material = new THREE.LineBasicMaterial({ color: 0xf0abfc, transparent: true, opacity: 0.55 })
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([fromV, toV]), material)
  group.add(line)
  const arrow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: getArrowTexture(), transparent: true, opacity: 0.9, depthWrite: false })
  )
  arrow.scale.set(0.22, 0.22, 1)
  arrow.position.copy(fromV.clone().lerp(toV, 0.6))
  group.add(arrow)
  return { group, line }
}

/**
 * GenericRecursionViewer
 * ------------------------
 * Student pastes ANY recursive function (C, C++, Python or Java), gives a
 * test case, and the actual call/return sequence is rendered as a 3D
 * chain (one recursive call per level) or tree (several).
 *
 * Pipeline (each stage lives in its own module):
 *   input        -> this component
 *   execution    -> data/genericRecursionInterpreter.js  (safe, limited)
 *   model/layout -> data/genericRecursionModel.js
 *   rendering    -> this component (Three.js only draws the model)
 *   playback     -> getPlaybackView() in the model, driven by `step`
 */
export const GenericRecursionViewer = ({ onBack }) => {
  const navigate = useNavigate()
  const reportProgress = useModuleProgress('generic_recursion', 'dsa')

  // ----- user input ------------------------------------------------------
  const [languageKey, setLanguageKey] = useState(DEFAULT_LANGUAGE_KEY)
  const [code, setCode] = useState('')
  const [testCase, setTestCase] = useState('')
  const [activeTab, setActiveTab] = useState('code')
  const [examplesOpen, setExamplesOpen] = useState(false)
  const [error, setError] = useState(null)

  // ----- model + playback ------------------------------------------------
  const [model, setModel] = useState(null)
  const [step, setStep] = useState(0)
  const [showComplete, setShowComplete] = useState(false)
  const [selectedId, setSelectedId] = useState(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [countdown, setCountdown] = useState(null)
  const [speedMs, setSpeedMs] = useState(DEFAULT_SPEED_MS)
  const [message, setMessage] = useState(null)

  // ----- layout ----------------------------------------------------------
  const [inputOpen, setInputOpen] = useState(true)
  const [sidebarOpen, setSidebarOpen] = useState(() => (typeof window === 'undefined' ? true : window.innerWidth >= 1100))

  // ----- refs ------------------------------------------------------------
  const containerRef = useRef(null)
  const sceneRef = useRef(null)
  const cameraRef = useRef(null)
  const rendererRef = useRef(null)
  const controlsRef = useRef(null)
  const rafRef = useRef(null)
  const graphRef = useRef(null)
  const nodeMeshesRef = useRef(new Map())
  const labelBaseTexWRef = useRef(768)
  const connectorsRef = useRef(new Map())
  const boundsRef = useRef(null)
  const cameraTransitionRef = useRef(null)
  const raycasterRef = useRef(new THREE.Raycaster())
  const pointerRef = useRef(new THREE.Vector2())

  const modelRef = useRef(null)
  const viewRef = useRef(null)
  const stepRef = useRef(0)
  const completeRef = useRef(false)
  const selectedIdRef = useRef(null)
  const playingRef = useRef(false)
  const speedRef = useRef(DEFAULT_SPEED_MS)
  const stepTimerRef = useRef(null)
  const countdownTimerRef = useRef(null)
  const nextAtRef = useRef(0)
  const messageTimerRef = useRef(null)
  const inputOpenRef = useRef(true)
  const sidebarOpenRef = useRef(sidebarOpen)
  const reportedRef = useRef({ code: false, test: false })
  const advanceRef = useRef(null)

  inputOpenRef.current = inputOpen
  sidebarOpenRef.current = sidebarOpen
  speedRef.current = speedMs

  const showMessage = useCallback((text) => {
    setMessage(text)
    clearTimeout(messageTimerRef.current)
    messageTimerRef.current = setTimeout(() => setMessage(null), 3200)
  }, [])

  // On narrow screens both panels are full-width sheets, so opening one folds
  // the other down to its header (it is never hidden, just collapsed) - the
  // headers stay reachable and nothing is destroyed.
  const isNarrowLayout = () => typeof window !== 'undefined' && window.innerWidth <= NARROW_BREAKPOINT_PX
  const toggleInput = () => {
    const next = !inputOpen
    setInputOpen(next)
    if (next && isNarrowLayout()) setSidebarOpen(false)
  }
  const toggleSidebar = () => {
    const next = !sidebarOpen
    setSidebarOpen(next)
    if (next && isNarrowLayout()) setInputOpen(false)
  }

  // ===================================================================
  // Three.js scene (created once)
  // ===================================================================
  const flyCamera = useCallback((position, target) => {
    const camera = cameraRef.current
    const controls = controlsRef.current
    if (!camera || !controls) return
    cameraTransitionRef.current = {
      startedAt: performance.now(),
      fromPos: camera.position.clone(),
      toPos: position,
      fromTarget: controls.target.clone(),
      toTarget: target,
    }
  }, [])

  const frameModel = useCallback(() => {
    const container = containerRef.current
    const b = boundsRef.current
    if (!container || !b) return
    const width = container.clientWidth || 1
    const height = container.clientHeight || 1
    const { leftPx, rightPx, topPx, bottomPx } = availableInsets(container, inputOpenRef.current, sidebarOpenRef.current)
    const { position, target } = computeFraming(
      b.minX, b.maxX, b.topY, b.bottomY, width / height, width, leftPx, rightPx, topPx, bottomPx, height
    )
    flyCamera(position, target)
  }, [flyCamera])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return undefined
    const width = container.clientWidth || 800
    const height = container.clientHeight || 600

    const scene = new THREE.Scene()
    sceneRef.current = scene
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.3, 600)
    const idleIn = availableInsets(container, false, false)
    const idle = computeFraming(-1.4, 1.4, 1.1, -1.4, width / height, width, idleIn.leftPx, idleIn.rightPx, idleIn.topPx, idleIn.bottomPx, height)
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
    controls.minDistance = 3
    controls.maxDistance = 220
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
    const magenta = new THREE.DirectionalLight(0xd946ef, 1.6)
    magenta.position.set(6, 6, 4)
    scene.add(magenta)
    const marigold = new THREE.DirectionalLight(0xf59e0b, 1.1)
    marigold.position.set(-5, -3, -4)
    scene.add(marigold)

    let lastLabelLodAt = 0
    // Re-fit when the free canvas area changes: window resize / Snap, the
    // code panel or explanation sheet opening/closing, the toolbar wrapping.
    let lastFitCheckAt = 0
    let lastFitKey = null
    const animate = () => {
      rafRef.current = requestAnimationFrame(animate)
      const fitNow = performance.now()
      if (fitNow - lastFitCheckAt > 250) {
        lastFitCheckAt = fitNow
        const ins = availableInsets(container, inputOpenRef.current, sidebarOpenRef.current)
        const fitKey = [container.clientWidth, container.clientHeight, ins.leftPx, ins.rightPx, ins.topPx, ins.bottomPx]
          .map((n) => Math.round(n))
          .join('x')
        if (fitKey !== lastFitKey) {
          lastFitKey = fitKey
          if (boundsRef.current) frameModel()
          else {
            const w0 = container.clientWidth || 1
            const h0 = container.clientHeight || 1
            const idleIn = availableInsets(container, false, false)
            const idleFit = computeFraming(-1.4, 1.4, 1.1, -1.4, w0 / h0, w0, idleIn.leftPx, idleIn.rightPx, idleIn.topPx, idleIn.bottomPx, h0)
            flyCamera(idleFit.position, idleFit.target)
          }
        }
      }
      const tr = cameraTransitionRef.current
      if (tr) {
        const t = Math.min(1, (performance.now() - tr.startedAt) / CAMERA_TRANSITION_MS)
        const e = easeOutCubic(t)
        camera.position.lerpVectors(tr.fromPos, tr.toPos, e)
        controls.target.lerpVectors(tr.fromTarget, tr.toTarget, e)
        if (t >= 1) cameraTransitionRef.current = null
      }
      controls.update()

      // Re-render only the labels that are large on screen at a higher
      // resolution (and drop them back when the camera moves away).
      if (performance.now() - lastLabelLodAt > 160) {
        lastLabelLodAt = performance.now()
        updateLabelResolution({
          camera,
          renderer,
          items: nodeMeshesRef.current.values(),
          fovDeg: 45,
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

    const selectAt = (event) => {
      if (!modelRef.current || !viewRef.current) return
      const rect = renderer.domElement.getBoundingClientRect()
      pointerRef.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      pointerRef.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
      raycasterRef.current.setFromCamera(pointerRef.current, camera)
      const visible = Array.from(nodeMeshesRef.current.values()).filter((g) => g.visible)
      const hits = raycasterRef.current.intersectObjects(visible, true)
      if (hits.length === 0) return
      let obj = hits[0].object
      while (obj && !obj.userData?.node && obj.parent) obj = obj.parent
      if (obj?.userData?.node) {
        selectedIdRef.current = obj.userData.node.id
        setSelectedId(obj.userData.node.id)
        refreshVisuals()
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
      if (graphRef.current) disposeObject3D(graphRef.current)
      renderer.dispose()
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement)
      clearTimeout(stepTimerRef.current)
      clearInterval(countdownTimerRef.current)
      clearTimeout(messageTimerRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ===================================================================
  // Rendering the model
  // ===================================================================
  const refreshVisuals = useCallback(() => {
    const view = viewRef.current
    if (!view) return
    nodeMeshesRef.current.forEach((group, id) => {
      applyNodeVisual(group, {
        revealed: view.revealed.has(id),
        rec: view.info[id],
        selected: id === selectedIdRef.current,
      })
    })
    connectorsRef.current.forEach((c, childId) => {
      c.group.visible = view.revealed.has(childId)
      const returning = view.states[childId] === 'RETURNING'
      c.line.material.color.setHex(returning ? 0x4ade80 : 0xf0abfc)
      c.line.material.opacity = returning ? 0.95 : 0.55
    })
  }, [])

  const clearScene = useCallback(() => {
    const scene = sceneRef.current
    if (graphRef.current && scene) {
      scene.remove(graphRef.current)
      disposeObject3D(graphRef.current)
    }
    graphRef.current = null
    nodeMeshesRef.current = new Map()
    connectorsRef.current = new Map()
    boundsRef.current = null
  }, [])

  const buildScene = useCallback(
    (m) => {
      clearScene()
      const scene = sceneRef.current
      if (!scene) return
      const graph = new THREE.Group()
      const baseTexW = baseTextureWidth(m.order.length, METRICS.nodeW / METRICS.nodeH)
      labelBaseTexWRef.current = baseTexW
      const pos = {}
      let minX = Infinity
      let maxX = -Infinity
      let topY = -Infinity
      let bottomY = Infinity

      m.order.forEach((id) => {
        const n = m.nodes[id]
        const x = n.slotX * METRICS.spacingX
        const y = -n.row * METRICS.spacingY
        pos[id] = new THREE.Vector3(x, y, 0)
        const group = createNodeMesh(n, METRICS, baseTexW)
        group.position.copy(pos[id])
        group.visible = false
        graph.add(group)
        nodeMeshesRef.current.set(id, group)
        minX = Math.min(minX, x - METRICS.nodeW / 2)
        maxX = Math.max(maxX, x + METRICS.nodeW / 2)
        topY = Math.max(topY, y + METRICS.nodeH / 2)
        bottomY = Math.min(bottomY, y - METRICS.nodeH / 2)
      })

      m.order.forEach((id) => {
        const n = m.nodes[id]
        if (!n.parentId) return
        const from = pos[n.parentId].clone()
        from.y -= METRICS.nodeH / 2
        const to = pos[id].clone()
        to.y += METRICS.nodeH / 2
        const c = createConnector(from, to)
        c.group.visible = false
        graph.add(c.group)
        connectorsRef.current.set(id, c)
      })

      scene.add(graph)
      graphRef.current = graph
      boundsRef.current = { minX, maxX, topY, bottomY, pos }
    },
    [clearScene]
  )

  // ===================================================================
  // Playback
  // ===================================================================
  const stopTimers = useCallback(() => {
    clearTimeout(stepTimerRef.current)
    clearInterval(countdownTimerRef.current)
    setCountdown(null)
  }, [])

  const goToStep = useCallback(
    (s, { complete = false, follow = false } = {}) => {
      const m = modelRef.current
      if (!m) return
      const clamped = Math.max(0, Math.min(s, m.events.length))
      stepRef.current = clamped
      completeRef.current = complete
      const view = getPlaybackView(m, clamped, complete)
      viewRef.current = view
      selectedIdRef.current = view.focusId
      setStep(clamped)
      setShowComplete(complete)
      setSelectedId(view.focusId)
      refreshVisuals()

      if (follow && view.focusId && m.order.length > FOLLOW_CAMERA_NODES && boundsRef.current) {
        const p = boundsRef.current.pos[view.focusId]
        const target = new THREE.Vector3(p.x, p.y, 0)
        flyCamera(target.clone().addScaledVector(CAMERA_DIR, 11), target)
      }
    },
    [refreshVisuals, flyCamera]
  )

  const pausePlayback = useCallback(() => {
    playingRef.current = false
    setIsPlaying(false)
    stopTimers()
  }, [stopTimers])

  const finishPlayback = useCallback(() => {
    playingRef.current = false
    setIsPlaying(false)
    stopTimers()
    reportProgress('played_animation')
    showMessage('Recursion complete — every call has returned.')
  }, [stopTimers, reportProgress, showMessage])

  const scheduleNext = useCallback(() => {
    stopTimers()
    const delay = speedRef.current
    nextAtRef.current = performance.now() + delay
    setCountdown(Math.ceil(delay / 1000))
    countdownTimerRef.current = setInterval(() => {
      setCountdown(Math.max(0, Math.ceil((nextAtRef.current - performance.now()) / 1000)))
    }, 250)
    stepTimerRef.current = setTimeout(() => advanceRef.current && advanceRef.current(), delay)
  }, [stopTimers])

  advanceRef.current = () => {
    const m = modelRef.current
    if (!m || !playingRef.current) return
    const next = stepRef.current + 1
    goToStep(next, { follow: true })
    if (next >= m.events.length) finishPlayback()
    else scheduleNext()
  }

  const handlePlay = () => {
    const m = modelRef.current
    if (!m) {
      showMessage('Generate a 3D view first.')
      return
    }
    if (playingRef.current) return
    let s = stepRef.current
    if (completeRef.current || s >= m.events.length) s = 0
    playingRef.current = true
    setIsPlaying(true)
    goToStep(s + 1, { follow: true })
    if (s + 1 >= m.events.length) finishPlayback()
    else scheduleNext()
  }

  const handleStepForward = () => {
    const m = modelRef.current
    if (!m) return
    pausePlayback()
    const s = completeRef.current ? 0 : stepRef.current
    goToStep(s + 1, { follow: true })
    if (s + 1 >= m.events.length) reportProgress('played_animation')
  }

  const handleStepBack = () => {
    const m = modelRef.current
    if (!m) return
    pausePlayback()
    const s = completeRef.current ? m.events.length : stepRef.current
    goToStep(s - 1, { follow: true })
  }

  // Reset = rewind the visualization/playback only. The selected language,
  // the student's code and the test case are never touched.
  const handleResetPlayback = () => {
    pausePlayback()
    const m = modelRef.current
    if (!m) {
      showMessage('Generate a 3D view first, then Reset returns it to the start.')
      return
    }
    goToStep(m.events.length, { complete: true })
    frameModel()
    showMessage('Playback reset. Your language, code and test case are unchanged.')
  }

  // Clear = empty the inputs and the 3D view (back to the blank start state).
  const handleClear = () => {
    pausePlayback()
    clearScene()
    modelRef.current = null
    viewRef.current = null
    stepRef.current = 0
    completeRef.current = false
    selectedIdRef.current = null
    setModel(null)
    setStep(0)
    setShowComplete(false)
    setSelectedId(null)
    setCode('')
    setTestCase('')
    setError(null)
    setActiveTab('code')
    const container = containerRef.current
    if (container && cameraRef.current) {
      const idleIn = availableInsets(container, false, false)
      const idle = computeFraming(-1.4, 1.4, 1.1, -1.4, container.clientWidth / container.clientHeight, container.clientWidth, idleIn.leftPx, idleIn.rightPx, idleIn.topPx, idleIn.bottomPx, container.clientHeight)
      flyCamera(idle.position, idle.target)
    }
  }

  // ===================================================================
  // Generate 3D view
  // ===================================================================
  const handleGenerate = () => {
    pausePlayback()
    setError(null)
    const lang = getLanguage(languageKey)
    const request = buildExecutionRequest({ code, languageKey, testCase })
    const result = runRecursiveProgram({
      code: request.code,
      languageKey: request.language,
      languageFamily: lang.family,
      testCase: request.testCase,
    })

    if (!result.ok) {
      setError(result.error)
      if (result.code === 'EMPTY_CODE') setActiveTab('code')
      if (result.code === 'EMPTY_TEST') setActiveTab('test')
      return
    }

    const m = buildRecursionModel(result.trace)
    modelRef.current = m
    setModel(m)
    buildScene(m)

    const defaultSpeed =
      m.events.length > VERY_LONG_TRACE_EVENTS ? 1000 : m.events.length > LONG_TRACE_EVENTS ? 2500 : DEFAULT_SPEED_MS
    setSpeedMs(defaultSpeed)
    speedRef.current = defaultSpeed

    goToStep(m.events.length, { complete: true })
    setSidebarOpen(true)
    sidebarOpenRef.current = true
    if (typeof window !== 'undefined' && window.innerWidth <= NARROW_BREAKPOINT_PX) {
      // Sheets share the narrow screen: fold the CODE panel away, but keep the
      // explanation panel OPEN so the educational content stays visible.
      setInputOpen(false)
      inputOpenRef.current = false
    }
    frameModel()
    reportProgress('generated_view')
    showMessage(
      m.isBranching
        ? `Built a recursion tree with ${m.stats.totalCalls} calls.`
        : `Built a recursion chain with ${m.stats.totalCalls} calls.`
    )
  }

  // ===================================================================
  // Input handlers
  // ===================================================================
  const handleCodeChange = (value) => {
    setCode(value)
    setError(null)
    if (value.trim() && !reportedRef.current.code) {
      reportedRef.current.code = true
      reportProgress('entered_code')
    }
  }

  const handleTestCaseChange = (value) => {
    setTestCase(value)
    setError(null)
    if (value.trim() && !reportedRef.current.test) {
      reportedRef.current.test = true
      reportProgress('entered_test_case')
    }
  }

  const handleExample = (key) => {
    const ex = RECURSION_EXAMPLES.find((e) => e.key === key)
    if (!ex) return
    setLanguageKey(ex.language)
    setError(null)
    handleCodeChange(ex.code)
    handleTestCaseChange(ex.testCase)
    setActiveTab('code')
  }

  const handleEditorKeyDown = (e) => {
    if (e.key !== 'Tab') return
    e.preventDefault()
    const el = e.target
    const { selectionStart: s, selectionEnd: en } = el
    const next = `${code.slice(0, s)}    ${code.slice(en)}`
    handleCodeChange(next)
    requestAnimationFrame(() => {
      el.selectionStart = s + 4
      el.selectionEnd = s + 4
    })
  }

  // ===================================================================
  // Camera controls + AI Tutor
  // ===================================================================
  const zoomBy = (factor) => {
    const camera = cameraRef.current
    const controls = controlsRef.current
    if (!camera || !controls) return
    const offset = new THREE.Vector3().subVectors(camera.position, controls.target)
    offset.setLength(THREE.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance))
    camera.position.copy(controls.target).add(offset)
    controls.update()
  }

  const handleResetCamera = () => {
    if (boundsRef.current) frameModel()
    else {
      const container = containerRef.current
      const idleIn = availableInsets(container, false, false)
      const idle = computeFraming(-1.4, 1.4, 1.1, -1.4, container.clientWidth / container.clientHeight, container.clientWidth, idleIn.leftPx, idleIn.rightPx, idleIn.topPx, idleIn.bottomPx, container.clientHeight)
      flyCamera(idle.position, idle.target)
    }
  }

  const handleAskTutor = () => {
    navigate('/ai-tutor', {
      state: { context: { subject: 'DSA', topic: 'Generic Recursion Visualizer' } },
    })
  }

  // ===================================================================
  // Derived panel data
  // ===================================================================
  const view = useMemo(() => (model ? getPlaybackView(model, step, showComplete) : null), [model, step, showComplete])
  const selNode = model && selectedId ? model.nodes[selectedId] : null
  const selRec = selNode && view ? view.info[selectedId] : null
  const selState = selRec ? selRec.state : null
  const returnedNow = selState === 'RETURNING' || selState === 'COMPLETED'
  const totalSteps = model ? model.events.length : 0

  return (
    <div className="grv-wrapper">
      {onBack && (
        <button onClick={onBack} className="grv-back-btn" title="Return to DSA">
          <ArrowLeft size={16} /> Back
        </button>
      )}

      {message && <div className="grv-message-banner">{message}</div>}

      <div ref={containerRef} className="grv-canvas" />

      {!model && (
        <div className="grv-empty-state">
          <div className="grv-empty-icon">
            <GitBranch size={26} />
          </div>
          <h3>Your recursion visualization will appear here.</h3>
          <p>Paste your recursive code and enter a test case to begin.</p>
        </div>
      )}

      {/* ---------------- Input panel (left) ---------------- */}
      <aside className={`grv-input-panel ${inputOpen ? 'open' : 'collapsed'}`}>
        <div className="grv-panel-header">
          <button className="grv-panel-toggle" onClick={toggleInput} aria-expanded={inputOpen}>
            <Code2 size={16} /> Code &amp; Test Case
            {inputOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
        </div>

        {inputOpen && (
          <div className="grv-panel-content">
            <div className="grv-row">
              <label className="grv-field-label" htmlFor="grv-language">
                Language
              </label>
              <select
                id="grv-language"
                className="grv-select"
                value={languageKey}
                onChange={(e) => setLanguageKey(e.target.value)}
              >
                {RECURSION_LANGUAGES.map((l) => (
                  <option key={l.key} value={l.key}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grv-tabs" role="tablist">
              <button
                role="tab"
                aria-selected={activeTab === 'code'}
                className={`grv-tab ${activeTab === 'code' ? 'active' : ''}`}
                onClick={() => setActiveTab('code')}
              >
                Code
              </button>
              <button
                role="tab"
                aria-selected={activeTab === 'test'}
                className={`grv-tab ${activeTab === 'test' ? 'active' : ''}`}
                onClick={() => setActiveTab('test')}
              >
                Test Case
              </button>
            </div>

            {activeTab === 'code' ? (
              <div className="grv-tab-body">
                <textarea
                  className="grv-editor"
                  value={code}
                  onChange={(e) => handleCodeChange(e.target.value)}
                  onKeyDown={handleEditorKeyDown}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  placeholder="Paste your recursive code here..."
                  aria-label="Recursive code"
                />
                <p className="grv-hint">
                  Paste your own recursive solution — any function name works. The visualization is built from exactly
                  this code.
                </p>
              </div>
            ) : (
              <div className="grv-tab-body">
                <label className="grv-field-label" htmlFor="grv-testcase">
                  Test case (the input to run)
                </label>
                <input
                  id="grv-testcase"
                  className="grv-input"
                  value={testCase}
                  onChange={(e) => handleTestCaseChange(e.target.value)}
                  placeholder="Enter test case..."
                  spellCheck={false}
                  autoComplete="off"
                />
                <p className="grv-hint">
                  This is the value your function is called with to build the visualization — <code>5</code> means{' '}
                  <code>f(5)</code>. For several parameters separate them with commas (<code>48, 18</code>), and pass a list like{' '}
                  <code>[2, 7, 1]</code>. A call such as <code>fib(6)</code> works too. Keep it small; big inputs make huge trees.
                </p>
              </div>
            )}

            {error && (
              <div className="grv-error" role="alert">
                <AlertTriangle size={15} />
                <span>{error}</span>
              </div>
            )}

            <div className="grv-action-row">
              <button className="grv-generate-btn" onClick={handleGenerate}>
                <Box size={16} /> Generate 3D View
              </button>
              <button className="grv-clear-btn" onClick={handleClear} title="Clear code, test case and the 3D view">
                <Eraser size={15} /> Clear
              </button>
            </div>

            <div className="grv-examples">
              <button
                className="grv-examples-toggle"
                onClick={() => setExamplesOpen((o) => !o)}
                aria-expanded={examplesOpen}
              >
                Try an example (optional)
                {examplesOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              {examplesOpen && (
                <div className="grv-example-chips">
                  {RECURSION_EXAMPLES.map((ex) => (
                    <button key={ex.key} className="grv-example-chip" onClick={() => handleExample(ex.key)}>
                      {ex.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </aside>

      {/* ---------------- Explorer panel (right) ---------------- */}
      <aside className={`grv-sidebar ${sidebarOpen ? 'open' : 'collapsed'}`}>
        <div className="grv-panel-header">
          <button className="grv-panel-toggle" onClick={toggleSidebar} aria-expanded={sidebarOpen}>
            <GitBranch size={16} /> Recursion Explorer
            {sidebarOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          {model && <span className="grv-count-badge">{model.stats.totalCalls} calls</span>}
        </div>

        {sidebarOpen && (
          <div className="grv-panel-content">
            {!model ? (
              <p className="grv-summary">
                Once you generate a view, the exact calls your code makes appear here: which call is running, what it is
                waiting for, and what it returns as the recursion unwinds.
              </p>
            ) : (
              <>
                {!showComplete && (
                  <div className="grv-step-indicator">
                    <span>
                      STEP {step} OF {totalSteps}
                    </span>
                    {isPlaying && countdown !== null && <span>Next in {countdown}s</span>}
                  </div>
                )}

                <div className={`grv-current-card ${selNode ? 'active' : ''}`}>
                  <div className="grv-eyebrow">Current Call</div>
                  {selNode && selRec ? (
                    <>
                      <div className="grv-heading-row">
                        <h4 className="grv-heading">{selNode.callText}</h4>
                        <span className={`grv-badge ${selState === 'RETURNING' ? 'ret' : stateLabel(selNode, selState, selRec) === 'BASE CASE' ? 'base' : ''}`}>
                          {stateLabel(selNode, selState, selRec)}
                        </span>
                      </div>
                      <div className={`grv-phase grv-phase-${selRec.phase === 'UNWINDING' ? 'up' : selRec.phase === 'BASE CASE' ? 'base' : 'down'}`}>
                        {PHASE_LABEL[selRec.phase]}
                      </div>
                      <dl className="grv-kv">
                        <dt>Arguments</dt>
                        <dd>{argsText(selNode) || '—'}</dd>
                        <dt>Depth</dt>
                        <dd>{selNode.depth}</dd>
                        {selRec.action && !returnedNow && (
                          <>
                            <dt>Doing</dt>
                            <dd>{selRec.action}</dd>
                          </>
                        )}
                        {selRec.statement && (
                          <>
                            <dt>Current statement</dt>
                            <dd className="grv-code">{selRec.statement}</dd>
                          </>
                        )}
                        {selRec.locals && (
                          <>
                            <dt>Local variables</dt>
                            <dd className="grv-code">
                              {Object.keys(selRec.locals)
                                .map((k) => `${k} = ${selRec.locals[k]}`)
                                .join(', ')}
                            </dd>
                          </>
                        )}
                        <dt>Output</dt>
                        <dd className="grv-code">{selRec.outputs.length ? selRec.outputs.join(' ') : 'nothing printed (yet)'}</dd>
                        <dt>Return value</dt>
                        <dd className="grv-code">
                          {returnedNow ? (selNode.hasValue ? selNode.valueText : 'none (returns no value)') : 'not returned yet'}
                        </dd>
                      </dl>
                      <div className="grv-eyebrow grv-eyebrow-gap">What is happening?</div>
                      <p className="grv-explain">{explainNodeInView(model, view, selectedId)}</p>
                    </>
                  ) : (
                    <p className="grv-empty-note">
                      {showComplete
                        ? 'The full execution is shown. Click any call to inspect it, or press Play to watch it run step by step.'
                        : 'Press Play or Next Step to begin.'}
                    </p>
                  )}
                </div>

                {model.stats.output !== null || view.consoleText ? (
                  <div className="grv-console">
                    <div className="grv-eyebrow">Printed output{showComplete ? '' : ' so far'}</div>
                    <pre>{view.consoleText || '(nothing printed yet)'}</pre>
                  </div>
                ) : null}

                <div className="grv-stats-grid">
                  <Stat label="Input" value={model.stats.input} />
                  <Stat label="Function" value={model.stats.functionName} />
                  <Stat label="Total Calls" value={model.stats.totalCalls} />
                  <Stat label="Max Depth" value={model.stats.maxDepth} />
                  <Stat label="Base Cases" value={model.stats.baseCases} />
                  {model.stats.result !== null && <Stat label="Final Result" value={model.stats.result} />}
                  {model.stats.output !== null && <Stat label="Final Output" value={model.stats.output} wide />}
                  {model.stats.result === null && model.stats.output === null && (
                    <Stat label="Final Result" value="none (void)" />
                  )}
                </div>
              </>
            )}

            <div className="grv-legend">
              <div className="grv-eyebrow">Colour guide</div>
              <div className="grv-legend-row">
                <Chip color="#d946ef" text="Active" />
                <Chip color="#5b21b6" text="Waiting" />
                <Chip color="#f59e0b" text="Base case" />
                <Chip color="#22c55e" text="Returning" />
                <Chip color="#7e22ce" text="Completed" />
              </div>
            </div>
          </div>
        )}
      </aside>

      {/* ---------------- Bottom toolbar ---------------- */}
      <div className="grv-toolbar">
        <button className="grv-toolbar-btn" onClick={handlePlay} disabled={!model || isPlaying} title="Play">
          <Play size={15} /> Play
        </button>
        <button className="grv-toolbar-btn" onClick={pausePlayback} disabled={!isPlaying} title="Pause">
          <Pause size={15} /> Pause
        </button>
        <button className="grv-toolbar-btn" onClick={handleStepBack} disabled={!model} title="Previous step">
          <SkipBack size={15} />
        </button>
        <button className="grv-toolbar-btn" onClick={handleStepForward} disabled={!model} title="Next step">
          <SkipForward size={15} />
        </button>
        <button className="grv-toolbar-btn" onClick={handleResetPlayback} title="Reset playback (keeps your code and test case)">
          <RotateCcw size={15} /> Reset
        </button>
        <span className="grv-toolbar-divider" />
        <button className="grv-toolbar-btn" onClick={() => zoomBy(0.8)} title="Zoom in">
          <ZoomIn size={15} />
        </button>
        <button className="grv-toolbar-btn" onClick={() => zoomBy(1.25)} title="Zoom out">
          <ZoomOut size={15} />
        </button>
        <button className="grv-toolbar-btn" onClick={handleResetCamera} title="Reset camera">
          <Maximize2 size={15} />
        </button>
        <span className="grv-toolbar-divider" />
        <select
          className="grv-speed-select"
          value={speedMs}
          onChange={(e) => setSpeedMs(Number(e.target.value))}
          aria-label="Playback speed"
          title="Playback speed"
        >
          {SPEED_OPTIONS.map((o) => (
            <option key={o.ms} value={o.ms}>
              {o.label}
            </option>
          ))}
        </select>
        <button className="grv-toolbar-btn grv-ai-btn" onClick={handleAskTutor} title="Ask AI Tutor">
          <Sparkles size={15} /> Ask AI Tutor
        </button>
      </div>
    </div>
  )
}

const Stat = ({ label, value, wide }) => (
  <div className={`grv-stat ${wide ? 'wide' : ''}`}>
    <span className="grv-stat-label">{label}</span>
    <span className="grv-stat-value" title={String(value)}>
      {value}
    </span>
  </div>
)

const Chip = ({ color, text }) => (
  <span className="grv-chip">
    <i style={{ background: color }} />
    {text}
  </span>
)

export default GenericRecursionViewer

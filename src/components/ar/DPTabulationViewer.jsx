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
  Table2,
} from 'lucide-react'
import {
  computeFraming,
  availableInsets,
  disposeObject3D,
  createRoundedBoxGeometry,
  easeOutCubic,
  CAMERA_DIR,
  PANEL_RESERVED_PX,
  NARROW_BREAKPOINT_PX,
  CAMERA_TRANSITION_MS,
  SPEED_OPTIONS,
} from './GenericRecursionViewer'
import { RECURSION_LANGUAGES, DEFAULT_LANGUAGE_KEY, getLanguage, buildExecutionRequest } from '../../data/genericRecursionLanguages'
import { runDpProgram, tileText } from '../../data/genericRecursionInterpreter'
import { buildDpModel, getDpView, explainStep, explainWrite, chainText, STEP_LABEL } from '../../data/dpTabulationModel'
import { useModuleProgress } from '../../hooks/useModuleProgress'
import './DPTabulationViewer.css'

// ---------------------------------------------------------------------
// OPTIONAL demos behind "Try an Example". Nothing is loaded
// automatically — the editor and test case start empty, and an example
// only fills them when the student clicks it. The visualizer never looks
// at these: it runs whatever code is in the editor.
// ---------------------------------------------------------------------
const DP_EXAMPLES = [
  {
    key: 'fib',
    label: 'Fibonacci',
    language: 'python',
    testCase: 'n = 6',
    code: `def fib(n):
    dp = [0] * (n + 1)

    dp[0] = 0
    dp[1] = 1

    for i in range(2, n + 1):
        dp[i] = dp[i - 1] + dp[i - 2]

    return dp[n]`,
  },
  {
    key: 'stairs',
    label: 'Climbing Stairs',
    language: 'java',
    testCase: '6',
    code: `public class Main {
    static int climbStairs(int n) {
        int[] dp = new int[n + 1];
        dp[0] = 1;
        dp[1] = 1;
        for (int i = 2; i <= n; i++) {
            dp[i] = dp[i - 1] + dp[i - 2];
        }
        return dp[n];
    }
}`,
  },
  {
    key: 'coin',
    label: 'Coin Change (ways)',
    language: 'cpp',
    testCase: '[1, 2, 5], 6',
    code: `int ways(vector<int>& coins, int amount) {
    vector<int> dp(amount + 1, 0);
    dp[0] = 1;
    for (int c : coins) {
        for (int a = c; a <= amount; a++) {
            dp[a] += dp[a - c];
        }
    }
    return dp[amount];
}`,
  },
  {
    key: 'knapsack',
    label: '0/1 Knapsack',
    language: 'python',
    testCase: 'wt = [1, 3, 4], val = [15, 20, 30], W = 4',
    code: `def knapsack(wt, val, W):
    n = len(wt)
    dp = [[0] * (W + 1) for _ in range(n + 1)]

    for i in range(1, n + 1):
        for w in range(1, W + 1):
            if wt[i - 1] <= w:
                dp[i][w] = max(val[i - 1] + dp[i - 1][w - wt[i - 1]], dp[i - 1][w])
            else:
                dp[i][w] = dp[i - 1][w]

    return dp[n][W]`,
  },
  {
    key: 'grid',
    label: 'Grid Paths',
    language: 'c',
    testCase: '3, 4',
    code: `int paths(int m, int n) {
    int dp[m][n];

    for (int i = 0; i < m; i++)
        dp[i][0] = 1;
    for (int j = 0; j < n; j++)
        dp[0][j] = 1;

    for (int i = 1; i < m; i++) {
        for (int j = 1; j < n; j++) {
            dp[i][j] = dp[i - 1][j] + dp[i][j - 1];
        }
    }
    return dp[m - 1][n - 1];
}`,
  },
  {
    key: 'lis',
    label: 'Longest Increasing Subsequence',
    language: 'python',
    testCase: '[3, 1, 4, 2, 5]',
    code: `def lis(arr):
    n = len(arr)
    dp = [1] * n

    for i in range(1, n):
        for j in range(0, i):
            if arr[j] < arr[i]:
                dp[i] = max(dp[i], dp[j] + 1)

    return max(dp)`,
  },
]

// ---------------------------------------------------------------------
// Scene geometry. Every position comes from the table's own shape.
// ---------------------------------------------------------------------
const CELL = { w: 1.5, h: 1.5, d: 0.42 }
const PITCH = 1.78
const WRAP_1D = 12 // a long 1D table wraps after this many cells (each tile keeps its own index)

const CELL_STYLE = {
  EMPTY: { color: 0x2a1f45, emissive: 0x120a24, intensity: 0.2, lift: 0 },
  FILLED: { color: 0x7e22ce, emissive: 0x3b0764, intensity: 0.6, lift: 0 },
  CALC: { color: 0xd946ef, emissive: 0xa21caf, intensity: 1.2, lift: 0.28 },
  STORED: { color: 0x22c55e, emissive: 0x15803d, intensity: 1.1, lift: 0.2 },
  DEP: { color: 0xf59e0b, emissive: 0xb45309, intensity: 0.9, lift: 0.14 },
  ANSWER: { color: 0xfacc15, emissive: 0xa16207, intensity: 1.0, lift: 0.18 },
}
const SELECT_INTENSITY = 1.6

const FOLLOW_CAMERA_CELLS = 60 // bigger tables: camera follows the current cell
const LONG_STEPS = 24
const VERY_LONG_STEPS = 80
const DEFAULT_SPEED_MS = 5000

const cellKey = (cell) => cell.join(',')

function cellPosition(model, cell) {
  if (model.is2D) return new THREE.Vector3(cell[1] * PITCH, -cell[0] * PITCH, 0)
  const k = cell[0]
  return new THREE.Vector3((k % WRAP_1D) * PITCH, -Math.floor(k / WRAP_1D) * PITCH, 0)
}

function makeTextTexture(text, { size = 64, color = '#e9d5ff', weight = 700, w = 128, h = 128 } = {}) {
  // Few of these exist (row/column numbers + 2 captions), so a fixed 4x
  // supersampled canvas is cheap; drawing stays in the logical w x h space.
  const { canvas, ctx } = createScaledCanvas(w, h, w * 4)
  let px = size
  ctx.font = `${weight} ${px}px Inter, system-ui, sans-serif`
  while (ctx.measureText(text).width > w * 0.9 && px > 10) {
    px -= 2
    ctx.font = `${weight} ${px}px Inter, system-ui, sans-serif`
  }
  ctx.fillStyle = color
  ctx.fillText(text, w / 2, h / 2)
  return finishTextTexture(canvas)
}

function makeTextPlane(text, width, opts) {
  const mat = new THREE.MeshBasicMaterial({ map: makeTextTexture(text, opts), ...textPlaneMaterialProps() })
  return new THREE.Mesh(new THREE.PlaneGeometry(width, width * ((opts && opts.h ? opts.h : 128) / (opts && opts.w ? opts.w : 128))), mat)
}

/** One tile's face: small index label on top, the value in the middle. */
function makeCellTexture(label, valueText, dim, texW = 384) {
  const S = 256 // logical drawing space; texW is the physical canvas width (DPR/zoom-aware)
  const { canvas, ctx } = createScaledCanvas(S, S, texW)

  let lp = 40
  ctx.font = `700 ${lp}px Inter, system-ui, sans-serif`
  while (ctx.measureText(label).width > S * 0.9 && lp > 18) {
    lp -= 2
    ctx.font = `700 ${lp}px Inter, system-ui, sans-serif`
  }
  ctx.fillStyle = 'rgba(243, 232, 255, 0.78)'
  ctx.fillText(label, S / 2, S * 0.17)

  if (valueText !== '') {
    let vp = 110
    ctx.font = `800 ${vp}px Inter, system-ui, sans-serif`
    while (ctx.measureText(valueText).width > S * 0.86 && vp > 28) {
      vp -= 4
      ctx.font = `800 ${vp}px Inter, system-ui, sans-serif`
    }
    ctx.fillStyle = dim ? 'rgba(196, 181, 253, 0.42)' : '#ffffff'
    ctx.fillText(valueText, S / 2, S * 0.6)
  }
  return finishTextTexture(canvas)
}

const cellLabelText = (model, cell) => (model.is2D ? `[${cell[0]}][${cell[1]}]` : `${model.table.name}[${cell[0]}]`)

function createCellMesh(model, cell, baseTexW) {
  const group = new THREE.Group()
  const material = new THREE.MeshStandardMaterial({
    color: CELL_STYLE.EMPTY.color,
    metalness: 0.3,
    roughness: 0.45,
    emissive: CELL_STYLE.EMPTY.emissive,
    emissiveIntensity: 0.2,
  })
  const box = new THREE.Mesh(createRoundedBoxGeometry(CELL.w, CELL.h, CELL.d, 0.14), material)
  group.add(box)
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(CELL.w * 0.96, CELL.h * 0.96),
    new THREE.MeshBasicMaterial(textPlaneMaterialProps())
  )
  label.position.z = CELL.d / 2 + LABEL_SURFACE_Z
  group.add(label)
  group.userData = { cell, box, label, faceKey: null, baseZ: 0, face: null, baseTexW, texW: baseTexW }
  group.position.copy(cellPosition(model, cell))
  return group
}

/** Swaps one cell face for a texture of `texW` px (zoom-based LOD). */
function rebuildCellFace(group, texW) {
  const face = group.userData.face
  if (!face) {
    group.userData.texW = texW
    return
  }
  const label = group.userData.label
  const old = label.material.map
  label.material.map = makeCellTexture(face.label, face.text, face.dim, texW)
  if (old) old.dispose()
  group.userData.texW = texW
}

function applyCellVisual(group, g, selected, model, visible) {
  group.visible = visible
  if (!visible) return
  const { box, label, cell } = group.userData
  const st = CELL_STYLE[g.state] || CELL_STYLE.EMPTY
  box.material.color.setHex(st.color)
  box.material.emissive.setHex(st.emissive)
  box.material.emissiveIntensity = selected ? SELECT_INTENSITY : st.intensity
  group.position.z = st.lift
  group.scale.setScalar(selected ? 1.06 : 1)

  const shown = g.written || g.showValue
  const text = shown ? tileText(g.value) : ''
  const dim = !g.written
  const key = `${text}|${dim}`
  if (group.userData.faceKey !== key) {
    const old = label.material.map
    const faceLabel = cellLabelText(model, cell)
    label.material.map = makeCellTexture(faceLabel, text, dim, group.userData.texW)
    label.material.needsUpdate = true
    if (old) old.dispose()
    group.userData.faceKey = key
    group.userData.face = { label: faceLabel, text, dim }
  }
}

/** Curved 3D arrow from a dependency cell to the cell being calculated. */
function createArrow(from, to) {
  const group = new THREE.Group()
  const start = from.clone().add(new THREE.Vector3(0, 0, CELL.d / 2 + 0.25))
  const end = to.clone().add(new THREE.Vector3(0, 0, CELL.d / 2 + 0.25))
  const dist = start.distanceTo(end)
  const mid = start.clone().lerp(end, 0.5)
  mid.z += 0.9 + dist * 0.12
  if (Math.abs(start.y - end.y) < 0.01) mid.y += 0.45 + dist * 0.05 // same row: arch over the neighbours
  const curve = new THREE.QuadraticBezierCurve3(start, mid, end)

  const mat = new THREE.MeshBasicMaterial({ color: 0xfde68a })
  group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.045, 6, false), mat))

  const tangent = curve.getTangent(1).normalize()
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.38, 12), mat)
  head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent)
  head.position.copy(end).addScaledVector(tangent, -0.19)
  group.add(head)
  return group
}

/**
 * DPTabulationViewer
 * -------------------
 * Student pastes their own bottom-up (tabulation) DP code in C, C++, Java
 * or Python, gives a test case, and the table is rebuilt cell by cell in 3D
 * exactly as the code builds it.
 *
 *   input        -> this component (language, code, test case)
 *   execution    -> runDpProgram()   data/genericRecursionInterpreter.js
 *   model/steps  -> buildDpModel()   data/dpTabulationModel.js
 *   rendering    -> this component (Three.js only draws the model)
 *   playback     -> getDpView(model, step)
 */
export const DPTabulationViewer = ({ onBack }) => {
  const navigate = useNavigate()
  const reportProgress = useModuleProgress('dp_tabulation', 'dsa')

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
  const [selectedKey, setSelectedKey] = useState(null)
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
  const arrowsRef = useRef(null)
  const cellMeshesRef = useRef(new Map())
  const labelBaseTexWRef = useRef(384)
  const boundsRef = useRef(null)
  // true once the student has dragged/zoomed the 3D view themselves: their view then wins over
  // the automatic "follow the current cell" camera until they press Reset camera / Generate.
  const userCameraRef = useRef(false)
  const cameraTransitionRef = useRef(null)
  const raycasterRef = useRef(new THREE.Raycaster())
  const pointerRef = useRef(new THREE.Vector2())

  const modelRef = useRef(null)
  const viewRef = useRef(null)
  const stepRef = useRef(0)
  const completeRef = useRef(false)
  const selectedKeyRef = useRef(null)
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

  const frameTable = useCallback(() => {
    const container = containerRef.current
    const b = boundsRef.current
    if (!container || !b) return
    const width = container.clientWidth || 1
    const height = container.clientHeight || 1
    const { leftPx, rightPx, topPx, bottomPx } = availableInsets(container, inputOpenRef.current, sidebarOpenRef.current)
    const { position, target } = computeFraming(
      b.minX, b.maxX, b.topY, b.bottomY, width / height, width, leftPx, rightPx, topPx, bottomPx, height
    )
    userCameraRef.current = false
    flyCamera(position, target)
  }, [flyCamera])

  const frameIdle = useCallback(() => {
    const container = containerRef.current
    if (!container) return
    const idleIn = availableInsets(container, false, false)
    const idle = computeFraming(-2, 2, 1.4, -1.4, container.clientWidth / container.clientHeight, container.clientWidth, idleIn.leftPx, idleIn.rightPx, idleIn.topPx, idleIn.bottomPx, container.clientHeight)
    userCameraRef.current = false
    flyCamera(idle.position, idle.target)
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
    const idle = computeFraming(-2, 2, 1.4, -1.4, width / height, width, idleIn.leftPx, idleIn.rightPx, idleIn.topPx, idleIn.bottomPx, height)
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
    // Normal 3D-viewer behaviour:
    //   left-drag            rotate / orbit
    //   right-drag           pan
    //   Shift + left-drag    pan   (OrbitControls: shift/ctrl/meta + ROTATE button = pan)
    //   wheel / pinch        zoom  (towards the pointer, so a zoomed-in view can drift to another region)
    //   arrow keys           pan   (canvas focused; for trackpads without a right button)
    // Panning is screen-space: it slides the camera and its look-at point across the real
    // 3D table (nothing is a CSS translation).
    controls.enableRotate = true
    addMoveModeToggle(controls, renderer.domElement)
    controls.object.userData.controls = controls
    controls.addEventListener('start', () => { camera.userData.userMoved = true })
    controls.enableZoom = true
    controls.enablePan = true
    controls.screenSpacePanning = true
    controls.zoomToCursor = true
    controls.panSpeed = 1.2
    controls.rotateSpeed = 0.8
    controls.zoomSpeed = 0.9
    controls.keyPanSpeed = 20
    controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }
    renderer.domElement.tabIndex = 0
    controls.listenToKeyEvents(renderer.domElement)
    controls.target.copy(idle.target)
    controlsRef.current = controls

    // A user drag/zoom takes over from any running "fly to frame" animation,
    // otherwise the animation would fight the pan.
    const handleControlsStart = () => {
      cameraTransitionRef.current = null
      userCameraRef.current = true
    }
    controls.addEventListener('start', handleControlsStart)
    // Right-drag is pan: suppress the browser menu on the 3D canvas only.
    const handleContextMenu = (event) => event.preventDefault()
    renderer.domElement.addEventListener('contextmenu', handleContextMenu)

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
          // Do not yank the view away from a user who is exploring; a plain
          // panel change / resize still re-centres (frameTable resets the flag).
          if (boundsRef.current) frameTable()
          else frameIdle()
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
      // Keep panning stable: the look-at point may not leave the table's
      // neighbourhood, so the table can never be dragged out of reach.
      const pb = boundsRef.current
      if (pb && !cameraTransitionRef.current) {
        const mx = (pb.maxX - pb.minX) * 0.15 + 3
        const my = (pb.topY - pb.bottomY) * 0.15 + 3
        const t = controls.target
        const cx = THREE.MathUtils.clamp(t.x, pb.minX - mx, pb.maxX + mx)
        const cy = THREE.MathUtils.clamp(t.y, Math.min(pb.bottomY, pb.topY) - my, Math.max(pb.bottomY, pb.topY) + my)
        const dx = cx - t.x
        const dy = cy - t.y
        if (dx !== 0 || dy !== 0) {
          t.x += dx
          t.y += dy
          camera.position.x += dx
          camera.position.y += dy
        }
      }

      // Re-render only the cells that are large on screen at a higher
      // resolution (and drop them back when the camera moves away).
      const nowMs = performance.now()
      if (nowMs - lastLabelLodAt > 160) {
        lastLabelLodAt = nowMs
        updateLabelResolution({
          camera,
          renderer,
          items: cellMeshesRef.current.values(),
          fovDeg: 45,
          baseW: labelBaseTexWRef.current,
          labelWorldWidth: () => CELL.w * 0.96,
          rebuild: rebuildCellFace,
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

    // A cell is picked by a CLICK (left button, no modifier, pointer barely moved) — not on every
    // pointer-down, otherwise starting a rotate/pan drag over a cell would change the selection.
    const down = { x: 0, y: 0, button: -1, modified: false }
    const handlePointerDown = (event) => {
      down.x = event.clientX
      down.y = event.clientY
      down.button = event.button
      down.modified = event.shiftKey || event.ctrlKey || event.metaKey
    }
    const handlePointerUp = (event) => {
      if (!modelRef.current) return
      if (down.button !== 0 || down.modified) return
      if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) return
      const rect = renderer.domElement.getBoundingClientRect()
      pointerRef.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      pointerRef.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
      raycasterRef.current.setFromCamera(pointerRef.current, camera)
      const visible = Array.from(cellMeshesRef.current.values()).filter((g) => g.visible)
      const hits = raycasterRef.current.intersectObjects(visible, true)
      if (hits.length === 0) return
      let obj = hits[0].object
      while (obj && !obj.userData?.cell && obj.parent) obj = obj.parent
      if (obj?.userData?.cell) {
        const key = cellKey(obj.userData.cell)
        selectedKeyRef.current = key
        setSelectedKey(key)
        refreshVisuals()
      }
    }
    renderer.domElement.addEventListener('pointerdown', handlePointerDown)
    renderer.domElement.addEventListener('pointerup', handlePointerUp)

    return () => {
      cancelAnimationFrame(rafRef.current)
      resizeObserver.disconnect()
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown)
      renderer.domElement.removeEventListener('pointerup', handlePointerUp)
      controls.removeEventListener('start', handleControlsStart)
      renderer.domElement.removeEventListener('contextmenu', handleContextMenu)
      controls.dispose()
      if (graphRef.current) disposeObject3D(graphRef.current)
      if (arrowsRef.current) disposeObject3D(arrowsRef.current)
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
    const m = modelRef.current
    const scene = sceneRef.current
    if (!view || !m || !scene) return
    const visible = view.complete || view.step >= 1
    view.grid.forEach((row) =>
      row.forEach((g) => {
        const mesh = cellMeshesRef.current.get(cellKey(g.cell))
        if (mesh) applyCellVisual(mesh, g, cellKey(g.cell) === selectedKeyRef.current, m, visible)
      })
    )

    // dependency arrows: rebuilt for the current calculation only
    if (arrowsRef.current) {
      scene.remove(arrowsRef.current)
      disposeObject3D(arrowsRef.current)
      arrowsRef.current = null
    }
    if (visible && view.arrows.length && view.arrowTarget) {
      const group = new THREE.Group()
      const to = cellPosition(m, view.arrowTarget)
      view.arrows.forEach((c) => group.add(createArrow(cellPosition(m, c), to)))
      scene.add(group)
      arrowsRef.current = group
    }
  }, [])

  const clearScene = useCallback(() => {
    const scene = sceneRef.current
    if (scene && graphRef.current) {
      scene.remove(graphRef.current)
      disposeObject3D(graphRef.current)
    }
    if (scene && arrowsRef.current) {
      scene.remove(arrowsRef.current)
      disposeObject3D(arrowsRef.current)
    }
    graphRef.current = null
    arrowsRef.current = null
    cellMeshesRef.current = new Map()
    boundsRef.current = null
  }, [])

  const buildScene = useCallback(
    (m) => {
      clearScene()
      const scene = sceneRef.current
      if (!scene) return
      const graph = new THREE.Group()
      let minX = Infinity
      let maxX = -Infinity
      let topY = -Infinity
      let bottomY = Infinity
      const extend = (p, pad) => {
        minX = Math.min(minX, p.x - pad)
        maxX = Math.max(maxX, p.x + pad)
        topY = Math.max(topY, p.y + pad)
        bottomY = Math.min(bottomY, p.y - pad)
      }

      // Large tables keep the previous 256px floor; small ones get a sharper base.
      const baseTexW = baseTextureWidth(m.rows * m.cols, 1, 256)
      labelBaseTexWRef.current = baseTexW

      for (let r = 0; r < m.rows; r++) {
        for (let c = 0; c < m.cols; c++) {
          const cell = m.is2D ? [r, c] : [c]
          const mesh = createCellMesh(m, cell, baseTexW)
          mesh.visible = false
          graph.add(mesh)
          cellMeshesRef.current.set(cellKey(cell), mesh)
          extend(mesh.position, CELL.w / 2 + 0.3)
        }
      }

      if (m.is2D) {
        // clearly labelled rows and columns
        for (let c = 0; c < m.cols; c++) {
          const p = new THREE.Mesh(
            new THREE.PlaneGeometry(0.9, 0.9),
            new THREE.MeshBasicMaterial({ map: makeTextTexture(String(c), { color: '#fde68a' }), ...textPlaneMaterialProps() })
          )
          p.position.set(c * PITCH, PITCH * 0.95, 0)
          graph.add(p)
          extend(p.position, 0.5)
        }
        for (let r = 0; r < m.rows; r++) {
          const p = new THREE.Mesh(
            new THREE.PlaneGeometry(0.9, 0.9),
            new THREE.MeshBasicMaterial({ map: makeTextTexture(String(r), { color: '#fde68a' }), ...textPlaneMaterialProps() })
          )
          p.position.set(-PITCH * 0.95, -r * PITCH, 0)
          graph.add(p)
          extend(p.position, 0.5)
        }
        const colCap = makeTextPlane('columns →', 2.2, { size: 38, color: '#c4b5fd', w: 256, h: 64 })
        colCap.position.set(((m.cols - 1) * PITCH) / 2, PITCH * 1.55, 0)
        graph.add(colCap)
        extend(colCap.position, 0.6)
        const rowCap = makeTextPlane('rows ↓', 1.4, { size: 38, color: '#c4b5fd', w: 256, h: 64 })
        rowCap.position.set(-PITCH * 0.95, PITCH * 0.95, 0)
        graph.add(rowCap)
      }

      scene.add(graph)
      graphRef.current = graph
      boundsRef.current = { minX, maxX, topY, bottomY }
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
      const clamped = Math.max(0, Math.min(s, m.steps.length))
      stepRef.current = clamped
      completeRef.current = complete
      const view = getDpView(m, clamped, complete)
      viewRef.current = view
      const cur = view.current
      const focusKey = cur && cur.w ? cellKey(cur.w.cell) : null
      selectedKeyRef.current = focusKey
      setStep(clamped)
      setShowComplete(complete)
      setSelectedKey(focusKey)
      refreshVisuals()

      // real playback milestones (never fired by merely generating)
      if (!complete) {
        if (clamped >= 1) reportProgress('initialized_table')
        if (m.firstComputeStep !== null && clamped >= m.firstComputeStep) reportProgress('computed_cells')
        if (clamped >= m.lastWriteStep) reportProgress('completed_table')
        if (clamped >= m.steps.length) reportProgress('viewed_result')
      }

      if (follow && !userCameraRef.current && focusKey && m.rows * m.cols > FOLLOW_CAMERA_CELLS) {
        const p = cellPosition(m, cur.w.cell)
        const target = new THREE.Vector3(p.x, p.y, 0)
        flyCamera(target.clone().addScaledVector(CAMERA_DIR, 12), target)
      }
    },
    [refreshVisuals, flyCamera, reportProgress]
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
    showMessage('Table complete — the final result is shown.')
  }, [stopTimers, showMessage])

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
    if (next >= m.steps.length) finishPlayback()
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
    if (completeRef.current || s >= m.steps.length) s = 0
    playingRef.current = true
    setIsPlaying(true)
    goToStep(s + 1, { follow: true })
    if (s + 1 >= m.steps.length) finishPlayback()
    else scheduleNext()
  }

  const handleStepForward = () => {
    const m = modelRef.current
    if (!m) return
    pausePlayback()
    const s = completeRef.current ? 0 : stepRef.current
    goToStep(s + 1, { follow: true })
  }

  const handleStepBack = () => {
    const m = modelRef.current
    if (!m) return
    pausePlayback()
    const s = completeRef.current ? m.steps.length : stepRef.current
    goToStep(s - 1, { follow: true })
  }

  // Reset = rewind the visualization only. Language, code and test case stay.
  const handleResetPlayback = () => {
    pausePlayback()
    const m = modelRef.current
    if (!m) {
      showMessage('Generate a 3D view first, then Reset returns it to the start.')
      return
    }
    goToStep(m.steps.length, { complete: true })
    frameTable()
    showMessage('Playback reset. Your language, code and test case are unchanged.')
  }

  // Clear = empty the inputs and the 3D view.
  const handleClear = () => {
    pausePlayback()
    clearScene()
    modelRef.current = null
    viewRef.current = null
    stepRef.current = 0
    completeRef.current = false
    selectedKeyRef.current = null
    setModel(null)
    setStep(0)
    setShowComplete(false)
    setSelectedKey(null)
    setCode('')
    setTestCase('')
    setError(null)
    setActiveTab('code')
    frameIdle()
  }

  // ===================================================================
  // Generate 3D view
  // ===================================================================
  const handleGenerate = () => {
    pausePlayback()
    setError(null)
    const lang = getLanguage(languageKey)
    const request = buildExecutionRequest({ code, languageKey, testCase })
    const result = runDpProgram({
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

    const m = buildDpModel(result.trace)
    modelRef.current = m
    setModel(m)
    buildScene(m)

    const defaultSpeed = m.steps.length > VERY_LONG_STEPS ? 1000 : m.steps.length > LONG_STEPS ? 2500 : DEFAULT_SPEED_MS
    setSpeedMs(defaultSpeed)
    speedRef.current = defaultSpeed

    goToStep(m.steps.length, { complete: true })
    setSidebarOpen(true)
    sidebarOpenRef.current = true
    if (typeof window !== 'undefined' && window.innerWidth <= NARROW_BREAKPOINT_PX) {
      // Sheets share the narrow screen: fold the CODE panel away, but keep the
      // explanation panel OPEN so the educational content stays visible.
      setInputOpen(false)
      inputOpenRef.current = false
    }
    frameTable()
    reportProgress('generated_view')
    showMessage(
      m.is2D
        ? `Built a ${m.rows} × ${m.cols} DP table (${m.writes.length} cell updates).`
        : `Built a ${m.cols}-cell DP table (${m.writes.length} cell updates).`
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
    const ex = DP_EXAMPLES.find((e) => e.key === key)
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
    handleCodeChange(`${code.slice(0, s)}    ${code.slice(en)}`)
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
    if (boundsRef.current) frameTable()
    else frameIdle()
  }

  const handleAskTutor = () => {
    navigate('/ai-tutor', {
      state: { context: { subject: 'DSA', topic: 'Dynamic Programming - Tabulation' } },
    })
  }

  // ===================================================================
  // Derived panel data
  // ===================================================================
  const view = useMemo(() => (model ? getDpView(model, step, showComplete) : null), [model, step, showComplete])
  const cur = view ? view.current : null
  const curW = cur && cur.w ? cur.w : null
  const selectedGrid = useMemo(() => {
    if (!view || !selectedKey) return null
    const [a, b] = selectedKey.split(',').map(Number)
    return model.is2D ? view.grid[a][b] : view.grid[0][a]
  }, [view, selectedKey, model])
  const selectedWrite = view && selectedKey ? view.lastWrite[selectedKey] : null
  const showingOtherCell = selectedGrid && curW && cellKey(curW.cell) !== selectedKey
  const totalSteps = model ? model.steps.length : 0
  const atFinal = model && (showComplete || step >= totalSteps)

  const stateText = !cur
    ? ''
    : cur.kind === 'calc'
      ? 'Calculating'
      : cur.kind === 'store' || cur.kind === 'init'
        ? 'Stored'
        : cur.kind === 'create'
          ? 'Table created'
          : 'Completed'

  return (
    <div className="grv-wrapper">
      {onBack && (
        <button onClick={onBack} className="grv-back-btn" title="Return to DSA">
          <ArrowLeft size={16} /> Back
        </button>
      )}

      {message && <div className="grv-message-banner">{message}</div>}

      <div ref={containerRef} className="grv-canvas" title="Drag: rotate · Right-drag or Shift+drag: pan · Wheel: zoom (click the view, then arrow keys, also pan)" />

      {!model && (
        <div className="grv-empty-state">
          <div className="grv-empty-icon">
            <Table2 size={26} />
          </div>
          <h3>Your DP table will appear here.</h3>
          <p>Paste your tabulation code and enter a test case to begin.</p>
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
              <label className="grv-field-label" htmlFor="dpt-language">
                Language
              </label>
              <select
                id="dpt-language"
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
                  placeholder="Paste your Dynamic Programming code here..."
                  aria-label="Dynamic Programming code"
                />
                <p className="grv-hint">
                  Put your bottom-up code inside a function, create the table (for example <code>dp = [0] * (n + 1)</code>) and
                  fill it with <code>dp[i] = ...</code>. The table you see is built from exactly this code.
                </p>
              </div>
            ) : (
              <div className="grv-tab-body">
                <label className="grv-field-label" htmlFor="dpt-testcase">
                  Test case (the input to run)
                </label>
                <input
                  id="dpt-testcase"
                  className="grv-input"
                  value={testCase}
                  onChange={(e) => handleTestCaseChange(e.target.value)}
                  placeholder="Enter test case..."
                  spellCheck={false}
                  autoComplete="off"
                />
                <p className="grv-hint">
                  The arguments your function is called with — <code>5</code> means <code>f(5)</code>. Separate several
                  parameters with commas (<code>3, 4</code>) and pass lists like <code>[1, 3, 4]</code>. Keep it small: the
                  table is limited to 400 cells.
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
              <button className="grv-examples-toggle" onClick={() => setExamplesOpen((o) => !o)} aria-expanded={examplesOpen}>
                Try an Example (optional)
                {examplesOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              {examplesOpen && (
                <div className="grv-example-chips">
                  {DP_EXAMPLES.map((ex) => (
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
            <Table2 size={16} /> DP Explorer
            {sidebarOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          {model && <span className="grv-count-badge">{model.stats.cells} cells</span>}
        </div>

        {sidebarOpen && (
          <div className="grv-panel-content">
            {!model ? (
              <p className="grv-summary">
                After you generate a view, each step of your table-filling code appears here: which cell is being
                calculated, which earlier cells it reads, the formula, and the value that gets stored.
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

                <div className={`grv-current-card ${cur ? 'active' : ''}`}>
                  <div className="grv-eyebrow">{curW ? 'Current Cell' : 'Current Step'}</div>
                  {cur ? (
                    <>
                      <div className="grv-heading-row">
                        <h4 className="grv-heading">{curW ? curW.label : cur.kind === 'create' ? `${model.table.name} table` : 'Final result'}</h4>
                        <span className={`grv-badge ${cur.kind === 'store' || cur.kind === 'init' ? 'ret' : cur.kind === 'final' ? 'base' : ''}`}>
                          {STEP_LABEL[cur.kind]}
                        </span>
                      </div>
                      {curW && (
                        <dl className="grv-kv">
                          <dt>State</dt>
                          <dd>{stateText}</dd>
                          <dt>Dependencies</dt>
                          <dd className="grv-code">
                            {curW.deps.length
                              ? curW.deps.map((d) => `${d.label} = ${d.valueText}`).map((t) => <div key={t}>{t}</div>)
                              : curW.inputs.length
                                ? 'none (reads only input values — base value)'
                                : 'none (base value)'}
                          </dd>
                          {curW.chain && curW.chain.length > 0 && (
                            <>
                              <dt>Worked out</dt>
                              <dd className="grv-code">
                                {curW.chain.map((c) => (
                                  <div key={c.name}>{chainText(c)}</div>
                                ))}
                              </dd>
                            </>
                          )}
                          <dt>Formula</dt>
                          <dd className="grv-code">{curW.formula}</dd>
                          <dt>Values</dt>
                          <dd className="grv-code">{curW.values}</dd>
                          <dt>Result</dt>
                          <dd className="grv-code">{curW.valueText}</dd>
                          <dt>{cur.kind === 'calc' ? 'Will store' : 'Stored value'}</dt>
                          <dd className="grv-code">
                            {cur.kind === 'calc' ? `${curW.label} = ${curW.valueText}` : `${curW.label} = ${curW.valueText}`}
                          </dd>
                          <dt>Statement</dt>
                          <dd className="grv-code">{curW.stmt}</dd>
                          {Object.keys(curW.vars).length > 0 && (
                            <>
                              <dt>Loop variables</dt>
                              <dd className="grv-code">
                                {Object.keys(curW.vars)
                                  .map((k) => `${k} = ${curW.vars[k]}`)
                                  .join(', ')}
                              </dd>
                            </>
                          )}
                          {curW.inputs.length > 0 && (
                            <>
                              <dt>Input values read</dt>
                              <dd className="grv-code">{curW.inputs.map((i) => `${i.label} = ${i.valueText}`).join(', ')}</dd>
                            </>
                          )}
                        </dl>
                      )}
                      <div className="grv-eyebrow grv-eyebrow-gap">Where did this number come from?</div>
                      <p className="grv-explain">{explainStep(model, cur)}</p>
                    </>
                  ) : (
                    <p className="grv-empty-note">
                      {showComplete
                        ? 'The finished DP table is shown. Press Play to watch it being built step by step, or click any cell to see how it got its value.'
                        : 'Press Play or Next Step to begin.'}
                    </p>
                  )}
                </div>

                {showingOtherCell && (
                  <div className="dpt-cell-card">
                    <div className="grv-eyebrow">Selected cell · {model.table.name}[{selectedKey.split(',').join('][')}]</div>
                    {selectedGrid.written ? (
                      <>
                        <p className="grv-explain">
                          Holds <strong>{tileText(selectedGrid.value)}</strong>.
                        </p>
                        {selectedWrite && <p className="grv-explain">{explainWrite(selectedWrite, 'store')}</p>}
                      </>
                    ) : (
                      <p className="grv-explain">Not written by the algorithm yet.</p>
                    )}
                  </div>
                )}

                {atFinal && (
                  <div className="dpt-final-card">
                    <div className="grv-eyebrow">Final result</div>
                    <div className="dpt-final-value">{model.stats.result !== null ? model.stats.result : 'none (the function returns no value)'}</div>
                    {model.final.formula && <div className="grv-code-line">{model.final.formula}</div>}
                  </div>
                )}

                {model.stats.warnings.map((wText) => (
                  <p key={wText} className="grv-hint" role="status">
                    <AlertTriangle size={13} /> {wText}
                  </p>
                ))}

                <div className="grv-stats-grid">
                  <Stat label="Input" value={model.stats.input} />
                  {model.stats.bindings.length > 0 && (
                    <Stat label="Bound inputs" value={model.stats.bindings.map((b) => `${b.name} = ${b.valueText}`).join(', ')} wide />
                  )}
                  <Stat label="Table" value={model.table.name} />
                  <Stat label="Dimensions" value={model.stats.dimsText} />
                  <Stat label="Cells" value={model.stats.cells} />
                  {model.is2D && <Stat label="Rows" value={model.stats.rows} />}
                  {model.is2D && <Stat label="Columns" value={model.stats.cols} />}
                  <Stat label="Cells Computed" value={`${view.filled} / ${model.stats.cells}`} />
                  <Stat label="Current Step" value={showComplete ? `all ${totalSteps}` : `${step} / ${totalSteps}`} />
                  <Stat label="Final Result" value={atFinal ? (model.stats.result !== null ? model.stats.result : 'none') : '—'} />
                  {model.stats.output !== null && atFinal && <Stat label="Final Output" value={model.stats.output} wide />}
                </div>
                {model.otherTables.length > 0 && (
                  <p className="grv-hint">
                    Also found other filled arrays ({model.otherTables.join(', ')}); this view shows the largest one,{' '}
                    {model.table.name}.
                  </p>
                )}
              </>
            )}

            <div className="grv-legend">
              <div className="grv-eyebrow">Colour guide</div>
              <div className="grv-legend-row">
                <Chip color="#d946ef" text="Calculating" />
                <Chip color="#f59e0b" text="Dependency" />
                <Chip color="#22c55e" text="Just stored" />
                <Chip color="#7e22ce" text="Filled" />
                <Chip color="#2a1f45" text="Not written yet" />
                <Chip color="#facc15" text="Answer cell" />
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
    <i style={{ background: color, border: '1px solid rgba(255,255,255,0.25)' }} />
    {text}
  </span>
)

export default DPTabulationViewer

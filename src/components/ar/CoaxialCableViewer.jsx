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
  fitCameraToAspect,
  aspectFitPosition,
} from '../../utils/crispText'
import { ArrowLeft, RotateCcw, ZoomIn, ZoomOut, BookOpen, Layers, Combine, Info, Eye, Sparkles } from 'lucide-react'
import { COAX_LAYERS, getCoaxExplorerCopy, COAX_CABLE_SUMMARY } from '../../data/coaxialCableData'
import { useModuleProgress } from '../../hooks/useModuleProgress'
import './CoaxialCableViewer.css'

// ---------------------------------------------------------------------
// Scene geometry — plain numbers, kept together the same way
// BusTopologyViewer keeps its backbone constants together, so the whole
// layout can be re-tuned in one place.
//
// Radii are nested from the outside in: each is simply that layer's own
// outer radius (jacket largest, core smallest) — there's no separate
// "inner radius" per layer any more, since each layer is now a single
// thin cylindrical shell rather than an annular (walled) ring, and the
// next-smaller layer nested inside it is what reads as its "inside".
// ---------------------------------------------------------------------
const CABLE_HALF_LENGTH = 3.3
const CABLE_LENGTH = CABLE_HALF_LENGTH * 2
const R_JACKET = 0.95
const R_INSULATOR = 0.78
const R_OUTER_CONDUCTOR = 0.6
const R_INNER_INSULATOR = 0.46
const R_CORE = 0.27

const RADIAL_SEGMENTS = 40 // curve smoothness of every layer's cylinder

// The cutaway is a wedge cut out of each outer layer that runs the
// ENTIRE length of the cable (not just one tip) — like a real cable
// with a lengthwise notch cut into it, so the concentric layers inside
// are continuously visible along the whole visible length. All four
// outer layers share the same notch angle/orientation so their
// openings line up into one continuous "look-through" channel; only
// whether each layer's own notch is open (0) or fully cut (1) differs,
// per LAYER_ORDER's cumulative cascade.
const NOTCH_ANGLE = (100 * Math.PI) / 180 // angular width of the cut wedge
// Which direction (in the cable's own local radial plane, before the
// cableGroup tilt) the notch opens toward — tuned to roughly face the
// default camera; nudge this if the opening doesn't read as facing the
// viewer once rendered.
const NOTCH_CENTER_ANGLE = Math.PI / 2

// Order matters: this is both the outside-in cutting order and the
// prefix that gets opened together whenever a layer is selected (see
// handleSelectLayer) so the exploration always reads as cumulative.
const LAYER_ORDER = ['jacket', 'insulator', 'outer_conductor', 'inner_insulator']

const OPEN_LERP_RATE = 0.09 // per-frame easing toward the open/closed target

const DEFAULT_CAMERA_POSITION = new THREE.Vector3(1.9, 2.7, 7.6)
const DEFAULT_TARGET = new THREE.Vector3(0, 0, 0)
const CABLE_TILT_Z = -0.14 // slight diagonal presentation, per spec

// Per-layer material look — kept visually distinct (matte black plastic
// vs. light-gray/off-white dielectric vs. braided copper shielding vs.
// polished copper core) so a student can identify each layer by
// material alone. Base emissive is kept very low so it doesn't tint the
// true material color; the magenta glow only becomes prominent on
// selection (see EMISSIVE_SELECTED below), consistent with the rest of
// the app.
const LAYER_MATERIAL_CONFIG = {
  jacket: { color: 0x07070a, metalness: 0.05, roughness: 0.58, emissive: 0xd946ef, emissiveBase: 0.02 },
  insulator: { color: 0xc7c9d3, metalness: 0.02, roughness: 0.7, emissive: 0xd946ef, emissiveBase: 0.03 },
  // Base color stays white so the braid texture's own copper tones show
  // through untinted — see createBraidTexture() and its use below.
  outer_conductor: { color: 0xffffff, metalness: 0.82, roughness: 0.32, emissive: 0xd946ef, emissiveBase: 0.04, useBraidTexture: true },
  inner_insulator: { color: 0xf0ebe1, metalness: 0.02, roughness: 0.66, emissive: 0xd946ef, emissiveBase: 0.03 },
}
const EMISSIVE_SELECTED = 0.45
const CORE_COLOR = 0xb87333 // classic copper — same family as the braided outer conductor
const CORE_EMISSIVE_BASE = 0.05
const CORE_EMISSIVE_SELECTED = 0.8

/**
 * Procedurally draws a diagonal, interwoven copper braid pattern onto a
 * small canvas and returns it as a tileable Three.js texture. Applied
 * only to the outer conductor's material (as `map`) so the existing
 * quarter-pipe geometry/opening animation is completely unchanged —
 * only what that geometry is textured with is different.
 */
function createBraidTexture() {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')

  // Base copper shadow tone
  ctx.fillStyle = '#5c3018'
  ctx.fillRect(0, 0, size, size)

  const spacing = 16
  ctx.lineCap = 'butt'

  // Strand family A: "/" diagonals (bright copper highlight strands)
  ctx.strokeStyle = '#e2905a'
  ctx.lineWidth = 6
  for (let offset = -size; offset < size * 2; offset += spacing) {
    ctx.beginPath()
    ctx.moveTo(offset, size)
    ctx.lineTo(offset + size, 0)
    ctx.stroke()
  }

  // Strand family B: "\" diagonals (darker, semi-transparent so crossing
  // points read as woven-under rather than a flat overlapping grid)
  ctx.strokeStyle = 'rgba(40, 19, 9, 0.8)'
  ctx.lineWidth = 6
  for (let offset = -size; offset < size * 2; offset += spacing) {
    ctx.beginPath()
    ctx.moveTo(offset, 0)
    ctx.lineTo(offset + size, size)
    ctx.stroke()
  }

  // Thin bright edge-highlight strands so each wire catches light unevenly,
  // like real woven copper rather than a flat procedural pattern.
  ctx.strokeStyle = 'rgba(255, 205, 160, 0.55)'
  ctx.lineWidth = 2
  for (let offset = -size + spacing / 2; offset < size * 2; offset += spacing) {
    ctx.beginPath()
    ctx.moveTo(offset, size)
    ctx.lineTo(offset + size, 0)
    ctx.stroke()
  }

  // Small glints at the diamond crossing points, like light catching the
  // knots of a real woven wire shield.
  ctx.fillStyle = 'rgba(255, 214, 170, 0.65)'
  for (let y = -spacing; y < size + spacing; y += spacing) {
    for (let x = -spacing; x < size + spacing; x += spacing) {
      ctx.beginPath()
      ctx.arc(x, y, 1.6, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(9, 3)
  return texture
}

/**
 * Builds one layer's cylinder — capped at both ends, with a rotateZ
 * baked directly into the geometry so the cylinder's length runs along
 * local +X (matching the cable's own axis) even though the mesh itself
 * keeps an identity rotation. Baking the rotation in (rather than
 * rotating the mesh at runtime, as earlier versions did) means the
 * geometry's own local space IS the cable's axis space, so the
 * per-layer clipping planes below can be defined with plain local-Y/Z
 * angles and still transform correctly into world space no matter how
 * the parent cableGroup is tilted.
 *
 * heightSegments defaults to a single span — plenty for a smooth plain
 * layer — but the outer conductor passes a much higher count so its
 * woven displacement (see applyBraidDisplacement) has enough vertices
 * along the length to actually show a weave rather than a few giant
 * twisted facets.
 */
function buildLayerGeometry(radius, heightSegments = 1) {
  const geometry = new THREE.CylinderGeometry(radius, radius, CABLE_LENGTH, RADIAL_SEGMENTS, heightSegments)
  geometry.rotateZ(Math.PI / 2)
  return geometry
}

/**
 * Perturbs a cylinder's surface with a woven diamond-ridge pattern —
 * real geometric relief, not just a flat texture — so the outer
 * conductor's braid actually catches light and reads as a 3D weave
 * with depth and gaps, matching the reference image's braided copper
 * shield rather than a smooth tube. Two families of diagonal "wires"
 * (opposite helix directions) are multiplied together so the bumps
 * peak at their crossings and dip between strands, the same over/under
 * weave shape createBraidTexture()'s color map draws in 2D — this is
 * that same pattern given actual 3D shape.
 */
function applyBraidDisplacement(geometry, radius) {
  const position = geometry.attributes.position
  const strandCount = 22 // diagonal wire pairs running around the circumference
  const helixFrequency = 5.2 // how tightly the wires spiral along the cable's length
  const amplitude = radius * 0.09

  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i)
    const y = position.getY(i)
    const z = position.getZ(i)
    const r = Math.sqrt(y * y + z * z)
    if (r < 0.001) continue // leave the end-cap center vertices alone

    const angle = Math.atan2(z, y)
    const strandA = Math.sin(angle * strandCount + x * helixFrequency)
    const strandB = Math.sin(angle * strandCount - x * helixFrequency)
    // Multiplying (rather than adding) the two wire families raises the
    // surface only where both strands cross over each other, carving
    // visible gaps between the woven ridges instead of a flat ripple.
    const bump = amplitude * strandA * strandB

    const newR = r + bump
    position.setXYZ(i, x, (y / r) * newR, (z / r) * newR)
  }
  position.needsUpdate = true
  geometry.computeVertexNormals()
}

// ---------------------------------------------------------------------
// Small 2D cross-section icon used on each "Explore Layer by Layer"
// card so a student can visually compare layer states at a glance
// without the cost of rendering five extra live 3D viewports. Reuses
// the exact same LAYER_ORDER "open prefix" rule as the real cutaway
// (see handleSelectLayer below) so a card's icon always matches what
// selecting it actually does to the 3D model.
// ---------------------------------------------------------------------
const THUMB_RINGS = [
  { id: 'jacket', r: 27, color: '#0a0a0d', width: 6 },
  { id: 'insulator', r: 21, color: '#c7c9d3', width: 5 },
  { id: 'outer_conductor', r: 15, color: '#c9713f', width: 5 },
  { id: 'inner_insulator', r: 9, color: '#f0ebe1', width: 4 },
]
const THUMB_CORE_COLOR = '#c9713f'

function LayerThumbnail({ target }) {
  const openSet =
    target === 'all' ? [] : target === 'inner_conductor' ? LAYER_ORDER : LAYER_ORDER.slice(0, LAYER_ORDER.indexOf(target) + 1)
  return (
    <svg viewBox="0 0 64 64" className="coax-thumb-svg" aria-hidden="true">
      {THUMB_RINGS.map((ring) => {
        const isOpen = openSet.includes(ring.id)
        const isFocused = ring.id === target
        const circumference = 2 * Math.PI * ring.r
        const dashArray = isOpen ? `${circumference * 0.78} ${circumference * 0.22}` : `${circumference} 0`
        const opacity = target === 'all' || isFocused ? 1 : isOpen ? 0.5 : 0.85
        return (
          <circle
            key={ring.id}
            cx="32"
            cy="32"
            r={ring.r}
            fill="none"
            stroke={ring.color}
            strokeWidth={isFocused ? ring.width + 1.5 : ring.width}
            strokeDasharray={dashArray}
            strokeLinecap="round"
            opacity={opacity}
            transform="rotate(-90 32 32)"
          />
        )
      })}
      <circle
        cx="32"
        cy="32"
        r={4}
        fill={THUMB_CORE_COLOR}
        opacity={target === 'all' || target === 'inner_conductor' ? 1 : 0.9}
      />
    </svg>
  )
}

/**
 * CoaxialCableViewer
 * -------------------
 * The interactive Computer Networks module: a true 3D coaxial cable —
 * five concentric layers built from Three.js geometry directly in this
 * component (scene/camera/renderer/OrbitControls set up the same way
 * BusTopologyViewer.jsx does), pure content/copy kept in
 * ../../data/coaxialCableData.js, so this module feels like the same
 * product as the other three AR Lab viewers without touching any of
 * them.
 *
 * Layer interaction is a physical cutaway, never a delete/hide: each of
 * the four outer layers is built as four longitudinal quarter-sections
 * that slide radially outward when "opened" and smoothly return when
 * "Show All Layers" is pressed. Selecting a layer opens it AND every
 * layer outside it (see LAYER_ORDER), so the exploration always reads
 * as cumulative regardless of which card the student clicks first.
 */
export const CoaxialCableViewer = ({ onBack }) => {
  const containerRef = useRef(null)
  const sceneRef = useRef(null)
  const cameraRef = useRef(null)
  const rendererRef = useRef(null)
  const controlsRef = useRef(null)
  const rafRef = useRef(null)
  const resizeObserverRef = useRef(null)

  // { [layerId]: { mesh, material, planeALocal, planeBLocal, planeAWorld, planeBWorld, worldMatrix } }
  const layerEntriesRef = useRef({})
  const layerProgressRef = useRef({ jacket: 0, insulator: 0, outer_conductor: 0, inner_insulator: 0 })
  const coreMeshRef = useRef(null)

  const openLayersRef = useRef([])
  const selectedLayerRef = useRef(null)

  const [selectedLayer, setSelectedLayer] = useState(null)
  const reportProgress = useModuleProgress('coaxial_cable', 'computer_networks')
  const navigate = useNavigate()
  const [openLayers, setOpenLayers] = useState([])
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)

  const copy = getCoaxExplorerCopy(selectedLayer)

  useEffect(() => {
    openLayersRef.current = openLayers
  }, [openLayers])
  useEffect(() => {
    selectedLayerRef.current = selectedLayer
  }, [selectedLayer])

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

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100)
    camera.position.copy(DEFAULT_CAMERA_POSITION)
    cameraRef.current = camera

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setSize(width, height)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.0
    renderer.localClippingEnabled = true
    container.appendChild(renderer.domElement)
    initTextQuality(renderer)
    rendererRef.current = renderer

    const controls = new OrbitControls(camera, renderer.domElement)
    configureOrbitControls(controls, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.minDistance = 3.2
    controls.maxDistance = 16
    controls.target.copy(DEFAULT_TARGET)
    controlsRef.current = controls

    // Lighting — a neutral white key + fill so the cable's real material
    // colors (true black jacket, pale lavender insulators, copper braid
    // and core) read correctly, with the magenta/marigold accent lights
    // kept low as a subtle rim glow rather than the dominant light —
    // at higher intensity they were washing the black jacket toward
    // purple and the copper toward yellow.
    scene.add(new THREE.AmbientLight(0xffffff, 0.55))
    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.35)
    keyLight.position.set(5, 6, 5)
    scene.add(keyLight)
    const fillLight = new THREE.DirectionalLight(0xffffff, 0.5)
    fillLight.position.set(-6, 2, -5)
    scene.add(fillLight)
    const magentaRim = new THREE.DirectionalLight(0xd946ef, 0.3)
    magentaRim.position.set(-4, -3, 6)
    scene.add(magentaRim)
    const marigoldRim = new THREE.DirectionalLight(0xf59e0b, 0.25)
    marigoldRim.position.set(4, -4, -3)
    scene.add(marigoldRim)

    // -------------------------------------------------------------
    // Cable group — everything (all five layers) hangs off this one
    // group so the whole assembly can sit horizontally-ish with a
    // slight diagonal tilt without any individual layer needing to
    // know about it.
    // -------------------------------------------------------------
    const cableGroup = new THREE.Group()
    cableGroup.rotation.z = CABLE_TILT_Z
    scene.add(cableGroup)

    const disposables = []

    // -------------------------------------------------------------
    // Four outer layers — each a single capped cylinder at its own
    // radius, running the cable's FULL length. "Opening" a layer
    // doesn't move, split, or shorten its mesh; it widens a pair of
    // clipping planes that carve an angular wedge out of it (see the
    // animate loop below) — a lengthwise notch that runs the entire
    // visible cable, exposing whatever's nested inside, exactly like a
    // real cable with a continuous longitudinal cut. All layers stay
    // perfectly concentric on the same axis at all times; nothing ever
    // separates into individual floating pieces.
    // -------------------------------------------------------------
    const radii = {
      jacket: R_JACKET,
      insulator: R_INSULATOR,
      outer_conductor: R_OUTER_CONDUCTOR,
      inner_insulator: R_INNER_INSULATOR,
    }

    const braidTexture = createBraidTexture()
    disposables.push(braidTexture)

    const entries = {}
    LAYER_ORDER.forEach((layerId) => {
      const config = LAYER_MATERIAL_CONFIG[layerId]
      // The outer conductor gets many more height segments so the braid
      // displacement below has enough vertices along the length to
      // actually form a woven ridge pattern instead of a few twisted
      // facets; the other layers stay smooth and cheap.
      const geometry =
        layerId === 'outer_conductor'
          ? buildLayerGeometry(radii[layerId], 64)
          : buildLayerGeometry(radii[layerId])
      if (layerId === 'outer_conductor') applyBraidDisplacement(geometry, radii[layerId])

      // Two planes through the cable's own axis, angled `notch` apart —
      // with clipIntersection on, only the wedge where BOTH planes agree
      // to discard gets clipped, leaving the rest of the cylinder (and
      // its end caps) fully intact. Both start coincident (zero-width
      // wedge, nothing clipped) and widen as the layer opens.
      const planeA = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
      const planeB = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0)
      const material = new THREE.MeshStandardMaterial({
        color: config.color,
        map: config.useBraidTexture ? braidTexture : null,
        metalness: config.metalness,
        roughness: config.roughness,
        emissive: config.emissive,
        emissiveIntensity: config.emissiveBase,
        side: THREE.DoubleSide,
        clippingPlanes: [planeA, planeB],
        clipIntersection: true,
      })

      const mesh = new THREE.Mesh(geometry, material)
      mesh.userData.layerId = layerId
      cableGroup.add(mesh)

      entries[layerId] = {
        mesh,
        material,
        // Local-space templates (both pass through the axis, constant
        // always 0) — recomputed from the current wedge angle each
        // frame, then re-transformed into world space via worldMatrix
        // below so the wedge stays correctly oriented under the cable's
        // tilt no matter how it's rotated.
        planeALocal: new THREE.Plane(),
        planeBLocal: new THREE.Plane(),
        // The actual Plane instances living in material.clippingPlanes —
        // mutated in place each frame rather than reassigned.
        planeAWorld: planeA,
        planeBWorld: planeB,
      }
      disposables.push(geometry, material)
    })
    layerEntriesRef.current = entries

    // -------------------------------------------------------------
    // Inner conductor — a single solid metallic core, always fully
    // intact and in place. It never needs its own cutaway: once the
    // outer layers' wedges are open, the core is simply visible through
    // them at the center, right where it always physically sits.
    // -------------------------------------------------------------
    const coreGeometry = buildLayerGeometry(R_CORE)
    const coreMaterial = new THREE.MeshStandardMaterial({
      color: CORE_COLOR,
      metalness: 0.92,
      roughness: 0.18,
      emissive: CORE_COLOR,
      emissiveIntensity: CORE_EMISSIVE_BASE,
    })
    const coreMesh = new THREE.Mesh(coreGeometry, coreMaterial)
    coreMesh.userData.layerId = 'inner_conductor'
    cableGroup.add(coreMesh)
    coreMeshRef.current = coreMesh
    disposables.push(coreGeometry, coreMaterial)

    // cableGroup's own transform (the CABLE_TILT_Z rotation) is static —
    // it never changes after this point — so each layer's world matrix
    // only needs to be computed once, right after everything has been
    // added to it, rather than every animation frame.
    cableGroup.updateMatrixWorld(true)
    LAYER_ORDER.forEach((layerId) => {
      entries[layerId].worldMatrix = entries[layerId].mesh.matrixWorld.clone()
    })

    const handleResize = () => {
      if (!container || !renderer || !camera) return
      const w = container.clientWidth
      const h = container.clientHeight
      if (w === 0 || h === 0) return
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setPixelRatio(getPixelRatio())
      fitCameraToAspect(camera, controls, 1.6)
      updateSafeViewOffset(camera, container, true)
      renderer.setSize(w, h)
    }
    resizeObserverRef.current = new ResizeObserver(handleResize)
    resizeObserverRef.current.observe(container)

    // -------------------------------------------------------------
    // Animation loop — drives OrbitControls damping, the render, and
    // every layer's smooth open/close easing toward its current
    // target (read from refs so this loop never needs to restart).
    // -------------------------------------------------------------
    const animate = () => {
      rafRef.current = requestAnimationFrame(animate)
      updateSafeViewOffset(camera, container)
      controls.update()

      const openSet = openLayersRef.current
      const progress = layerProgressRef.current
      LAYER_ORDER.forEach((layerId) => {
        const target = openSet.includes(layerId) ? 1 : 0
        progress[layerId] += (target - progress[layerId]) * OPEN_LERP_RATE
        if (Math.abs(target - progress[layerId]) < 0.001) progress[layerId] = target

        const entry = entries[layerId]
        const half = (NOTCH_ANGLE / 2) * progress[layerId]
        const phi1 = NOTCH_CENTER_ANGLE - half
        const phi2 = NOTCH_CENTER_ANGLE + half
        // Each plane's discard half-arc is 180° wide; picking these two
        // normals makes the two discard arcs overlap in exactly the
        // (phi1, phi2) wedge, so their intersection clips only that
        // wedge — see buildLayerGeometry's docstring above for the
        // derivation. At half=0 the two normals are exact opposites, so
        // their arcs are complementary and nothing gets clipped at all.
        entry.planeALocal.normal.set(0, Math.sin(phi1), -Math.cos(phi1))
        entry.planeBLocal.normal.set(0, -Math.sin(phi2), Math.cos(phi2))
        entry.planeAWorld.copy(entry.planeALocal).applyMatrix4(entry.worldMatrix)
        entry.planeBWorld.copy(entry.planeBLocal).applyMatrix4(entry.worldMatrix)
      })

      renderer.render(scene, camera)
    }
    animate()

    return () => {
      cancelAnimationFrame(rafRef.current)
      resizeObserverRef.current?.disconnect()
      controls.dispose()

      disposables.forEach((d) => d.dispose())
      renderer.dispose()
      if (renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---------------------------------------------------------------------
  // Re-apply selection highlighting whenever selectedLayer changes —
  // same "recompute visual state from source of truth" approach as
  // BusTopologyViewer's per-topic effect.
  // ---------------------------------------------------------------------
  useEffect(() => {
    LAYER_ORDER.forEach((layerId) => {
      const entry = layerEntriesRef.current[layerId]
      if (!entry) return
      const config = LAYER_MATERIAL_CONFIG[layerId]
      entry.material.emissiveIntensity = selectedLayer === layerId ? EMISSIVE_SELECTED : config.emissiveBase
    })
    const core = coreMeshRef.current
    if (core) {
      core.material.emissiveIntensity =
        selectedLayer === 'inner_conductor' ? CORE_EMISSIVE_SELECTED : CORE_EMISSIVE_BASE
    }
  }, [selectedLayer])

  // ---------------------------------------------------------------------
  // Selecting a layer opens it AND every layer outside it, so the
  // exploration is cumulative no matter which pill is clicked first.
  // Selecting the inner conductor opens all four outer layers to
  // reveal it, per spec.
  // ---------------------------------------------------------------------
  const handleSelectLayer = useCallback((layerId) => {
    if (layerId === 'inner_conductor') {
      setOpenLayers(LAYER_ORDER.slice())
    } else {
      const idx = LAYER_ORDER.indexOf(layerId)
      setOpenLayers((prev) => {
        const next = new Set(prev)
        LAYER_ORDER.slice(0, idx + 1).forEach((id) => next.add(id))
        return Array.from(next)
      })
    }
    setSelectedLayer(layerId)
    reportProgress('selected_layer')
  }, [reportProgress])

  const handleShowAllLayers = useCallback(() => {
    setOpenLayers([])
    setSelectedLayer(null)
    reportProgress('viewed_all_layers')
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

  const handleResetView = useCallback(() => {
    const camera = cameraRef.current
    const controls = controlsRef.current
    if (camera && controls) {
      camera.position.copy(aspectFitPosition(camera, DEFAULT_CAMERA_POSITION, DEFAULT_TARGET))
      controls.target.copy(DEFAULT_TARGET)
      controls.update()
    }
  }, [])

  // Hands off to the app's existing /ai-tutor route with the current
  // subject/topic as router state — the exact same navigation mechanism
  // the DSA modules (Stack, Queue, Singly Linked List, etc.) use. No new
  // page, no change to the tutor's own chat logic.
  const handleAskAITutor = useCallback(() => {
    navigate('/ai-tutor', { state: { context: { subject: 'Computer Networks', topic: 'Coaxial Cable' } } })
  }, [navigate])

  return (
    <div className="coax-viewer-wrapper">
      <div className="coax-stage">
        {onBack && (
          <button onClick={onBack} className="coax-back-btn" title="Return to Computer Networks">
            <ArrowLeft size={16} />
            <span>Back to Computer Networks</span>
          </button>
        )}

        <div ref={containerRef} className="coax-canvas-container" />

        {/* Right-side layer explorer panel */}
        <aside className={`coax-sidebar ${!isSidebarOpen ? 'collapsed' : ''}`}>
          <div className="coax-sidebar-header">
            <button
              className="coax-sidebar-toggle-btn"
              onClick={() => setIsSidebarOpen((v) => !v)}
              title={isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            >
              <BookOpen size={17} color="#d946ef" />
              {isSidebarOpen && <span>Layer Explorer</span>}
            </button>
            {isSidebarOpen && <span className="coax-sidebar-count-badge">5 layers</span>}
          </div>

          {isSidebarOpen && (
            <div className="coax-sidebar-content">
              <div className="coax-info-block">
                <div className="coax-info-heading">
                  <Info size={13} />
                  <span>About Coaxial Cable</span>
                </div>
                <p className="coax-summary">{COAX_CABLE_SUMMARY}</p>
              </div>

              <div className="coax-info-block">
                <div className="coax-info-heading">
                  <Layers size={13} />
                  <span>Layer Details</span>
                </div>
                <p className="coax-summary">
                  Select a layer below to cut away the outer layers and focus on it — or press Show All Layers to
                  reassemble the cable.
                </p>
              </div>

              <div className="coax-info-block">
                <div className="coax-info-heading">
                  <Eye size={13} />
                  <span>Current Layer</span>
                </div>
                <div className={`coax-detail-card ${selectedLayer ? 'active' : ''}`}>
                  <div className="coax-detail-eyebrow">
                    <span>{copy.eyebrow}</span>
                  </div>
                  <h3 className="coax-detail-title">{copy.title}</h3>
                  <p className="coax-detail-body">{copy.body}</p>
                </div>
              </div>
            </div>
          )}
        </aside>

        {/* Bottom controls */}
        <div className="coax-toolbar-container">
          <div className="coax-toolbar-panel">
            <button className="coax-toolbar-btn" onClick={handleResetView} title="Reset camera view">
              <RotateCcw size={15} />
              <span>Reset View</span>
            </button>

            <div className="coax-toolbar-divider" />

            <button className="coax-toolbar-btn" onClick={handleZoomIn} title="Zoom in">
              <ZoomIn size={15} />
              <span>Zoom In</span>
            </button>
            <button className="coax-toolbar-btn" onClick={handleZoomOut} title="Zoom out">
              <ZoomOut size={15} />
              <span>Zoom Out</span>
            </button>

            <div className="coax-toolbar-divider" />

            <button
              className="coax-toolbar-btn coax-ai-tutor-btn"
              onClick={handleAskAITutor}
              title="Get help from the AI Tutor on Coaxial Cable (Computer Networks)"
            >
              <Sparkles size={15} />
              <span>Ask AI Tutor</span>
            </button>
          </div>
        </div>
      </div>

      {/* Explore Layer by Layer — card row docked below the 3D stage, each
          card's thumbnail mirrors what selecting it actually opens in the
          3D model (see LayerThumbnail above). */}
      <section className="coax-cards-bar">
        <div className="coax-cards-bar-header">
          <div>
            <div className="coax-cards-bar-title">Explore Layer by Layer</div>
            <div className="coax-cards-bar-subtitle">Click any layer to cut away the outer layers and focus on it.</div>
          </div>
          <button className="coax-cards-showall-btn" onClick={handleShowAllLayers}>
            <Combine size={13} />
            <span>Show All Layers</span>
          </button>
        </div>

        <div className="coax-cards-row">
          {COAX_LAYERS.map((layer) => (
            <button
              key={layer.id}
              className={`coax-layer-card ${selectedLayer === layer.id ? 'active' : ''}`}
              onClick={() => handleSelectLayer(layer.id)}
            >
              <LayerThumbnail target={layer.id} />
              <span className="coax-layer-card-title">{layer.title}</span>
              <span className="coax-layer-card-desc">{layer.body}</span>
            </button>
          ))}
          <button className={`coax-layer-card all ${!selectedLayer ? 'active' : ''}`} onClick={handleShowAllLayers}>
            <LayerThumbnail target="all" />
            <span className="coax-layer-card-title">All Layers</span>
            <span className="coax-layer-card-desc">Show all layers together</span>
          </button>
        </div>
      </section>
    </div>
  )
}

export default CoaxialCableViewer

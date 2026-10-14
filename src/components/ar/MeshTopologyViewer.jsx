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
import {
  ArrowLeft,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Radio,
  BookOpen,
  Cable,
  Unplug,
  Network,
  Sparkles,
} from 'lucide-react'
import {
  MESH_NODES,
  TOPIC_INFO,
  getTopologyExplorerCopy,
  getEdgeInfo,
  MESH_TOPOLOGY_SUMMARY,
} from '../../data/meshTopologyData'
import { useModuleProgress } from '../../hooks/useModuleProgress'
import './MeshTopologyViewer.css'

// ---------------------------------------------------------------------
// Scene geometry — plain numbers, kept together the same way
// RingTopologyViewer/StarTopologyViewer keep their layout constants
// together, so the whole cluster can be re-tuned from one place.
// ---------------------------------------------------------------------
const NODE_SIZE = 0.36
const ORBIT_RADIUS = 3.1
const TIER_Y = 1.05 // vertical offset that turns the ring into a real 3D cluster
const CABLE_RADIUS = 0.028
const PACKET_RADIUS = 0.09

const SIGNAL_SPEED = 4.4 // units per second along one cable's arc length
const PULSE_MS = 480
const REROUTE_HIGHLIGHT_MS = 900

const DEFAULT_CAMERA_POSITION = new THREE.Vector3(0, 4.8, 9.2)
const DEFAULT_TARGET = new THREE.Vector3(0, 0, 0)

// Six nodes arranged as a triangular antiprism (three up, three down,
// staggered 60° apart) — a mesh topology's defining trait is that
// *every* node connects to every other, so a true 3D cluster (rather
// than a flat hexagon) keeps the fifteen possible cables from all
// converging on one plane and instead lets them fan out through space.
const NODES_3D = MESH_NODES.map((node, i) => {
  const tier = i % 2 // 0 = upper ring, 1 = lower ring
  const ringIndex = Math.floor(i / 2) // 0, 1, 2
  const angle = (ringIndex / 3) * Math.PI * 2 + (tier === 1 ? Math.PI / 3 : 0)
  const x = Math.cos(angle) * ORBIT_RADIUS
  const z = Math.sin(angle) * ORBIT_RADIUS
  const y = tier === 0 ? TIER_Y : -TIER_Y
  return { ...node, x, y, z, angle, tier }
})

// Every unordered pair of nodes — N(N-1)/2 = 15 links for 6 nodes. Each
// edge also carries an `isCritical` flag: the subset of links kept
// visible in Partial Mesh mode. The critical set is the six-node ring
// (each computer to its two neighbors) plus three long "backup"
// diagonals — a common hybrid mesh design that keeps most of the
// redundancy for a fraction of the cabling.
const CRITICAL_PAIR_KEYS = new Set([
  'node-a|node-b',
  'node-b|node-c',
  'node-c|node-d',
  'node-d|node-e',
  'node-e|node-f',
  'node-f|node-a',
  'node-a|node-d',
  'node-b|node-e',
  'node-c|node-f',
])
function pairKey(idA, idB) {
  return [idA, idB].sort().join('|')
}

const EDGES = []
{
  let idx = 0
  for (let i = 0; i < NODES_3D.length; i++) {
    for (let j = i + 1; j < NODES_3D.length; j++) {
      EDGES.push({
        index: idx++,
        i,
        j,
        aId: NODES_3D[i].id,
        bId: NODES_3D[j].id,
        isCritical: CRITICAL_PAIR_KEYS.has(pairKey(NODES_3D[i].id, NODES_3D[j].id)),
      })
    }
  }
}

const NODE_BASE_COLOR = 0x2a1745
const NODE_EMISSIVE = 0xa855f7
const NODE_EMISSIVE_BASE = 0.24
const NODE_EMISSIVE_SELECTED = 0.8
const NODE_EMISSIVE_PULSE = 1.6

const LINK_COLOR_DEFAULT = 0x9333ea
const LINK_COLOR_SELECTED = 0xe9d5ff
const LINK_COLOR_BROKEN = 0xef4444
const LINK_COLOR_REROUTE = 0xfbbf24

/** Small floating pill-shaped text label drawn onto a canvas texture —
 *  same technique as every other Computer Networks module, so all of
 *  them look identical at a glance. Real depth-tested sprites (not a
 *  DOM overlay) so labels correctly hide behind geometry in front. */
function makeTextSprite(text, { color = '#f5f3ff', scale = 1 } = {}) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const fontSize = 46
  ctx.font = `600 ${fontSize}px 'Segoe UI', sans-serif`
  const textWidth = ctx.measureText(text).width
  const logicalW = textWidth + 48
  const logicalH = fontSize + 32
  setupSpriteCanvas(canvas, ctx, logicalW, logicalH)

  ctx.font = `600 ${fontSize}px 'Segoe UI', sans-serif`
  ctx.fillStyle = 'rgba(23, 15, 36, 0.85)'
  ctx.strokeStyle = 'rgba(168, 85, 247, 0.6)'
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

/** Builds a gently bowed tube between two node positions instead of a
 *  straight cylinder. With fifteen links on six nodes several cables
 *  would otherwise overlap exactly (long diagonals crossing dead
 *  center) — bowing each one outward from the cluster's centroid by an
 *  amount that varies per edge keeps every cable visually distinct and
 *  clutter-free. Returns both the tube mesh and its underlying curve so
 *  a data packet can later travel smoothly along the same arc. */
function makeCableTube(fromV, toV, edgeIndex, radius, material) {
  const mid = new THREE.Vector3().addVectors(fromV, toV).multiplyScalar(0.5)
  const outward = mid.lengthSq() > 0.0001 ? mid.clone().normalize() : new THREE.Vector3(0, 1, 0)
  const bow = 0.5 + (edgeIndex % 5) * 0.14
  const control = mid.clone().addScaledVector(outward, bow)
  const curve = new THREE.QuadraticBezierCurve3(fromV.clone(), control, toV.clone())
  const geometry = new THREE.TubeGeometry(curve, 24, radius, 8, false)
  const mesh = new THREE.Mesh(geometry, material)
  return { mesh, curve }
}

/**
 * MeshTopologyViewer
 * --------------------
 * The Computer Networks module for a Mesh Topology: six computer nodes
 * arranged as a 3D antiprism cluster, connected by up to fifteen direct
 * cables (Full Mesh) or a curated redundant subset (Partial Mesh). Built
 * with the same Three.js architecture as RingTopologyViewer.jsx (scene/
 * camera/renderer/OrbitControls set up in this component, geometry math
 * kept here, pure content/copy kept in ../../data/meshTopologyData.js)
 * so every AR Lab module shares one consistent pattern.
 *
 * Interaction model:
 *  - Click a computer (in 3D or in the sidebar) to select it as the
 *    source; click a second, different computer to send data — the
 *    packet takes the direct cable if one is available, or the shortest
 *    still-available path if not.
 *  - Click a cable to inspect it; while "Simulate Link Failure" is
 *    enabled, clicking a cable instead severs (or repairs) it, and the
 *    mesh will automatically route around any severed link.
 *  - Toggle between Full Mesh (all 15 links) and Partial Mesh (the 9
 *    critical links only) at any time.
 */
export const MeshTopologyViewer = ({ onBack }) => {
  const containerRef = useRef(null)
  const sceneRef = useRef(null)
  const cameraRef = useRef(null)
  const rendererRef = useRef(null)
  const controlsRef = useRef(null)
  const rafRef = useRef(null)
  const resizeObserverRef = useRef(null)

  const nodeEntriesRef = useRef([]) // [{ mesh, node }]
  const edgeEntriesRef = useRef([]) // [{ mesh, curve, edge }]
  const packetsRef = useRef([]) // active traveling "Send Data" signal meshes
  const brokenEdgesRef = useRef(new Set()) // live source of truth for severed links
  const labelSpritesRef = useRef([])
  const rerouteTimeoutsRef = useRef([])

  const selectedTopicRef = useRef(null) // kept in sync for use inside timeouts
  const [selectedTopic, setSelectedTopic] = useState(null) // topic key | node id | 'edge-<i>' | null
  const reportProgress = useModuleProgress('mesh_topology', 'computer_networks')
  const navigate = useNavigate()
  const [sourceId, setSourceId] = useState(null)
  const [destId, setDestId] = useState(null)
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)
  const [isAnimating, setIsAnimating] = useState(false)
  const [topologyMode, setTopologyMode] = useState('full') // 'full' | 'partial'
  const [linkFailureMode, setLinkFailureMode] = useState(false)
  const [, forceRender] = useState(0) // bumped after a link's broken state changes

  const topologyModeRef = useRef(topologyMode)
  useEffect(() => {
    topologyModeRef.current = topologyMode
  }, [topologyMode])

  const visibleLinkCount = topologyMode === 'full' ? EDGES.length : EDGES.filter((e) => e.isCritical).length

  const copy = (() => {
    if (selectedTopic && selectedTopic.startsWith('edge-')) {
      const idx = Number(selectedTopic.split('-')[1])
      const edge = EDGES[idx]
      if (!edge) return getTopologyExplorerCopy(null)
      return getEdgeInfo(
        NODES_3D[edge.i],
        NODES_3D[edge.j],
        brokenEdgesRef.current.has(idx),
        edge.isCritical
      )
    }
    if (sourceId && !destId) {
      const node = NODES_3D.find((n) => n.id === sourceId)
      return {
        eyebrow: 'Source Selected',
        title: node.name,
        body: `${node.name} is armed as the source. Click another computer to send data to it through the mesh.`,
      }
    }
    return getTopologyExplorerCopy(selectedTopic)
  })()

  useEffect(() => {
    selectedTopicRef.current = selectedTopic
  }, [selectedTopic])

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
    renderer.toneMappingExposure = 1.1
    container.appendChild(renderer.domElement)
    initTextQuality(renderer)
    rendererRef.current = renderer

    const controls = new OrbitControls(camera, renderer.domElement)
    configureOrbitControls(controls, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.autoRotate = true
    controls.autoRotateSpeed = 0.5
    controls.minDistance = 3.8
    controls.maxDistance = 20
    controls.target.copy(DEFAULT_TARGET)
    controlsRef.current = controls

    // Lighting — dark purple / violet neon key lighting, distinct from
    // the magenta/marigold duotone used by the other topology modules,
    // so Mesh Topology reads as its own scene.
    scene.add(new THREE.AmbientLight(0xffffff, 0.8))
    const violetLight = new THREE.DirectionalLight(0xa855f7, 1.8)
    violetLight.position.set(6, 6, 4)
    scene.add(violetLight)
    const indigoLight = new THREE.DirectionalLight(0x6366f1, 1.1)
    indigoLight.position.set(-5, -3, -4)
    scene.add(indigoLight)

    const disposables = []
    const labelSprites = []

    // -------------------------------------------------------------
    // Links — one bowed tube per possible pair of nodes (up to 15).
    // Visibility toggles between Full Mesh and Partial Mesh; hidden
    // tubes are also automatically skipped by the raycaster.
    // -------------------------------------------------------------
    edgeEntriesRef.current = EDGES.map((edge) => {
      const from = NODES_3D[edge.i]
      const to = NODES_3D[edge.j]
      const material = new THREE.MeshStandardMaterial({
        color: LINK_COLOR_DEFAULT,
        transparent: true,
        opacity: 0.38,
        metalness: 0.25,
        roughness: 0.45,
        emissive: 0x000000,
        emissiveIntensity: 0,
      })
      const { mesh, curve } = makeCableTube(
        new THREE.Vector3(from.x, from.y, from.z),
        new THREE.Vector3(to.x, to.y, to.z),
        edge.index,
        CABLE_RADIUS,
        material
      )
      mesh.userData.edgeIndex = edge.index
      mesh.visible = edge.isCritical || topologyModeRef.current === 'full'
      scene.add(mesh)
      disposables.push(mesh.geometry, material)
      return { mesh, curve, edge }
    })

    // -------------------------------------------------------------
    // Nodes — six computers around the 3D cluster, each with a
    // floating pill-shaped name label anchored above it in 3D space.
    // -------------------------------------------------------------
    const nodeGeometry = new THREE.BoxGeometry(NODE_SIZE, NODE_SIZE, NODE_SIZE)
    const nodeEdgesGeometry = new THREE.EdgesGeometry(nodeGeometry)
    disposables.push(nodeGeometry, nodeEdgesGeometry)

    nodeEntriesRef.current = NODES_3D.map((node) => {
      const material = new THREE.MeshStandardMaterial({
        color: NODE_BASE_COLOR,
        metalness: 0.35,
        roughness: 0.4,
        emissive: NODE_EMISSIVE,
        emissiveIntensity: NODE_EMISSIVE_BASE,
      })
      const mesh = new THREE.Mesh(nodeGeometry, material)
      mesh.position.set(node.x, node.y, node.z)
      mesh.userData.nodeId = node.id

      const edgesLines = new THREE.LineSegments(
        nodeEdgesGeometry,
        new THREE.LineBasicMaterial({ color: 0xe9d5ff, transparent: true, opacity: 0.35 })
      )
      mesh.add(edgesLines)
      scene.add(mesh)
      disposables.push(material)

      const label = makeTextSprite(node.name, { scale: 0.85 })
      label.position.set(node.x, node.y + 0.55, node.z)
      scene.add(label)
      labelSprites.push(label)

      return { mesh, node }
    })

    labelSpritesRef.current = labelSprites

    // -------------------------------------------------------------
    // Click-to-select (movement-threshold click, not drag-to-orbit) —
    // hits either a node (select as source/destination) or a cable
    // (inspect, or sever/repair in Simulate Link Failure mode), same
    // raycaster pattern as every other AR Lab module.
    // -------------------------------------------------------------
    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    let downX = 0
    let downY = 0

    const selectableMeshes = () => [
      ...nodeEntriesRef.current.map((e) => e.mesh),
      ...edgeEntriesRef.current.map((e) => e.mesh),
    ]

    const handlePointerDown = (e) => {
      if (!e.isPrimary) return
      downX = e.clientX
      downY = e.clientY
    }
    const handlePointerUp = (e) => {
      if (!e.isPrimary) return
      if (Math.abs(e.clientX - downX) > 4 || Math.abs(e.clientY - downY) > 4) return
      const rect = renderer.domElement.getBoundingClientRect()
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointer, camera)
      const hits = raycaster.intersectObjects(selectableMeshes(), false)
      if (hits.length === 0) return
      const obj = hits[0].object
      if (obj.userData.nodeId) {
        handleNodeClickRef.current?.(obj.userData.nodeId)
      } else if (obj.userData.edgeIndex !== undefined) {
        handleEdgeClickRef.current?.(obj.userData.edgeIndex)
      }
    }
    renderer.domElement.addEventListener('pointerdown', handlePointerDown)
    renderer.domElement.addEventListener('pointerup', handlePointerUp)

    const handleResize = () => {
      if (!container || !renderer || !camera) return
      const w = container.clientWidth
      const h = container.clientHeight
      if (w === 0 || h === 0) return
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setPixelRatio(getPixelRatio())
      fitCameraToAspect(camera, controls)
      updateSafeViewOffset(camera, container, true)
      renderer.setSize(w, h)
    }
    resizeObserverRef.current = new ResizeObserver(handleResize)
    resizeObserverRef.current.observe(container)

    // -------------------------------------------------------------
    // Animation loop — drives OrbitControls damping/autoRotate, the
    // render, and (when active) every in-flight Send Data packet.
    // -------------------------------------------------------------
    const animate = () => {
      rafRef.current = requestAnimationFrame(animate)
      updateSafeViewOffset(camera, container)
      controls.update()
      stepPacketsRef.current?.()
      renderer.render(scene, camera)
    }
    animate()

    return () => {
      cancelAnimationFrame(rafRef.current)
      resizeObserverRef.current?.disconnect()
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown)
      renderer.domElement.removeEventListener('pointerup', handlePointerUp)
      controls.dispose()

      rerouteTimeoutsRef.current.forEach((t) => clearTimeout(t))
      rerouteTimeoutsRef.current = []

      packetsRef.current.forEach((p) => {
        scene.remove(p.mesh)
        p.mesh.geometry.dispose()
        p.mesh.material.dispose()
      })
      packetsRef.current = []

      labelSpritesRef.current.forEach((sprite) => {
        sprite.material.map?.dispose()
        sprite.material.dispose()
      })
      labelSpritesRef.current = []

      disposables.forEach((d) => d.dispose())

      renderer.dispose()
      if (renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---------------------------------------------------------------------
  // Topology mode — show/hide the non-critical cables. Hidden tubes are
  // skipped by the raycaster automatically (Object3D.visible), so no
  // extra bookkeeping is needed for click handling.
  // ---------------------------------------------------------------------
  useEffect(() => {
    edgeEntriesRef.current.forEach(({ mesh, edge }) => {
      mesh.visible = topologyMode === 'full' || edge.isCritical
    })
  }, [topologyMode])

  // ---------------------------------------------------------------------
  // Re-apply selection/broken-link highlighting whenever the selection
  // changes — same "recompute visual state from source of truth"
  // approach as RingTopologyViewer/StarTopologyViewer.
  // ---------------------------------------------------------------------
  useEffect(() => {
    nodeEntriesRef.current.forEach(({ mesh, node }) => {
      const isSelected = selectedTopic === node.id || sourceId === node.id || destId === node.id
      mesh.material.emissiveIntensity = isSelected ? NODE_EMISSIVE_SELECTED : NODE_EMISSIVE_BASE
    })
    edgeEntriesRef.current.forEach(({ mesh, edge }) => {
      const isBroken = brokenEdgesRef.current.has(edge.index)
      const isSelected = selectedTopic === `edge-${edge.index}`
      mesh.material.color.set(isBroken ? LINK_COLOR_BROKEN : isSelected ? LINK_COLOR_SELECTED : LINK_COLOR_DEFAULT)
      mesh.material.opacity = isBroken ? 0.85 : isSelected ? 0.85 : 0.38
      mesh.material.emissiveIntensity = isSelected && !isBroken ? 0.45 : 0
    })
  }, [selectedTopic, sourceId, destId])

  // ---------------------------------------------------------------------
  // Adjacency + shortest path — only edges that are visible under the
  // current topology mode AND not severed count as "available". Plain
  // breadth-first search is more than enough for six nodes.
  // ---------------------------------------------------------------------
  const buildAdjacency = useCallback(() => {
    const adj = Array.from({ length: NODES_3D.length }, () => [])
    EDGES.forEach((edge) => {
      const visible = topologyModeRef.current === 'full' || edge.isCritical
      if (!visible) return
      if (brokenEdgesRef.current.has(edge.index)) return
      adj[edge.i].push({ to: edge.j, edgeIndex: edge.index })
      adj[edge.j].push({ to: edge.i, edgeIndex: edge.index })
    })
    return adj
  }, [])

  const findPath = useCallback(
    (srcIdx, dstIdx) => {
      if (srcIdx === dstIdx) return null
      const adj = buildAdjacency()
      const visited = new Array(NODES_3D.length).fill(false)
      const prev = new Array(NODES_3D.length).fill(null)
      const queue = [srcIdx]
      visited[srcIdx] = true
      while (queue.length) {
        const cur = queue.shift()
        if (cur === dstIdx) break
        adj[cur].forEach(({ to, edgeIndex }) => {
          if (!visited[to]) {
            visited[to] = true
            prev[to] = { node: cur, edgeIndex }
            queue.push(to)
          }
        })
      }
      if (!visited[dstIdx]) return null
      const hops = []
      let cur = dstIdx
      while (cur !== srcIdx) {
        const p = prev[cur]
        hops.unshift({ edgeIndex: p.edgeIndex, fromIdx: p.node, toIdx: cur })
        cur = p.node
      }
      return hops
    },
    [buildAdjacency]
  )

  // ---------------------------------------------------------------------
  // Send Data packets — advanced once per animation frame from
  // stepPackets(), kept as a plain ref array (not React state) so packet
  // motion never triggers a re-render. Each packet travels smoothly
  // along its cable's bowed arc via curve.getPointAt(t) rather than a
  // straight lerp, so it visibly follows the same curved tube.
  // ---------------------------------------------------------------------
  const pulseNode = useCallback((nodeId) => {
    const entry = nodeEntriesRef.current.find((e) => e.node.id === nodeId)
    if (!entry) return
    entry.mesh.material.emissiveIntensity = NODE_EMISSIVE_PULSE
    setTimeout(() => {
      const stillSelected =
        selectedTopicRef.current === nodeId
      entry.mesh.material.emissiveIntensity = stillSelected ? NODE_EMISSIVE_SELECTED : NODE_EMISSIVE_BASE
    }, PULSE_MS)
  }, [])

  const flashBrokenLink = useCallback((edgeIndex) => {
    const entry = edgeEntriesRef.current.find((e) => e.edge.index === edgeIndex)
    if (!entry) return
    let flashes = 0
    const flashInterval = setInterval(() => {
      entry.mesh.material.emissiveIntensity = entry.mesh.material.emissiveIntensity > 0 ? 0 : 0.9
      entry.mesh.material.color.set(LINK_COLOR_BROKEN)
      flashes += 1
      if (flashes >= 6) {
        clearInterval(flashInterval)
        entry.mesh.material.emissiveIntensity = 0
      }
    }, 120)
  }, [])

  // Briefly glows every cable on a re-route path amber, so choosing an
  // alternate route reads as a deliberate "recalculation" rather than
  // an instant, invisible decision.
  const highlightReroutePath = useCallback((hops) => {
    hops.forEach(({ edgeIndex }) => {
      const entry = edgeEntriesRef.current.find((e) => e.edge.index === edgeIndex)
      if (!entry || brokenEdgesRef.current.has(edgeIndex)) return
      entry.mesh.material.color.set(LINK_COLOR_REROUTE)
      entry.mesh.material.emissiveIntensity = 0.6
    })
    const timeout = setTimeout(() => {
      hops.forEach(({ edgeIndex }) => {
        const entry = edgeEntriesRef.current.find((e) => e.edge.index === edgeIndex)
        if (!entry || brokenEdgesRef.current.has(edgeIndex)) return
        const isSelected = selectedTopicRef.current === `edge-${edgeIndex}`
        entry.mesh.material.color.set(isSelected ? LINK_COLOR_SELECTED : LINK_COLOR_DEFAULT)
        entry.mesh.material.emissiveIntensity = isSelected ? 0.45 : 0
      })
    }, REROUTE_HIGHLIGHT_MS)
    rerouteTimeoutsRef.current.push(timeout)
  }, [])

  const spawnHopPacket = useCallback((hops, hopIdx) => {
    const scene = sceneRef.current
    const hop = hops[hopIdx]
    const edgeEntry = edgeEntriesRef.current.find((e) => e.edge.index === hop.edgeIndex)
    if (!scene || !edgeEntry) {
      setIsAnimating(false)
      return
    }
    const forward = hop.fromIdx === edgeEntry.edge.i
    const geometry = new THREE.SphereGeometry(PACKET_RADIUS, 16, 16)
    const material = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 2,
    })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.copy(edgeEntry.curve.getPointAt(forward ? 0 : 1))
    scene.add(mesh)
    packetsRef.current.push({
      mesh,
      curve: edgeEntry.curve,
      forward,
      spawnedAt: performance.now(),
      hops,
      hopIdx,
    })
  }, [])

  const stepPackets = useCallback(() => {
    const scene = sceneRef.current
    if (!scene || packetsRef.current.length === 0) return

    const now = performance.now()
    const remaining = []

    packetsRef.current.forEach((packet) => {
      const distance = packet.curve.getLength()
      const durationMs = (distance / SIGNAL_SPEED) * 1000
      const t = Math.min(1, (now - packet.spawnedAt) / Math.max(durationMs, 1))
      const curveT = packet.forward ? t : 1 - t
      packet.mesh.position.copy(packet.curve.getPointAt(curveT))

      if (t >= 1) {
        scene.remove(packet.mesh)
        packet.mesh.geometry.dispose()
        packet.mesh.material.dispose()

        const hop = packet.hops[packet.hopIdx]
        const arrivedNodeId = NODES_3D[hop.toIdx].id
        pulseNode(arrivedNodeId)

        if (packet.hopIdx + 1 >= packet.hops.length) {
          // Reached the final destination — success.
          setIsAnimating(false)
          setSourceId(null)
          setDestId(null)
        } else {
          spawnHopPacket(packet.hops, packet.hopIdx + 1)
        }
        return
      }
      remaining.push(packet)
    })

    packetsRef.current = remaining
  }, [pulseNode, spawnHopPacket])

  // stepPackets is called from inside the mount-once animation loop, so
  // it's kept in a ref and refreshed here rather than being a dependency
  // of that effect.
  const stepPacketsRef = useRef(stepPackets)
  useEffect(() => {
    stepPacketsRef.current = stepPackets
  }, [stepPackets])

  const sendData = useCallback(
    (srcId, dstId) => {
      const srcIdx = NODES_3D.findIndex((n) => n.id === srcId)
      const dstIdx = NODES_3D.findIndex((n) => n.id === dstId)
      if (srcIdx === -1 || dstIdx === -1 || srcIdx === dstIdx) return

      const directEdge = EDGES.find(
        (e) => (e.i === srcIdx && e.j === dstIdx) || (e.i === dstIdx && e.j === srcIdx)
      )
      const directAvailable =
        directEdge &&
        (topologyModeRef.current === 'full' || directEdge.isCritical) &&
        !brokenEdgesRef.current.has(directEdge.index)

      const hops = findPath(srcIdx, dstIdx)
      if (!hops) {
        // No path exists at all under the current mode/broken links —
        // demonstrate the failure rather than silently doing nothing.
        if (directEdge) flashBrokenLink(directEdge.index)
        setSourceId(null)
        setDestId(null)
        return
      }

      setIsAnimating(true)
      if (!directAvailable) {
        // The primary direct route is down (or hidden in Partial Mesh) —
        // flash it if it exists, then visually highlight the self-healing
        // alternate route before the packet takes it.
        if (directEdge) flashBrokenLink(directEdge.index)
        highlightReroutePath(hops)
      }
      spawnHopPacket(hops, 0)
    },
    [findPath, flashBrokenLink, highlightReroutePath, spawnHopPacket]
  )

  // Trigger the actual send once both a source and a (different)
  // destination are selected — same auto-fire pattern as
  // RingTopologyViewer.
  useEffect(() => {
    if (sourceId && destId && !isAnimating) {
      sendData(sourceId, destId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceId, destId])

  // ---------------------------------------------------------------------
  // Selection handlers — shared by 3D raycaster clicks and the sidebar
  // controls, so both stay perfectly in sync.
  // ---------------------------------------------------------------------
  const handleNodeClick = useCallback(
    (nodeId) => {
      if (isAnimating) return
      setSelectedTopic(nodeId)
      setSourceId((prevSource) => {
        if (!prevSource) return nodeId
        if (prevSource === nodeId) {
          setDestId(null)
          return null
        }
        setDestId(nodeId)
        return prevSource
      })
      reportProgress('selected_node')
    },
    [isAnimating, reportProgress]
  )

  const handleEdgeClick = useCallback(
    (edgeIndex) => {
      setSelectedTopic(`edge-${edgeIndex}`)
      if (!linkFailureMode) return
      const broken = brokenEdgesRef.current
      if (broken.has(edgeIndex)) {
        broken.delete(edgeIndex)
      } else {
        broken.add(edgeIndex)
      }
      forceRender((v) => v + 1)
      reportProgress('interacted_link')
    },
    [linkFailureMode, reportProgress]
  )

  // Raycaster callbacks above are set up once on mount, before these
  // handlers exist with their latest closures — routed through refs so
  // the click handling always calls the current version.
  const handleNodeClickRef = useRef(handleNodeClick)
  const handleEdgeClickRef = useRef(handleEdgeClick)
  useEffect(() => {
    handleNodeClickRef.current = handleNodeClick
  }, [handleNodeClick])
  useEffect(() => {
    handleEdgeClickRef.current = handleEdgeClick
  }, [handleEdgeClick])

  const handleSelectTopic = useCallback(
    (key) => {
      if (isAnimating) return
      setSelectedTopic((current) => (current === key ? null : key))
      reportProgress('selected_node')
    },
    [isAnimating, reportProgress]
  )

  const handleSendDataClick = useCallback(() => {
    if (!sourceId || !destId || isAnimating) return
    sendData(sourceId, destId)
    reportProgress('sent_data')
  }, [sourceId, destId, isAnimating, sendData, reportProgress])

  const handleToggleLinkFailureMode = useCallback(() => {
    setLinkFailureMode((v) => !v)
  }, [])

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
    const camera = cameraRef.current
    const controls = controlsRef.current
    if (camera && controls) {
      camera.position.copy(aspectFitPosition(camera, DEFAULT_CAMERA_POSITION, DEFAULT_TARGET))
      controls.target.copy(DEFAULT_TARGET)
      controls.update()
    }
    brokenEdgesRef.current.clear()
    rerouteTimeoutsRef.current.forEach((t) => clearTimeout(t))
    rerouteTimeoutsRef.current = []
    setSelectedTopic(null)
    setSourceId(null)
    setDestId(null)
    forceRender((v) => v + 1)
  }, [])

  // Hands off to the app's existing /ai-tutor route with the current
  // subject/topic as router state — the exact same navigation mechanism
  // the DSA modules (Stack, Queue, Singly Linked List, etc.) use. No new
  // page, no change to the tutor's own chat logic.
  const handleAskAITutor = useCallback(() => {
    navigate('/ai-tutor', { state: { context: { subject: 'Computer Networks', topic: 'Mesh Topology' } } })
  }, [navigate])

  return (
    <div className="mesh-viewer-wrapper">
      {onBack && (
        <button onClick={onBack} className="mesh-back-btn" title="Return to Computer Networks">
          <ArrowLeft size={16} />
          <span>Back to Computer Networks</span>
        </button>
      )}

      <div ref={containerRef} className="mesh-canvas-container" />

      {/* Right-side explorer panel */}
      <aside className={`mesh-sidebar ${!isSidebarOpen ? 'collapsed' : ''}`}>
        <div className="mesh-sidebar-header">
          <button
            className="mesh-sidebar-toggle-btn"
            onClick={() => setIsSidebarOpen((v) => !v)}
            title={isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          >
            <BookOpen size={17} color="#a855f7" />
            {isSidebarOpen && <span>Topology Explorer</span>}
          </button>
          {isSidebarOpen && (
            <div className="mesh-header-badges">
              <span className="mesh-sidebar-count-badge">6 nodes</span>
              <span className="mesh-sidebar-mode-badge">
                {topologyMode === 'full' ? 'Full Mesh' : 'Partial Mesh'}
              </span>
            </div>
          )}
        </div>

        {isSidebarOpen && (
          <div className="mesh-sidebar-content">
            <p className="mesh-summary">{MESH_TOPOLOGY_SUMMARY}</p>

            <div className={`mesh-detail-card ${selectedTopic || sourceId ? 'active' : ''}`}>
              <div className="mesh-detail-eyebrow">
                <Cable size={12} />
                <span>{copy.eyebrow}</span>
              </div>
              <h3 className="mesh-detail-title">{copy.title}</h3>
              <p className="mesh-detail-body">{copy.body}</p>
            </div>

            <div className="mesh-dimension-section">
              <div className="mesh-dimension-section-title">Learn About</div>
              <div className="mesh-pill-row">
                {Object.keys(TOPIC_INFO).map((key) => (
                  <button
                    key={key}
                    className={`mesh-pill ${selectedTopic === key ? 'active' : ''}`}
                    onClick={() => handleSelectTopic(key)}
                  >
                    {TOPIC_INFO[key].title}
                  </button>
                ))}
              </div>
            </div>

            <div className="mesh-dimension-section">
              <div className="mesh-dimension-section-title">Select a Computer</div>
              <div className="mesh-pill-row compact">
                {NODES_3D.map((node) => (
                  <button
                    key={node.id}
                    className={`mesh-pill ${sourceId === node.id || destId === node.id ? 'active' : ''}`}
                    onClick={() => handleNodeClick(node.id)}
                  >
                    {node.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="mesh-dimension-section">
              <div className="mesh-dimension-section-title">
                <Network size={11} style={{ marginRight: 4, verticalAlign: -1 }} />
                Topology Mode
              </div>
              <div className="mesh-mode-toggle">
                <button
                  className={`mesh-mode-btn ${topologyMode === 'full' ? 'active' : ''}`}
                  onClick={() => setTopologyMode('full')}
                >
                  Full Mesh
                </button>
                <button
                  className={`mesh-mode-btn ${topologyMode === 'partial' ? 'active' : ''}`}
                  onClick={() => setTopologyMode('partial')}
                >
                  Partial Mesh
                </button>
              </div>
              <p className="mesh-mode-caption">
                {visibleLinkCount} of {EDGES.length} possible links shown
              </p>
            </div>
          </div>
        )}
      </aside>

      {/* Bottom controls */}
      <div className="mesh-toolbar-container">
        <div className="mesh-toolbar-panel">
          <button className="mesh-toolbar-btn" onClick={handleReset} title="Reset camera and selection">
            <RotateCcw size={15} />
            <span>Reset</span>
          </button>

          <div className="mesh-toolbar-divider" />

          <button className="mesh-toolbar-btn" onClick={handleZoomIn} title="Zoom in">
            <ZoomIn size={15} />
            <span>Zoom In</span>
          </button>
          <button className="mesh-toolbar-btn" onClick={handleZoomOut} title="Zoom out">
            <ZoomOut size={15} />
            <span>Zoom Out</span>
          </button>

          <div className="mesh-toolbar-divider" />

          <button
            className={`mesh-toolbar-btn ${isAnimating ? 'active' : ''}`}
            onClick={handleSendDataClick}
            disabled={!sourceId || !destId || isAnimating}
            title={!sourceId || !destId ? 'Select a source and destination computer first' : 'Send data through the mesh'}
          >
            <Radio size={15} />
            <span>Send Data</span>
          </button>

          <button
            className={`mesh-toolbar-btn ${linkFailureMode ? 'active danger' : ''}`}
            onClick={handleToggleLinkFailureMode}
            title="Toggle: click any cable to sever or repair it"
          >
            <Unplug size={15} />
            <span>Simulate Link Failure</span>
          </button>

          <div className="mesh-toolbar-divider" />

          <button
            className="mesh-toolbar-btn mesh-ai-tutor-btn"
            onClick={handleAskAITutor}
            title="Get help from the AI Tutor on Mesh Topology (Computer Networks)"
          >
            <Sparkles size={15} />
            <span>Ask AI Tutor</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export default MeshTopologyViewer

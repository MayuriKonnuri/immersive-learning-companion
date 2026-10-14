import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react'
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
  ShieldAlert,
  AlertTriangle,
  Sparkles,
} from 'lucide-react'
import {
  HYBRID_MODES,
  HYBRID_MODE_LABEL,
  CLUSTER_A_NODES,
  CLUSTER_A_HUB,
  getClusterBNodes,
  TOPIC_INFO,
  SUBNET_INFO,
  getTopologyExplorerCopy,
  getBackboneInfo,
  getRingEdgeInfo,
  HYBRID_TOPOLOGY_SUMMARY,
} from '../../data/hybridTopologyData'
import { useModuleProgress } from '../../hooks/useModuleProgress'
import './HybridTopologyViewer.css'

// ---------------------------------------------------------------------
// Scene geometry — plain numbers, kept together the same way every other
// AR Lab topology module keeps its layout constants together, so the
// whole scene can be re-tuned from one place.
// ---------------------------------------------------------------------
const CLUSTER_A_CENTER = new THREE.Vector3(-4.6, 0, 0)
const CLUSTER_B_CENTER = new THREE.Vector3(4.6, 0, 0)

const HUB_RADIUS = 0.42
const NODE_SIZE = 0.34
const CLUSTER_ORBIT_RADIUS = 1.9
const CABLE_RADIUS = 0.035
const RING_CABLE_RADIUS = 0.042
const BACKBONE_RADIUS = 0.09
const PACKET_RADIUS = 0.09
const BUS_RAIL_HALF_LENGTH = 2.5
const BUS_RAIL_Y = 0.55

const SIGNAL_SPEED = 4.2 // world units per second, per hop/segment
const PULSE_MS = 480

const DEFAULT_CAMERA_POSITION = new THREE.Vector3(0, 5.4, 12.5)
const DEFAULT_TARGET = new THREE.Vector3(0, 0, 0)

const NODE_BASE_COLOR = 0x2a1745
const NODE_EMISSIVE = 0xd946ef
const NODE_EMISSIVE_BASE = 0.22
const NODE_EMISSIVE_SELECTED = 0.75
const NODE_EMISSIVE_PULSE = 1.5

const LINK_COLOR_DEFAULT = 0xffffff
const LINK_COLOR_SELECTED = 0xf0abfc
const LINK_COLOR_BROKEN = 0xef4444
const BACKBONE_COLOR = 0xa21caf
const BACKBONE_EMISSIVE = 0xf0abfc

/** Builds a thin cylinder connecting two arbitrary 3D points — used for
 *  every internal cluster link (spokes, ring hops, bus drops). */
function makeConnector(from, to, radius, material) {
  const direction = new THREE.Vector3().subVectors(to, from)
  const length = Math.max(direction.length(), 0.001)
  const geometry = new THREE.CylinderGeometry(radius, radius, length, 8)
  const mesh = new THREE.Mesh(geometry, material)
  const mid = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5)
  mesh.position.copy(mid)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize())
  return mesh
}

/** Small floating pill-shaped text label drawn onto a canvas texture —
 *  same technique as every other AR Lab topology module, so every
 *  Computer Networks module looks identical at a glance. */
function makeTextSprite(text, { color = '#fdf4ff', scale = 1 } = {}) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const fontSize = 44
  ctx.font = `600 ${fontSize}px 'Segoe UI', sans-serif`
  const textWidth = ctx.measureText(text).width
  const logicalW = textWidth + 48
  const logicalH = fontSize + 32
  setupSpriteCanvas(canvas, ctx, logicalW, logicalH)

  ctx.font = `600 ${fontSize}px 'Segoe UI', sans-serif`
  ctx.fillStyle = 'rgba(23, 15, 36, 0.85)'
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
  const height = 0.4 * scale
  sprite.scale.set(height * aspect, height, 1)
  return sprite
}

/** Builds the 3D layout for the current hybrid mode. Cluster A never
 *  changes; Cluster B's shape depends on `mode`. Kept as a pure function
 *  (no THREE objects, just positions) so it can be recomputed whenever
 *  the mode toggles without touching the renderer directly. */
function buildLayout(mode) {
  const clusterANodes = CLUSTER_A_NODES.map((node, i) => {
    const angle = (i / CLUSTER_A_NODES.length) * Math.PI * 2
    return {
      ...node,
      cluster: 'A',
      position: new THREE.Vector3(
        CLUSTER_A_CENTER.x + Math.cos(angle) * CLUSTER_ORBIT_RADIUS,
        0,
        CLUSTER_A_CENTER.z + Math.sin(angle) * CLUSTER_ORBIT_RADIUS
      ),
    }
  })
  const hub = { ...CLUSTER_A_HUB, cluster: 'A', isHub: true, position: CLUSTER_A_CENTER.clone() }

  const bNodesRaw = getClusterBNodes(mode)
  let clusterBNodes
  let ringEdges = []
  let busRail = null

  if (mode === HYBRID_MODES.STAR_BUS) {
    const n = bNodesRaw.length
    clusterBNodes = bNodesRaw.map((node, i) => {
      const t = n > 1 ? i / (n - 1) : 0.5
      const z = THREE.MathUtils.lerp(-BUS_RAIL_HALF_LENGTH + 0.6, BUS_RAIL_HALF_LENGTH - 0.6, t)
      return {
        ...node,
        cluster: 'B',
        position: new THREE.Vector3(CLUSTER_B_CENTER.x, 0, CLUSTER_B_CENTER.z + z),
        railTap: new THREE.Vector3(CLUSTER_B_CENTER.x, BUS_RAIL_Y, CLUSTER_B_CENTER.z + z),
      }
    })
    busRail = {
      start: new THREE.Vector3(CLUSTER_B_CENTER.x, BUS_RAIL_Y, CLUSTER_B_CENTER.z - BUS_RAIL_HALF_LENGTH),
      end: new THREE.Vector3(CLUSTER_B_CENTER.x, BUS_RAIL_Y, CLUSTER_B_CENTER.z + BUS_RAIL_HALF_LENGTH),
    }
  } else {
    clusterBNodes = bNodesRaw.map((node, i) => {
      const angle = (i / bNodesRaw.length) * Math.PI * 2
      return {
        ...node,
        cluster: 'B',
        position: new THREE.Vector3(
          CLUSTER_B_CENTER.x + Math.cos(angle) * CLUSTER_ORBIT_RADIUS,
          0,
          CLUSTER_B_CENTER.z + Math.sin(angle) * CLUSTER_ORBIT_RADIUS
        ),
      }
    })
    ringEdges = clusterBNodes.map((_, i) => ({
      index: i,
      fromIdx: i,
      toIdx: (i + 1) % clusterBNodes.length,
    }))
  }

  // The gateway is always index 0 on the Cluster B side — the node the
  // backbone bridge lands on.
  const gateway = clusterBNodes[0]

  return { clusterANodes, hub, clusterBNodes, ringEdges, busRail, gateway }
}

/**
 * HybridTopologyViewer
 * ----------------------
 * The Computer Networks module for a Hybrid Topology: Cluster A (a Star)
 * permanently bridged to Cluster B, whose internal shape toggles between
 * a Ring and a Bus via the "Hybrid Combination" control. A single
 * backbone cable — elevated on a slight arc above the ground plane — is
 * the only path between the two clusters.
 *
 * Built with the same Three.js architecture as StarTopologyViewer.jsx /
 * RingTopologyViewer.jsx (scene/camera/renderer/OrbitControls set up in
 * this component, geometry math kept here, pure content/copy kept in
 * ../../data/hybridTopologyData.js) so this module looks and feels
 * identical to every other AR Lab Computer Networks module.
 *
 * Interaction model:
 *  - Click a client, hub, or the backbone (in 3D or via the sidebar) to
 *    select it as the source; click a second, different node to arm it
 *    as the destination.
 *  - Selecting two nodes in the *same* cluster auto-demonstrates local
 *    routing. Selecting one node in each cluster arms a cross-cluster
 *    send — click "Send Cross-Cluster Data" to fire it.
 *  - Toggle "Simulate Link Failure", then click a ring link or the
 *    backbone bridge to sever it (click again to repair). A severed
 *    ring link reroutes the other way around the loop; a severed
 *    backbone isolates the two clusters from each other while each
 *    keeps running internally.
 */
export const HybridTopologyViewer = ({ onBack }) => {
  const containerRef = useRef(null)
  const sceneRef = useRef(null)
  const cameraRef = useRef(null)
  const rendererRef = useRef(null)
  const controlsRef = useRef(null)
  const rafRef = useRef(null)
  const resizeObserverRef = useRef(null)
  const cameraTweenRef = useRef(null) // { fromTarget, toTarget, fromPos, toPos, start, duration }

  const nodeEntriesRef = useRef([]) // [{ mesh, connector?, node }]
  const ringEdgeEntriesRef = useRef([]) // [{ mesh, edge }] (ring mode only)
  const backboneMeshRef = useRef(null)
  const backboneCurveRef = useRef(null)
  const packetsRef = useRef([]) // active traveling packets: { mesh, path:[Vector3], pulses:[id|null], segIdx, segStart }
  const brokenRingEdgesRef = useRef(new Set())
  const labelSpritesRef = useRef([])
  const selectedTopicRef = useRef(null)

  const [hybridMode, setHybridMode] = useState(HYBRID_MODES.STAR_RING)
  const [selectedTopic, setSelectedTopic] = useState(null)
  const reportProgress = useModuleProgress('hybrid_topology', 'computer_networks')
  const navigate = useNavigate()
  const [sourceId, setSourceId] = useState(null)
  const [destId, setDestId] = useState(null)
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)
  const [isAnimating, setIsAnimating] = useState(false)
  const [linkFailureModeOn, setLinkFailureModeOn] = useState(false)
  const [backboneDown, setBackboneDown] = useState(false)
  const [, forceRender] = useState(0) // bumped after broken-link state changes

  const layout = useMemo(() => buildLayout(hybridMode), [hybridMode])
  const allNodes = useMemo(
    () => [layout.hub, ...layout.clusterANodes, ...layout.clusterBNodes],
    [layout]
  )
  const nodeCount = allNodes.length

  const findNode = useCallback((id) => allNodes.find((n) => n.id === id) || null, [allNodes])
  const sourceNode = findNode(sourceId)
  const destNode = findNode(destId)

  const isCrossClusterArmed = !!(sourceNode && destNode && sourceNode.cluster !== destNode.cluster)

  const copy = (() => {
    if (selectedTopic === 'backbone') return getBackboneInfo(backboneDown)
    if (selectedTopic && selectedTopic.startsWith('ring-edge-')) {
      const idx = Number(selectedTopic.split('-')[2])
      const edge = layout.ringEdges[idx]
      if (edge) {
        return getRingEdgeInfo(
          layout.clusterBNodes[edge.fromIdx],
          layout.clusterBNodes[edge.toIdx],
          brokenRingEdgesRef.current.has(idx)
        )
      }
    }
    if (sourceId && !destId) {
      const node = findNode(sourceId)
      if (node) {
        return {
          eyebrow: 'Source Selected',
          title: node.name,
          body: `${node.name} is armed as the source. Select another node \u2014 in this cluster to see local routing, or in the other cluster to arm a cross-cluster send.`,
        }
      }
    }
    return getTopologyExplorerCopy(selectedTopic, hybridMode)
  })()

  useEffect(() => {
    selectedTopicRef.current = selectedTopic
  }, [selectedTopic])

  // ---------------------------------------------------------------------
  // Scene setup — (re)runs whenever the hybrid mode toggles, since
  // Cluster B's entire shape changes between Ring and Bus. Full
  // teardown/rebuild, same pattern every other module uses for its
  // mount-once effect, just re-triggered on `hybridMode` here.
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
    controls.autoRotateSpeed = 0.45
    controls.minDistance = 4
    controls.maxDistance = 26
    controls.target.copy(DEFAULT_TARGET)
    controlsRef.current = controls

    scene.add(new THREE.AmbientLight(0xffffff, 0.85))
    const magentaLight = new THREE.DirectionalLight(0xd946ef, 1.7)
    magentaLight.position.set(6, 6, 4)
    scene.add(magentaLight)
    const marigoldLight = new THREE.DirectionalLight(0xf59e0b, 1.0)
    marigoldLight.position.set(-5, -3, -4)
    scene.add(marigoldLight)

    const disposables = []
    const labelSprites = []
    const nodeEntries = []

    // -------------------------------------------------------------
    // Cluster A — Star: central hub + 4 clients, each on its own spoke.
    // -------------------------------------------------------------
    const hubGeometry = new THREE.SphereGeometry(HUB_RADIUS, 32, 32)
    const hubMaterial = new THREE.MeshStandardMaterial({
      color: 0xa21caf,
      metalness: 0.75,
      roughness: 0.2,
      emissive: 0x4c0519,
      emissiveIntensity: 0.4,
    })
    const hubMesh = new THREE.Mesh(hubGeometry, hubMaterial)
    hubMesh.position.copy(layout.hub.position)
    hubMesh.userData.nodeId = layout.hub.id
    scene.add(hubMesh)
    disposables.push(hubGeometry, hubMaterial)

    const hubEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(HUB_RADIUS * 1.18, 0)),
      new THREE.LineBasicMaterial({ color: 0xf0abfc, transparent: true, opacity: 0.35 })
    )
    hubMesh.add(hubEdges)
    disposables.push(hubEdges.geometry, hubEdges.material)

    const hubLabel = makeTextSprite('Core Switch / Bridge')
    hubLabel.position.set(layout.hub.position.x, HUB_RADIUS + 0.55, layout.hub.position.z)
    scene.add(hubLabel)
    labelSprites.push(hubLabel)

    const clusterLabelA = makeTextSprite('Star Cluster A', { color: '#fef08a', scale: 1.15 })
    clusterLabelA.position.set(CLUSTER_A_CENTER.x, 2.7, CLUSTER_A_CENTER.z)
    scene.add(clusterLabelA)
    labelSprites.push(clusterLabelA)

    nodeEntries.push({ mesh: hubMesh, node: layout.hub })

    const nodeGeometry = new THREE.BoxGeometry(NODE_SIZE, NODE_SIZE, NODE_SIZE)
    const nodeEdgesGeometry = new THREE.EdgesGeometry(nodeGeometry)
    disposables.push(nodeGeometry, nodeEdgesGeometry)

    const buildClientMesh = (node) => {
      const material = new THREE.MeshStandardMaterial({
        color: NODE_BASE_COLOR,
        metalness: 0.35,
        roughness: 0.4,
        emissive: NODE_EMISSIVE,
        emissiveIntensity: NODE_EMISSIVE_BASE,
      })
      const mesh = new THREE.Mesh(nodeGeometry, material)
      mesh.position.copy(node.position)
      mesh.userData.nodeId = node.id
      const edgesLines = new THREE.LineSegments(
        nodeEdgesGeometry,
        new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3 })
      )
      mesh.add(edgesLines)
      scene.add(mesh)
      disposables.push(material)

      const label = makeTextSprite(node.name, { scale: 0.8 })
      label.position.set(node.position.x, node.position.y + 0.52, node.position.z)
      scene.add(label)
      labelSprites.push(label)
      return mesh
    }

    layout.clusterANodes.forEach((node) => {
      const mesh = buildClientMesh(node)
      const connectorMaterial = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.32,
        metalness: 0.1,
        roughness: 0.6,
      })
      const connector = makeConnector(layout.hub.position, node.position, CABLE_RADIUS, connectorMaterial)
      scene.add(connector)
      disposables.push(connector.geometry, connectorMaterial)
      nodeEntries.push({ mesh, connector, node })
    })

    // -------------------------------------------------------------
    // Cluster B — Ring or Bus, depending on hybridMode.
    // -------------------------------------------------------------
    const clusterLabelB = makeTextSprite(
      hybridMode === HYBRID_MODES.STAR_BUS ? 'Bus Cluster B' : 'Ring Cluster B',
      { color: '#fef08a', scale: 1.15 }
    )
    clusterLabelB.position.set(CLUSTER_B_CENTER.x, 2.7, CLUSTER_B_CENTER.z)
    scene.add(clusterLabelB)
    labelSprites.push(clusterLabelB)

    const ringEdgeEntries = []

    if (hybridMode === HYBRID_MODES.STAR_BUS) {
      // Shared backbone rail with a client tapped in at each drop point.
      const railMaterial = new THREE.MeshStandardMaterial({
        color: 0x7e22ce,
        metalness: 0.5,
        roughness: 0.3,
        emissive: 0xd946ef,
        emissiveIntensity: 0.3,
      })
      const railMesh = makeConnector(layout.busRail.start, layout.busRail.end, 0.07, railMaterial)
      scene.add(railMesh)
      disposables.push(railMesh.geometry, railMaterial)

      const capGeometry = new THREE.SphereGeometry(0.09, 16, 16)
      const capMaterial = new THREE.MeshStandardMaterial({ color: 0x581c87, metalness: 0.6, roughness: 0.3 })
      ;[layout.busRail.start, layout.busRail.end].forEach((p) => {
        const cap = new THREE.Mesh(capGeometry, capMaterial)
        cap.position.copy(p)
        scene.add(cap)
      })
      disposables.push(capGeometry, capMaterial)

      layout.clusterBNodes.forEach((node) => {
        const mesh = buildClientMesh(node)
        const dropMaterial = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.32,
          metalness: 0.1,
          roughness: 0.6,
        })
        const drop = makeConnector(node.railTap, node.position, CABLE_RADIUS, dropMaterial)
        scene.add(drop)
        disposables.push(drop.geometry, dropMaterial)
        nodeEntries.push({ mesh, connector: drop, node })
      })
    } else {
      layout.ringEdges.forEach((edge) => {
        const from = layout.clusterBNodes[edge.fromIdx]
        const to = layout.clusterBNodes[edge.toIdx]
        const material = new THREE.MeshStandardMaterial({
          color: LINK_COLOR_DEFAULT,
          transparent: true,
          opacity: 0.4,
          metalness: 0.2,
          roughness: 0.5,
          emissive: 0x000000,
          emissiveIntensity: 0,
        })
        const mesh = makeConnector(from.position, to.position, RING_CABLE_RADIUS, material)
        mesh.userData.edgeIndex = edge.index
        scene.add(mesh)
        disposables.push(mesh.geometry, material)
        ringEdgeEntries.push({ mesh, edge })
      })

      layout.clusterBNodes.forEach((node) => {
        const mesh = buildClientMesh(node)
        nodeEntries.push({ mesh, node })
      })
    }

    ringEdgeEntriesRef.current = ringEdgeEntries

    // -------------------------------------------------------------
    // Core Interconnect — a thick, pulsing backbone bridge arcing above
    // the ground plane from Cluster A's hub to Cluster B's gateway node.
    // -------------------------------------------------------------
    const backboneStart = layout.hub.position.clone()
    const backboneEnd = layout.gateway.position.clone()
    const backboneMid = backboneStart
      .clone()
      .add(backboneEnd)
      .multiplyScalar(0.5)
    backboneMid.y += 2.2
    const backboneCurve = new THREE.QuadraticBezierCurve3(backboneStart, backboneMid, backboneEnd)
    backboneCurveRef.current = backboneCurve

    const backboneGeometry = new THREE.TubeGeometry(backboneCurve, 48, BACKBONE_RADIUS, 10, false)
    const backboneMaterial = new THREE.MeshStandardMaterial({
      color: BACKBONE_COLOR,
      metalness: 0.4,
      roughness: 0.35,
      emissive: BACKBONE_EMISSIVE,
      emissiveIntensity: 0.55,
    })
    const backboneMesh = new THREE.Mesh(backboneGeometry, backboneMaterial)
    backboneMesh.userData.isBackbone = true
    scene.add(backboneMesh)
    disposables.push(backboneGeometry, backboneMaterial)
    backboneMeshRef.current = backboneMesh

    const backboneLabel = makeTextSprite('Backbone Bridge', { color: '#fdf4ff', scale: 0.95 })
    backboneLabel.position.copy(backboneCurve.getPoint(0.5))
    backboneLabel.position.y += 0.5
    scene.add(backboneLabel)
    labelSprites.push(backboneLabel)

    labelSpritesRef.current = labelSprites
    nodeEntriesRef.current = nodeEntries

    // -------------------------------------------------------------
    // Click-to-select (movement-threshold click, not drag-to-orbit).
    // -------------------------------------------------------------
    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    let downX = 0
    let downY = 0

    const selectableMeshes = () => [
      ...nodeEntriesRef.current.map((e) => e.mesh),
      ...ringEdgeEntriesRef.current.map((e) => e.mesh),
      backboneMeshRef.current,
    ].filter(Boolean)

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
        handleRingEdgeClickRef.current?.(obj.userData.edgeIndex)
      } else if (obj.userData.isBackbone) {
        handleBackboneClickRef.current?.()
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
      fitCameraToAspect(camera, controls, 1.45)
      updateSafeViewOffset(camera, container, true)
      renderer.setSize(w, h)
    }
    resizeObserverRef.current = new ResizeObserver(handleResize)
    resizeObserverRef.current.observe(container)

    // -------------------------------------------------------------
    // Animation loop — OrbitControls damping/autoRotate, any in-flight
    // camera focus tween, the backbone's ambient pulse, and (when
    // active) every in-flight data packet.
    // -------------------------------------------------------------
    const animate = () => {
      rafRef.current = requestAnimationFrame(animate)
      updateSafeViewOffset(camera, container)
      controls.update()
      stepCameraTween()
      const pulse = 0.55 + 0.35 * Math.sin(performance.now() / 260)
      if (backboneMeshRef.current && !backboneDownRef.current) {
        backboneMeshRef.current.material.emissiveIntensity = pulse
      }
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
  }, [hybridMode])

  // Mode changes invalidate any prior selection/failure state tied to
  // the old Cluster B shape.
  useEffect(() => {
    brokenRingEdgesRef.current.clear()
    setSelectedTopic(null)
    setSourceId(null)
    setDestId(null)
    setBackboneDown(false)
    forceRender((v) => v + 1)
  }, [hybridMode])

  const backboneDownRef = useRef(false)
  useEffect(() => {
    backboneDownRef.current = backboneDown
  }, [backboneDown])

  // ---------------------------------------------------------------------
  // Re-apply selection/failure highlighting whenever relevant state
  // changes — same "recompute visual state from source of truth"
  // approach as every other AR Lab topology module.
  // ---------------------------------------------------------------------
  useEffect(() => {
    nodeEntriesRef.current.forEach(({ mesh, connector, node }) => {
      const isSelected = selectedTopic === node.id || sourceId === node.id || destId === node.id
      mesh.material.emissiveIntensity = isSelected ? NODE_EMISSIVE_SELECTED : NODE_EMISSIVE_BASE
      if (connector) {
        connector.material.opacity = isSelected ? 0.85 : 0.32
        connector.material.color.set(isSelected ? 0xf0abfc : 0xffffff)
      }
    })
    ringEdgeEntriesRef.current.forEach(({ mesh, edge }) => {
      const isBroken = brokenRingEdgesRef.current.has(edge.index)
      const isSelected = selectedTopic === `ring-edge-${edge.index}`
      mesh.material.color.set(isBroken ? LINK_COLOR_BROKEN : isSelected ? LINK_COLOR_SELECTED : LINK_COLOR_DEFAULT)
      mesh.material.opacity = isBroken ? 0.85 : isSelected ? 0.85 : 0.4
      mesh.material.emissiveIntensity = isSelected && !isBroken ? 0.4 : 0
    })
    if (backboneMeshRef.current) {
      backboneMeshRef.current.material.color.set(backboneDown ? LINK_COLOR_BROKEN : BACKBONE_COLOR)
    }
  }, [selectedTopic, sourceId, destId, backboneDown, hybridMode])

  // ---------------------------------------------------------------------
  // Camera focus tween — used by "Select a Sub-Network".
  // ---------------------------------------------------------------------
  const stepCameraTween = useCallback(() => {
    const tween = cameraTweenRef.current
    const camera = cameraRef.current
    const controls = controlsRef.current
    if (!tween || !camera || !controls) return
    const t = Math.min(1, (performance.now() - tween.start) / tween.duration)
    const eased = 1 - Math.pow(1 - t, 3)
    camera.position.lerpVectors(tween.fromPos, tween.toPos, eased)
    controls.target.lerpVectors(tween.fromTarget, tween.toTarget, eased)
    if (t >= 1) cameraTweenRef.current = null
  }, [])

  const focusOn = useCallback((center) => {
    const camera = cameraRef.current
    const controls = controlsRef.current
    if (!camera || !controls) return
    const offset = new THREE.Vector3(0, 4.4, 8)
    cameraTweenRef.current = {
      fromPos: camera.position.clone(),
      toPos: center.clone().add(offset),
      fromTarget: controls.target.clone(),
      toTarget: center.clone(),
      start: performance.now(),
      duration: 650,
    }
  }, [])

  // ---------------------------------------------------------------------
  // Packet travel — a packet follows an arbitrary list of waypoints
  // (Vector3[]), pulsing the node/hub at each intermediate stop. Kept in
  // a plain ref array (not React state) so motion never triggers a
  // re-render, same pattern as every other module's signal packets.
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

  const flashBroken = useCallback((getMesh) => {
    const mesh = getMesh()
    if (!mesh) return
    let flashes = 0
    const interval = setInterval(() => {
      mesh.material.emissiveIntensity = mesh.material.emissiveIntensity > 0 ? 0 : 0.9
      flashes += 1
      if (flashes >= 6) {
        clearInterval(interval)
        mesh.material.emissiveIntensity = 0
      }
    }, 120)
  }, [])

  const spawnPacket = useCallback((waypoints, pulses, onDone) => {
    const scene = sceneRef.current
    if (!scene || waypoints.length < 2) return
    const geometry = new THREE.SphereGeometry(PACKET_RADIUS, 16, 16)
    const material = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 2 })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.copy(waypoints[0])
    scene.add(mesh)
    packetsRef.current.push({
      mesh,
      path: waypoints,
      pulses,
      segIdx: 0,
      segStart: performance.now(),
      onDone,
    })
  }, [])

  const stepPackets = useCallback(() => {
    const scene = sceneRef.current
    if (!scene || packetsRef.current.length === 0) return
    const now = performance.now()
    const remaining = []

    packetsRef.current.forEach((packet) => {
      const from = packet.path[packet.segIdx]
      const to = packet.path[packet.segIdx + 1]
      const distance = from.distanceTo(to)
      const durationMs = (distance / SIGNAL_SPEED) * 1000
      const t = Math.min(1, (now - packet.segStart) / Math.max(durationMs, 1))
      packet.mesh.position.lerpVectors(from, to, t)

      if (t >= 1) {
        const arrivedPulse = packet.pulses[packet.segIdx + 1]
        if (arrivedPulse) pulseNode(arrivedPulse)
        const isLastSegment = packet.segIdx + 2 >= packet.path.length
        if (isLastSegment) {
          scene.remove(packet.mesh)
          packet.mesh.geometry.dispose()
          packet.mesh.material.dispose()
          packet.onDone?.()
          return
        }
        packet.segIdx += 1
        packet.segStart = now
      }
      remaining.push(packet)
    })

    packetsRef.current = remaining
  }, [pulseNode])

  // Called from inside the mount-scoped animation loop, so kept in a ref
  // and refreshed here rather than being a dependency of that effect.
  const stepPacketsRef = useRef(stepPackets)
  useEffect(() => {
    stepPacketsRef.current = stepPackets
  }, [stepPackets])

  // ---------------------------------------------------------------------
  // Path building — resolves a source/destination pair into a sequence
  // of waypoints (and what to pulse at each stop), respecting broken
  // ring links and a severed backbone. Returns null if no path exists at
  // all right now (both ring directions broken); otherwise returns
  // { waypoints, pulses, blockedAt } where blockedAt is set if the
  // packet should stop partway due to a failure.
  // ---------------------------------------------------------------------
  const buildRingSegment = useCallback(
    (fromIdx, toIdx) => {
      const nodes = layout.clusterBNodes
      const n = nodes.length
      const forwardEdges = []
      for (let i = fromIdx; i !== toIdx; i = (i + 1) % n) forwardEdges.push(i)
      const backwardEdges = []
      for (let i = fromIdx; i !== toIdx; i = (i - 1 + n) % n) backwardEdges.push((i - 1 + n) % n)

      const forwardBroken = forwardEdges.some((e) => brokenRingEdgesRef.current.has(e))
      const chosen = !forwardBroken
        ? { edges: forwardEdges, dir: 1 }
        : !backwardEdges.some((e) => brokenRingEdgesRef.current.has(e))
          ? { edges: backwardEdges, dir: -1 }
          : { edges: forwardEdges, dir: 1, allBlocked: true }

      const waypoints = [nodes[fromIdx].position]
      const pulses = [null]
      let idx = fromIdx
      for (const edgeIdx of chosen.edges) {
        if (brokenRingEdgesRef.current.has(edgeIdx) && chosen.allBlocked) {
          return { waypoints, pulses, blockedEdge: edgeIdx }
        }
        idx = chosen.dir === 1 ? (idx + 1) % n : (idx - 1 + n) % n
        waypoints.push(nodes[idx].position)
        pulses.push(nodes[idx].id)
      }
      return { waypoints, pulses, blockedEdge: null }
    },
    [layout]
  )

  const sendData = useCallback(
    (srcId, dstId) => {
      const src = findNode(srcId)
      const dst = findNode(dstId)
      if (!src || !dst || src.id === dst.id) return

      let waypoints = [src.position]
      let pulses = [null]
      let blocked = false

      const appendRingSegment = (fromId, toId) => {
        const fromIdx = layout.clusterBNodes.findIndex((n) => n.id === fromId)
        const toIdx = layout.clusterBNodes.findIndex((n) => n.id === toId)
        const seg = buildRingSegment(fromIdx, toIdx)
        waypoints = waypoints.concat(seg.waypoints.slice(1))
        pulses = pulses.concat(seg.pulses.slice(1))
        if (seg.blockedEdge !== null && seg.blockedEdge !== undefined) {
          blocked = true
          flashBroken(() => ringEdgeEntriesRef.current.find((e) => e.edge.index === seg.blockedEdge)?.mesh)
        }
      }

      const appendBusSegment = (toId) => {
        const toNode = layout.clusterBNodes.find((n) => n.id === toId)
        if (toNode?.railTap) {
          waypoints.push(toNode.railTap)
          pulses.push(null)
        }
        waypoints.push(toNode.position)
        pulses.push(toNode.id)
      }

      const appendBackbone = () => {
        const curve = backboneCurveRef.current
        const steps = 5
        for (let i = 1; i <= steps; i += 1) {
          waypoints.push(curve.getPoint(i / steps))
          pulses.push(i === steps ? layout.gateway.id : null)
        }
      }

      if (src.cluster === 'A' && dst.cluster === 'A') {
        // Star: relay through the hub unless one endpoint already is it.
        if (!src.isHub && !dst.isHub) {
          waypoints.push(layout.hub.position)
          pulses.push(layout.hub.id)
        }
        waypoints.push(dst.position)
        pulses.push(dst.id)
      } else if (src.cluster === 'B' && dst.cluster === 'B') {
        if (hybridMode === HYBRID_MODES.STAR_BUS) {
          appendBusSegment(dst.id)
        } else {
          appendRingSegment(src.id, dst.id)
        }
      } else {
        // Cross-cluster — always transits Cluster A's hub, the
        // backbone bridge, and Cluster B's gateway.
        if (backboneDownRef.current) {
          if (!src.isHub) {
            waypoints.push(src.cluster === 'A' ? layout.hub.position : layout.gateway.position)
            pulses.push(src.cluster === 'A' ? layout.hub.id : layout.gateway.id)
          }
          flashBroken(() => backboneMeshRef.current)
          spawnPacket(waypoints, pulses, () => {
            setIsAnimating(false)
            setSourceId(null)
            setDestId(null)
          })
          setIsAnimating(true)
          return
        }

        if (src.cluster === 'A') {
          if (!src.isHub) {
            waypoints.push(layout.hub.position)
            pulses.push(layout.hub.id)
          }
          appendBackbone()
          if (dst.id !== layout.gateway.id) {
            if (hybridMode === HYBRID_MODES.STAR_BUS) appendBusSegment(dst.id)
            else appendRingSegment(layout.gateway.id, dst.id)
          }
        } else {
          if (src.id !== layout.gateway.id) {
            if (hybridMode === HYBRID_MODES.STAR_BUS) {
              const gatewayNode = layout.gateway
              if (gatewayNode.railTap) {
                waypoints.push(src.railTap ?? src.position)
                pulses.push(null)
              }
              waypoints.push(layout.gateway.position)
              pulses.push(layout.gateway.id)
            } else {
              appendRingSegment(src.id, layout.gateway.id)
            }
          }
          const curve = backboneCurveRef.current
          const steps = 5
          for (let i = 1; i <= steps; i += 1) {
            waypoints.push(curve.getPoint(1 - i / steps))
            pulses.push(i === steps ? layout.hub.id : null)
          }
          if (!dst.isHub) {
            waypoints.push(dst.position)
            pulses.push(dst.id)
          }
        }
      }

      if (waypoints.length < 2) return
      setIsAnimating(true)
      spawnPacket(waypoints, pulses, () => {
        setIsAnimating(false)
        setSourceId(null)
        setDestId(null)
      })
    },
    [findNode, layout, hybridMode, buildRingSegment, flashBroken, spawnPacket]
  )

  // Auto-send for same-cluster (intra-cluster) selections — the local
  // routing demo doesn't need an explicit button. Cross-cluster sends
  // wait for "Send Cross-Cluster Data" instead.
  useEffect(() => {
    if (sourceNode && destNode && sourceNode.cluster === destNode.cluster && !isAnimating) {
      sendData(sourceNode.id, destNode.id)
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

  const handleRingEdgeClick = useCallback(
    (edgeIndex) => {
      setSelectedTopic(`ring-edge-${edgeIndex}`)
      if (!linkFailureModeOn) return
      const broken = brokenRingEdgesRef.current
      if (broken.has(edgeIndex)) broken.delete(edgeIndex)
      else broken.add(edgeIndex)
      forceRender((v) => v + 1)
      reportProgress('interacted_link')
    },
    [linkFailureModeOn, reportProgress]
  )

  const handleBackboneClick = useCallback(() => {
    setSelectedTopic('backbone')
    if (!linkFailureModeOn) return
    setBackboneDown((v) => !v)
    reportProgress('interacted_link')
  }, [linkFailureModeOn, reportProgress])

  // Raycaster callbacks are set up once when the scene mounts, before
  // these handlers exist with their latest closures — routed through
  // refs so 3D clicks always call the current version.
  const handleNodeClickRef = useRef(handleNodeClick)
  const handleRingEdgeClickRef = useRef(handleRingEdgeClick)
  const handleBackboneClickRef = useRef(handleBackboneClick)
  useEffect(() => {
    handleNodeClickRef.current = handleNodeClick
  }, [handleNodeClick])
  useEffect(() => {
    handleRingEdgeClickRef.current = handleRingEdgeClick
  }, [handleRingEdgeClick])
  useEffect(() => {
    handleBackboneClickRef.current = handleBackboneClick
  }, [handleBackboneClick])

  const handleSelectTopic = useCallback(
    (key) => {
      if (isAnimating) return
      setSelectedTopic((current) => (current === key ? null : key))
      reportProgress('selected_node')
    },
    [isAnimating, reportProgress]
  )

  const handleSelectSubnet = useCallback(
    (key) => {
      handleSelectTopic(key)
      if (key === 'cluster-a') focusOn(CLUSTER_A_CENTER)
      else if (key === 'cluster-b') focusOn(CLUSTER_B_CENTER)
      else if (key === 'core-backbone' && backboneCurveRef.current) {
        focusOn(backboneCurveRef.current.getPoint(0.5))
      }
    },
    [handleSelectTopic, focusOn]
  )

  const handleSendCrossCluster = useCallback(() => {
    if (!isCrossClusterArmed || isAnimating) return
    sendData(sourceId, destId)
    reportProgress('sent_data')
  }, [isCrossClusterArmed, isAnimating, sendData, sourceId, destId, reportProgress])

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
    cameraTweenRef.current = null
    brokenRingEdgesRef.current.clear()
    setSelectedTopic(null)
    setSourceId(null)
    setDestId(null)
    setBackboneDown(false)
    forceRender((v) => v + 1)
  }, [])

  // Hands off to the app's existing /ai-tutor route with the current
  // subject/topic as router state — the exact same navigation mechanism
  // the DSA modules (Stack, Queue, Singly Linked List, etc.) use. No new
  // page, no change to the tutor's own chat logic.
  const handleAskAITutor = useCallback(() => {
    navigate('/ai-tutor', { state: { context: { subject: 'Computer Networks', topic: 'Hybrid Topology' } } })
  }, [navigate])

  const clusterBLabel = hybridMode === HYBRID_MODES.STAR_BUS ? 'Cluster B (Bus)' : 'Cluster B (Ring)'

  return (
    <div className="hybrid-viewer-wrapper">
      {onBack && (
        <button onClick={onBack} className="hybrid-back-btn" title="Return to Computer Networks">
          <ArrowLeft size={16} />
          <span>Back to Computer Networks</span>
        </button>
      )}

      <div ref={containerRef} className="hybrid-canvas-container" />

      {backboneDown && (
        <div className="hybrid-alert-banner">
          <AlertTriangle size={15} />
          <span>Cross-Cluster Link Down — clusters isolated but still operating internally</span>
        </div>
      )}

      {/* Right-side explorer panel */}
      <aside className={`hybrid-sidebar ${!isSidebarOpen ? 'collapsed' : ''}`}>
        <div className="hybrid-sidebar-header">
          <button
            className="hybrid-sidebar-toggle-btn"
            onClick={() => setIsSidebarOpen((v) => !v)}
            title={isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          >
            <BookOpen size={17} color="#d946ef" />
            {isSidebarOpen && <span>Topology Explorer</span>}
          </button>
          {isSidebarOpen && (
            <div className="hybrid-header-tags">
              <span className="hybrid-sidebar-count-badge">{nodeCount} nodes</span>
              <span className="hybrid-mode-badge">{HYBRID_MODE_LABEL[hybridMode]}</span>
            </div>
          )}
        </div>

        {isSidebarOpen && (
          <div className="hybrid-sidebar-content">
            <p className="hybrid-summary">{HYBRID_TOPOLOGY_SUMMARY}</p>

            <div className={`hybrid-detail-card ${selectedTopic || sourceId ? 'active' : ''}`}>
              <div className="hybrid-detail-eyebrow">
                <Cable size={12} />
                <span>{copy.eyebrow}</span>
              </div>
              <h3 className="hybrid-detail-title">{copy.title}</h3>
              <p className="hybrid-detail-body">{copy.body}</p>
            </div>

            <div className="hybrid-dimension-section">
              <div className="hybrid-dimension-section-title">Learn About</div>
              <div className="hybrid-pill-row">
                {Object.keys(TOPIC_INFO).map((key) => (
                  <button
                    key={key}
                    className={`hybrid-pill ${selectedTopic === key ? 'active' : ''}`}
                    onClick={() => handleSelectTopic(key)}
                  >
                    {TOPIC_INFO[key].title}
                  </button>
                ))}
              </div>
            </div>

            <div className="hybrid-dimension-section">
              <div className="hybrid-dimension-section-title">Select a Sub-Network</div>
              <div className="hybrid-pill-row compact">
                <button
                  className={`hybrid-pill ${selectedTopic === 'cluster-a' ? 'active' : ''}`}
                  onClick={() => handleSelectSubnet('cluster-a')}
                >
                  {SUBNET_INFO['cluster-a'].title}
                </button>
                <button
                  className={`hybrid-pill ${selectedTopic === 'cluster-b' ? 'active' : ''}`}
                  onClick={() => handleSelectSubnet('cluster-b')}
                >
                  {clusterBLabel}
                </button>
                <button
                  className={`hybrid-pill ${selectedTopic === 'core-backbone' ? 'active' : ''}`}
                  onClick={() => handleSelectSubnet('core-backbone')}
                >
                  Core Backbone
                </button>
              </div>
            </div>

            <div className="hybrid-dimension-section">
              <div className="hybrid-dimension-section-title">Hybrid Combination</div>
              <div className="hybrid-toggle-row">
                <button
                  className={`hybrid-toggle-btn ${hybridMode === HYBRID_MODES.STAR_RING ? 'active' : ''}`}
                  onClick={() => setHybridMode(HYBRID_MODES.STAR_RING)}
                  disabled={isAnimating}
                >
                  Star-Ring
                </button>
                <button
                  className={`hybrid-toggle-btn ${hybridMode === HYBRID_MODES.STAR_BUS ? 'active' : ''}`}
                  onClick={() => setHybridMode(HYBRID_MODES.STAR_BUS)}
                  disabled={isAnimating}
                >
                  Star-Bus
                </button>
              </div>
            </div>

            <div className="hybrid-dimension-section">
              <div className="hybrid-dimension-section-title">Select Clients</div>
              <div className="hybrid-pill-row compact">
                <button
                  className={`hybrid-pill ${sourceId === layout.hub.id ? 'active' : ''}`}
                  onClick={() => handleNodeClick(layout.hub.id)}
                >
                  {layout.hub.name}
                </button>
                {layout.clusterANodes.map((node) => (
                  <button
                    key={node.id}
                    className={`hybrid-pill ${sourceId === node.id || destId === node.id ? 'active' : ''}`}
                    onClick={() => handleNodeClick(node.id)}
                  >
                    {node.name}
                  </button>
                ))}
                {layout.clusterBNodes.map((node) => (
                  <button
                    key={node.id}
                    className={`hybrid-pill ${sourceId === node.id || destId === node.id ? 'active' : ''}`}
                    onClick={() => handleNodeClick(node.id)}
                  >
                    {node.name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </aside>

      {/* Bottom controls */}
      <div className="hybrid-toolbar-container">
        <div className="hybrid-toolbar-panel">
          <button className="hybrid-toolbar-btn" onClick={handleReset} title="Reset camera and selection">
            <RotateCcw size={15} />
            <span>Reset</span>
          </button>

          <div className="hybrid-toolbar-divider" />

          <button className="hybrid-toolbar-btn" onClick={handleZoomIn} title="Zoom in">
            <ZoomIn size={15} />
            <span>Zoom In</span>
          </button>
          <button className="hybrid-toolbar-btn" onClick={handleZoomOut} title="Zoom out">
            <ZoomOut size={15} />
            <span>Zoom Out</span>
          </button>

          <div className="hybrid-toolbar-divider" />

          <button
            className={`hybrid-toolbar-btn ${isAnimating ? 'active' : ''}`}
            onClick={handleSendCrossCluster}
            disabled={!isCrossClusterArmed || isAnimating}
            title={
              !isCrossClusterArmed
                ? 'Select one client in each cluster first'
                : 'Send data across the backbone bridge'
            }
          >
            <Radio size={15} />
            <span>Send Cross-Cluster Data</span>
          </button>

          <div className="hybrid-toolbar-divider" />

          <button
            className={`hybrid-toolbar-btn ${linkFailureModeOn ? 'active danger' : ''}`}
            onClick={() => setLinkFailureModeOn((v) => !v)}
            title="Toggle link-failure simulation, then click a ring link or the backbone"
          >
            <ShieldAlert size={15} />
            <span>Simulate Link Failure</span>
          </button>

          <div className="hybrid-toolbar-divider" />

          <button
            className="hybrid-toolbar-btn hybrid-ai-tutor-btn"
            onClick={handleAskAITutor}
            title="Get help from the AI Tutor on Hybrid Topology (Computer Networks)"
          >
            <Sparkles size={15} />
            <span>Ask AI Tutor</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export default HybridTopologyViewer

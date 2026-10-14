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
  Sparkles,
} from 'lucide-react'
import {
  RING_NODES,
  TOPIC_INFO,
  getTopologyExplorerCopy,
  getEdgeInfo,
  RING_TOPOLOGY_SUMMARY,
} from '../../data/ringTopologyData'
import { useModuleProgress } from '../../hooks/useModuleProgress'
import './RingTopologyViewer.css'

// ---------------------------------------------------------------------
// Scene geometry — plain numbers, kept together the same way
// StarTopologyViewer keeps its layout constants together, so the whole
// ring can be re-tuned from one place.
// ---------------------------------------------------------------------
const NODE_SIZE = 0.36
const NODE_ORBIT_RADIUS = 3.0
const CABLE_RADIUS = 0.045
const PACKET_RADIUS = 0.09
const TOKEN_RADIUS = 0.055

const SIGNAL_SPEED = 4.6 // units per second, one ring link
const TOKEN_STEP_PER_FRAME = 0.0075 // ambient token progress per link per frame
const PULSE_MS = 480

const DEFAULT_CAMERA_POSITION = new THREE.Vector3(0, 4.6, 8.8)
const DEFAULT_TARGET = new THREE.Vector3(0, 0, 0)

// Six nodes arranged symmetrically in a flat circle — a ring topology's
// defining trait is that every link is a direct point-to-point cable to
// the *next* node only, so the six sit on one plane with no center object.
const NODES_3D = RING_NODES.map((node, i) => {
  const angle = (i / RING_NODES.length) * Math.PI * 2
  const x = Math.cos(angle) * NODE_ORBIT_RADIUS
  const z = Math.sin(angle) * NODE_ORBIT_RADIUS
  return { ...node, x, y: 0, z, angle }
})

// The six closed-loop links: edge i runs from node i to node (i+1),
// wrapping F back to A — index order doubles as the ring's one fixed
// travel direction.
const EDGES = RING_NODES.map((_, i) => ({
  index: i,
  fromIdx: i,
  toIdx: (i + 1) % RING_NODES.length,
}))

const NODE_BASE_COLOR = 0x2a1745
const NODE_EMISSIVE = 0xd946ef
const NODE_EMISSIVE_BASE = 0.22
const NODE_EMISSIVE_SELECTED = 0.75
const NODE_EMISSIVE_PULSE = 1.5

const LINK_COLOR_DEFAULT = 0xffffff
const LINK_COLOR_SELECTED = 0xf0abfc
const LINK_COLOR_BROKEN = 0xef4444

/** Builds a thin cylinder connecting two arbitrary 3D points — used for
 *  every ring link and reused for each in-flight signal packet's implied
 *  path (the packet itself is a sphere; this is only for the cable). */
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
 *  same technique as StarTopologyViewer/BusTopologyViewer, reused here so
 *  every Computer Networks module looks identical at a glance. Real
 *  depth-tested sprites (not a DOM overlay) so they correctly hide behind
 *  geometry that's in front of them. */
function makeTextSprite(text, { color = '#fdf4ff', scale = 1 } = {}) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const fontSize = 46
  ctx.font = `600 ${fontSize}px 'Segoe UI', sans-serif`
  const textWidth = ctx.measureText(text).width
  const logicalW = textWidth + 48
  const logicalH = fontSize + 32
  setupSpriteCanvas(canvas, ctx, logicalW, logicalH)

  ctx.font = `600 ${fontSize}px 'Segoe UI', sans-serif`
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

/**
 * RingTopologyViewer
 * --------------------
 * The Computer Networks module for a Ring Topology: six computer nodes
 * arranged in a closed loop, each joined only to its two neighbors (no
 * central hub, no shared backbone). Built with the same Three.js
 * architecture as StarTopologyViewer.jsx (scene/camera/renderer/
 * OrbitControls set up in this component, geometry math kept here, pure
 * content/copy kept in ../../data/ringTopologyData.js) so every AR Lab
 * module shares one consistent pattern.
 *
 * Interaction model:
 *  - Click a computer (in 3D or in the sidebar) to select it as the
 *    source; click a second, different computer to send data — it hops
 *    node-to-node in the ring's one fixed direction until it arrives.
 *  - A dim, persistent token continuously circulates the ring in the
 *    background, independent of any Send Data animation.
 *  - Click a link (cable) to simulate it breaking. A hop that reaches a
 *    broken link stops there instead of crossing it, and the ambient
 *    token halts at the same spot until the link is clicked again to
 *    repair it.
 */
export const RingTopologyViewer = ({ onBack }) => {
  const containerRef = useRef(null)
  const sceneRef = useRef(null)
  const cameraRef = useRef(null)
  const rendererRef = useRef(null)
  const controlsRef = useRef(null)
  const rafRef = useRef(null)
  const resizeObserverRef = useRef(null)

  const nodeEntriesRef = useRef([]) // [{ mesh, node }]
  const edgeEntriesRef = useRef([]) // [{ mesh, edge }]
  const packetsRef = useRef([]) // active traveling "Send Data" signal meshes
  const tokenRef = useRef(null) // { mesh, edgeIndex, t }
  const brokenEdgesRef = useRef(new Set()) // live source of truth for broken links
  const labelSpritesRef = useRef([]) // for texture/material disposal on unmount

  const selectedTopicRef = useRef(null) // kept in sync for use inside timeouts
  const [selectedTopic, setSelectedTopic] = useState(null) // topic key | node id | 'edge-<i>' | null
  const reportProgress = useModuleProgress('ring_topology', 'computer_networks')
  const navigate = useNavigate()
  const [sourceId, setSourceId] = useState(null)
  const [destId, setDestId] = useState(null)
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)
  const [isAnimating, setIsAnimating] = useState(false)
  const [, forceRender] = useState(0) // bumped after a link's broken state changes

  const sourceNode = NODES_3D.find((n) => n.id === sourceId) || null

  const copy = (() => {
    if (selectedTopic && selectedTopic.startsWith('edge-')) {
      const idx = Number(selectedTopic.split('-')[1])
      const edge = EDGES[idx]
      if (!edge) return getTopologyExplorerCopy(null)
      return getEdgeInfo(NODES_3D[edge.fromIdx], NODES_3D[edge.toIdx], brokenEdgesRef.current.has(idx))
    }
    if (sourceId && !destId) {
      const node = NODES_3D.find((n) => n.id === sourceId)
      return {
        eyebrow: 'Source Selected',
        title: node.name,
        body: `${node.name} is armed as the source. Click another computer to send data to it around the ring.`,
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
    controls.autoRotateSpeed = 0.6
    controls.minDistance = 3.5
    controls.maxDistance = 18
    controls.target.copy(DEFAULT_TARGET)
    controlsRef.current = controls

    // Lighting — same magenta/marigold two-tone key lighting as every
    // other AR Lab module.
    scene.add(new THREE.AmbientLight(0xffffff, 0.85))
    const magentaLight = new THREE.DirectionalLight(0xd946ef, 1.7)
    magentaLight.position.set(6, 6, 4)
    scene.add(magentaLight)
    const marigoldLight = new THREE.DirectionalLight(0xf59e0b, 1.2)
    marigoldLight.position.set(-5, -3, -4)
    scene.add(marigoldLight)

    const disposables = []
    const labelSprites = []

    // -------------------------------------------------------------
    // Links — one cable per ring edge, connecting each node directly to
    // the next (no hub, no shared backbone).
    // -------------------------------------------------------------
    edgeEntriesRef.current = EDGES.map((edge) => {
      const from = NODES_3D[edge.fromIdx]
      const to = NODES_3D[edge.toIdx]
      const material = new THREE.MeshStandardMaterial({
        color: LINK_COLOR_DEFAULT,
        transparent: true,
        opacity: 0.4,
        metalness: 0.2,
        roughness: 0.5,
        emissive: 0x000000,
        emissiveIntensity: 0,
      })
      const mesh = makeConnector(
        new THREE.Vector3(from.x, from.y, from.z),
        new THREE.Vector3(to.x, to.y, to.z),
        CABLE_RADIUS,
        material
      )
      mesh.userData.edgeIndex = edge.index
      scene.add(mesh)
      disposables.push(mesh.geometry, material)
      return { mesh, edge }
    })

    // -------------------------------------------------------------
    // Nodes — six computers around the loop, each with a floating
    // pill-shaped name label anchored above it in 3D space.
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
        new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3 })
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

    // -------------------------------------------------------------
    // Ambient token — a small, dim signal that continuously circulates
    // the ring on its own, independent of any Send Data animation.
    // -------------------------------------------------------------
    const tokenGeometry = new THREE.SphereGeometry(TOKEN_RADIUS, 14, 14)
    const tokenMaterial = new THREE.MeshStandardMaterial({
      color: 0xf0abfc,
      emissive: 0xf0abfc,
      emissiveIntensity: 0.5,
      transparent: true,
      opacity: 0.75,
    })
    const tokenMesh = new THREE.Mesh(tokenGeometry, tokenMaterial)
    tokenMesh.position.set(NODES_3D[0].x, NODES_3D[0].y, NODES_3D[0].z)
    scene.add(tokenMesh)
    disposables.push(tokenGeometry, tokenMaterial)
    tokenRef.current = { mesh: tokenMesh, edgeIndex: 0, t: 0 }

    labelSpritesRef.current = labelSprites

    // -------------------------------------------------------------
    // Click-to-select (movement-threshold click, not drag-to-orbit) —
    // hits either a node (select as source/destination) or a link
    // (toggle broken), same raycaster pattern as every other AR Lab
    // module.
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
    // render, the ambient token's constant circulation, and (when
    // active) every in-flight Send Data packet.
    // -------------------------------------------------------------
    const animate = () => {
      rafRef.current = requestAnimationFrame(animate)
      updateSafeViewOffset(camera, container)
      controls.update()
      stepToken()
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
  }, [])

  // ---------------------------------------------------------------------
  // Ambient token stepping — a plain function (not React state) called
  // once per animation frame. Halts in place at a broken link instead of
  // crossing it, then resumes automatically once the link is repaired.
  // ---------------------------------------------------------------------
  const stepToken = useCallback(() => {
    const token = tokenRef.current
    if (!token) return
    const isBlocked = brokenEdgesRef.current.has(token.edgeIndex)
    if (!isBlocked) {
      token.t += TOKEN_STEP_PER_FRAME
      if (token.t >= 1) {
        token.t = 0
        token.edgeIndex = (token.edgeIndex + 1) % EDGES.length
      }
    }
    const edge = EDGES[token.edgeIndex]
    const from = NODES_3D[edge.fromIdx]
    const to = NODES_3D[edge.toIdx]
    token.mesh.position.set(
      THREE.MathUtils.lerp(from.x, to.x, token.t),
      THREE.MathUtils.lerp(from.y, to.y, token.t),
      THREE.MathUtils.lerp(from.z, to.z, token.t)
    )
    if (isBlocked) {
      token.mesh.material.color.set(0xef4444)
      token.mesh.material.emissive.set(0xef4444)
      token.mesh.material.emissiveIntensity = 0.5 + 0.4 * Math.sin(performance.now() / 150)
    } else {
      token.mesh.material.color.set(0xf0abfc)
      token.mesh.material.emissive.set(0xf0abfc)
      token.mesh.material.emissiveIntensity = 0.5
    }
  }, [])

  // ---------------------------------------------------------------------
  // Re-apply selection highlighting whenever the selection changes — same
  // "recompute visual state from source of truth" approach as
  // StarTopologyViewer/BusTopologyViewer.
  // ---------------------------------------------------------------------
  useEffect(() => {
    nodeEntriesRef.current.forEach(({ mesh, node }) => {
      const isSelected = selectedTopic === node.id || sourceId === node.id
      mesh.material.emissiveIntensity = isSelected ? NODE_EMISSIVE_SELECTED : NODE_EMISSIVE_BASE
    })
    edgeEntriesRef.current.forEach(({ mesh, edge }) => {
      const isBroken = brokenEdgesRef.current.has(edge.index)
      const isSelected = selectedTopic === `edge-${edge.index}`
      mesh.material.color.set(isBroken ? LINK_COLOR_BROKEN : isSelected ? LINK_COLOR_SELECTED : LINK_COLOR_DEFAULT)
      mesh.material.opacity = isBroken ? 0.85 : isSelected ? 0.85 : 0.4
      mesh.material.emissiveIntensity = isSelected && !isBroken ? 0.4 : 0
    })
  }, [selectedTopic, sourceId])

  // ---------------------------------------------------------------------
  // Send Data packets — advanced once per animation frame from
  // stepPackets(), kept as a plain ref array (not React state) so packet
  // motion never triggers a re-render. A packet hops one link at a time
  // in the ring's one fixed (increasing-index) direction; if the next
  // link in its path is broken, it stops there instead of crossing it.
  // ---------------------------------------------------------------------
  const pulseNode = useCallback((nodeId) => {
    const entry = nodeEntriesRef.current.find((e) => e.node.id === nodeId)
    if (!entry) return
    entry.mesh.material.emissiveIntensity = NODE_EMISSIVE_PULSE
    setTimeout(() => {
      const stillSelected = selectedTopicRef.current === nodeId
      entry.mesh.material.emissiveIntensity = stillSelected ? NODE_EMISSIVE_SELECTED : NODE_EMISSIVE_BASE
    }, PULSE_MS)
  }, [])

  const flashBrokenLink = useCallback((edgeIndex) => {
    const entry = edgeEntriesRef.current.find((e) => e.edge.index === edgeIndex)
    if (!entry) return
    let flashes = 0
    const flashInterval = setInterval(() => {
      entry.mesh.material.emissiveIntensity = entry.mesh.material.emissiveIntensity > 0 ? 0 : 0.9
      flashes += 1
      if (flashes >= 6) {
        clearInterval(flashInterval)
        entry.mesh.material.emissiveIntensity = 0
      }
    }, 120)
  }, [])

  const spawnHopPacket = useCallback((edgeIndex, remainingEdges) => {
    const scene = sceneRef.current
    if (!scene) return
    const from = NODES_3D[EDGES[edgeIndex].fromIdx]
    const to = NODES_3D[EDGES[edgeIndex].toIdx]
    const geometry = new THREE.SphereGeometry(PACKET_RADIUS, 16, 16)
    const material = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 2,
    })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(from.x, from.y, from.z)
    scene.add(mesh)
    packetsRef.current.push({
      mesh,
      from: new THREE.Vector3(from.x, from.y, from.z),
      to: new THREE.Vector3(to.x, to.y, to.z),
      spawnedAt: performance.now(),
      edgeIndex,
      remainingEdges,
    })
  }, [])

  const stepPackets = useCallback(() => {
    const scene = sceneRef.current
    if (!scene || packetsRef.current.length === 0) return

    const now = performance.now()
    const remaining = []

    packetsRef.current.forEach((packet) => {
      const distance = packet.from.distanceTo(packet.to)
      const durationMs = (distance / SIGNAL_SPEED) * 1000
      const t = Math.min(1, (now - packet.spawnedAt) / Math.max(durationMs, 1))
      packet.mesh.position.lerpVectors(packet.from, packet.to, t)

      if (t >= 1) {
        scene.remove(packet.mesh)
        packet.mesh.geometry.dispose()
        packet.mesh.material.dispose()

        const arrivedNodeId = NODES_3D[EDGES[packet.edgeIndex].toIdx].id

        if (packet.remainingEdges.length === 0) {
          // Reached the final destination — success.
          pulseNode(arrivedNodeId)
          setIsAnimating(false)
          setSourceId(null)
          setDestId(null)
        } else {
          const nextEdgeIndex = packet.remainingEdges[0]
          if (brokenEdgesRef.current.has(nextEdgeIndex)) {
            // The next link is down — the transmission stops here,
            // demonstrating a ring's single point of failure.
            pulseNode(arrivedNodeId)
            flashBrokenLink(nextEdgeIndex)
            setIsAnimating(false)
            setSourceId(null)
            setDestId(null)
          } else {
            pulseNode(arrivedNodeId)
            spawnHopPacket(nextEdgeIndex, packet.remainingEdges.slice(1))
          }
        }
        return
      }
      remaining.push(packet)
    })

    packetsRef.current = remaining
  }, [pulseNode, flashBrokenLink, spawnHopPacket])

  // stepPackets is called from inside the mount-once animation loop, so
  // it's kept in a ref and refreshed here rather than being a dependency
  // of that effect.
  const stepPacketsRef = useRef(stepPackets)
  useEffect(() => {
    stepPacketsRef.current = stepPackets
  }, [stepPackets])

  const sendPacketAlongRing = useCallback(
    (srcId, dstId) => {
      const srcIndex = NODES_3D.findIndex((n) => n.id === srcId)
      const dstIndex = NODES_3D.findIndex((n) => n.id === dstId)
      if (srcIndex === -1 || dstIndex === -1 || srcIndex === dstIndex) return
      const path = []
      let i = srcIndex
      while (i !== dstIndex) {
        path.push(i)
        i = (i + 1) % NODES_3D.length
      }
      if (path.length === 0) return

      if (brokenEdgesRef.current.has(path[0])) {
        // Broken right at the first hop — nothing to animate, just show
        // the failure immediately.
        flashBrokenLink(path[0])
        setIsAnimating(false)
        setSourceId(null)
        setDestId(null)
        return
      }
      setIsAnimating(true)
      spawnHopPacket(path[0], path.slice(1))
    },
    [spawnHopPacket, flashBrokenLink]
  )

  // Trigger the actual send once both a source and a (different)
  // destination are selected.
  useEffect(() => {
    if (sourceId && destId && !isAnimating) {
      sendPacketAlongRing(sourceId, destId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceId, destId])

  // ---------------------------------------------------------------------
  // Selection handlers — shared by 3D raycaster clicks and the sidebar
  // buttons, so both stay perfectly in sync.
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

  const handleEdgeClick = useCallback((edgeIndex) => {
    const broken = brokenEdgesRef.current
    if (broken.has(edgeIndex)) {
      broken.delete(edgeIndex)
    } else {
      broken.add(edgeIndex)
    }
    setSelectedTopic(`edge-${edgeIndex}`)
    forceRender((v) => v + 1)
    reportProgress('interacted_link')
  }, [reportProgress])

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

  const handleSendData = useCallback(() => {
    if (!sourceId || isAnimating) return
    if (!destId) {
      const srcIndex = NODES_3D.findIndex((n) => n.id === sourceId)
      const nextNode = NODES_3D[(srcIndex + 1) % NODES_3D.length]
      setSelectedTopic(nextNode.id)
      setDestId(nextNode.id)
    }
    reportProgress('sent_data')
  }, [sourceId, destId, isAnimating, reportProgress])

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
    navigate('/ai-tutor', { state: { context: { subject: 'Computer Networks', topic: 'Ring Topology' } } })
  }, [navigate])

  return (
    <div className="ring-viewer-wrapper">
      {onBack && (
        <button onClick={onBack} className="ring-back-btn" title="Return to Computer Networks">
          <ArrowLeft size={16} />
          <span>Back to Computer Networks</span>
        </button>
      )}

      <div ref={containerRef} className="ring-canvas-container" />

      {/* Right-side explorer panel */}
      <aside className={`ring-sidebar ${!isSidebarOpen ? 'collapsed' : ''}`}>
        <div className="ring-sidebar-header">
          <button
            className="ring-sidebar-toggle-btn"
            onClick={() => setIsSidebarOpen((v) => !v)}
            title={isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          >
            <BookOpen size={17} color="#d946ef" />
            {isSidebarOpen && <span>Topology Explorer</span>}
          </button>
          {isSidebarOpen && <span className="ring-sidebar-count-badge">6 nodes</span>}
        </div>

        {isSidebarOpen && (
          <div className="ring-sidebar-content">
            <p className="ring-summary">{RING_TOPOLOGY_SUMMARY}</p>

            <div className={`ring-detail-card ${selectedTopic || sourceId ? 'active' : ''}`}>
              <div className="ring-detail-eyebrow">
                <Cable size={12} />
                <span>{copy.eyebrow}</span>
              </div>
              <h3 className="ring-detail-title">{copy.title}</h3>
              <p className="ring-detail-body">{copy.body}</p>
            </div>

            <div className="ring-dimension-section">
              <div className="ring-dimension-section-title">Learn About</div>
              <div className="ring-pill-row">
                {Object.keys(TOPIC_INFO).map((key) => (
                  <button
                    key={key}
                    className={`ring-pill ${selectedTopic === key ? 'active' : ''}`}
                    onClick={() => handleSelectTopic(key)}
                  >
                    {TOPIC_INFO[key].title}
                  </button>
                ))}
              </div>
            </div>

            <div className="ring-dimension-section">
              <div className="ring-dimension-section-title">Select a Computer</div>
              <div className="ring-pill-row compact">
                {NODES_3D.map((node) => (
                  <button
                    key={node.id}
                    className={`ring-pill ${sourceId === node.id ? 'active' : ''}`}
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
      <div className="ring-toolbar-container">
        <div className="ring-toolbar-panel">
          <button className="ring-toolbar-btn" onClick={handleReset} title="Reset camera and selection">
            <RotateCcw size={15} />
            <span>Reset</span>
          </button>

          <div className="ring-toolbar-divider" />

          <button className="ring-toolbar-btn" onClick={handleZoomIn} title="Zoom in">
            <ZoomIn size={15} />
            <span>Zoom In</span>
          </button>
          <button className="ring-toolbar-btn" onClick={handleZoomOut} title="Zoom out">
            <ZoomOut size={15} />
            <span>Zoom Out</span>
          </button>

          <div className="ring-toolbar-divider" />

          <button
            className={`ring-toolbar-btn ${isAnimating ? 'active' : ''}`}
            onClick={handleSendData}
            disabled={!sourceId || isAnimating}
            title={!sourceId ? 'Select a source computer first' : 'Send data around the ring'}
          >
            <Radio size={15} />
            <span>Send Data</span>
          </button>

          <div className="ring-toolbar-divider" />

          <button
            className="ring-toolbar-btn ring-ai-tutor-btn"
            onClick={handleAskAITutor}
            title="Get help from the AI Tutor on Ring Topology (Computer Networks)"
          >
            <Sparkles size={15} />
            <span>Ask AI Tutor</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export default RingTopologyViewer

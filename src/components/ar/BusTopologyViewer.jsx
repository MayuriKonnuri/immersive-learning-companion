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
  BUS_NODES,
  TOPIC_INFO,
  getTopologyExplorerCopy,
  BUS_TOPOLOGY_SUMMARY,
} from '../../data/busTopologyData'
import { useModuleProgress } from '../../hooks/useModuleProgress'
import './BusTopologyViewer.css'

// ---------------------------------------------------------------------
// Scene geometry — plain numbers/vectors, kept together the same way
// OLAPViewer keeps its cube constants together, so the whole layout can
// be re-tuned in one place.
// ---------------------------------------------------------------------
const BACKBONE_HALF_LENGTH = 4.4
const BACKBONE_RADIUS = 0.1
const TERMINATOR_RADIUS = 0.22
const TERMINATOR_LENGTH = 0.34
const NODE_SIZE = 0.36
const NODE_ORBIT_RADIUS = 1.7
const DROP_RADIUS = 0.035
const PACKET_RADIUS = 0.09

const SIGNAL_SPEED = 3.2 // backbone units per second
const DROP_TRAVEL_MS = 420
const PULSE_MS = 480

const DEFAULT_CAMERA_POSITION = new THREE.Vector3(1.5, 3.3, 8.6)
const DEFAULT_TARGET = new THREE.Vector3(0, 0, 0)

// Every node sits at a different point along X, and — per the spiral
// distribution spec — cycles through 0°/120°/240° around the backbone
// so consecutive nodes land above, and to either lower side, rather
// than all stacking on one flat plane.
const ORBIT_ANGLES_DEG = [0, 120, 240]

const NODES_3D = BUS_NODES.map((node, i) => {
  const t = BUS_NODES.length > 1 ? i / (BUS_NODES.length - 1) : 0.5
  const x = THREE.MathUtils.lerp(-BACKBONE_HALF_LENGTH + 0.9, BACKBONE_HALF_LENGTH - 0.9, t)
  const angleDeg = ORBIT_ANGLES_DEG[i % ORBIT_ANGLES_DEG.length]
  const angle = THREE.MathUtils.degToRad(angleDeg)
  const y = Math.cos(angle) * NODE_ORBIT_RADIUS
  const z = Math.sin(angle) * NODE_ORBIT_RADIUS
  return { ...node, x, y, z }
})

const NODE_BASE_COLOR = 0x2a1745
const NODE_EMISSIVE = 0xd946ef
const NODE_EMISSIVE_BASE = 0.22
const NODE_EMISSIVE_SELECTED = 0.75
const NODE_EMISSIVE_PULSE = 1.5

/** Builds a thin cylinder connecting two arbitrary 3D points — used for
 *  every node's drop cable from the backbone. */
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

/** Small floating text label drawn onto a canvas texture, used sparingly
 *  (backbone / terminators / node names) per the "don't overcrowd with
 *  text" instruction — real depth-tested sprites, not a DOM overlay, so
 *  they correctly hide behind geometry that's in front of them. */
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
 * BusTopologyViewer
 * -------------------
 * The interactive Computer Networks module: a true 3D Bus Topology —
 * a cylindrical backbone running along X, terminators at both ends,
 * and computer nodes distributed in a controlled spiral around the
 * backbone (varying Y/Z, not one flat plane). Built with the same
 * Three.js architecture as OLAPViewer.jsx (scene/camera/renderer/
 * OrbitControls set up directly in this component, geometry math kept
 * in this file, pure content/copy kept in ../../data/busTopologyData.js)
 * so all three AR Lab modules share one consistent pattern.
 */
export const BusTopologyViewer = ({ onBack }) => {
  const containerRef = useRef(null)
  const sceneRef = useRef(null)
  const cameraRef = useRef(null)
  const rendererRef = useRef(null)
  const controlsRef = useRef(null)
  const rafRef = useRef(null)
  const resizeObserverRef = useRef(null)

  const backboneMeshRef = useRef(null)
  const terminatorMeshesRef = useRef([]) // [mesh, mesh]
  const nodeEntriesRef = useRef([]) // [{ mesh, connector, node }]
  const packetsRef = useRef([]) // active traveling signal meshes

  const selectedTopicRef = useRef(null) // kept in sync for use inside timeouts
  const [selectedTopic, setSelectedTopic] = useState(null) // topic key | node id | null
  const reportProgress = useModuleProgress('bus_topology', 'computer_networks')
  const navigate = useNavigate()
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)
  const [isAnimating, setIsAnimating] = useState(false)

  const selectedNode = NODES_3D.find((n) => n.id === selectedTopic) || null
  const copy = getTopologyExplorerCopy(selectedTopic)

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

    // Lighting — same magenta/marigold two-tone key lighting as
    // HeartViewer/OLAPViewer, so the metallic backbone actually shades.
    scene.add(new THREE.AmbientLight(0xffffff, 0.85))
    const magentaLight = new THREE.DirectionalLight(0xd946ef, 1.7)
    magentaLight.position.set(6, 6, 4)
    scene.add(magentaLight)
    const marigoldLight = new THREE.DirectionalLight(0xf59e0b, 1.2)
    marigoldLight.position.set(-5, -3, -4)
    scene.add(marigoldLight)

    // -------------------------------------------------------------
    // Backbone — a long metallic cylinder along the X-axis.
    // -------------------------------------------------------------
    const backboneGeometry = new THREE.CylinderGeometry(
      BACKBONE_RADIUS,
      BACKBONE_RADIUS,
      BACKBONE_HALF_LENGTH * 2,
      28
    )
    const backboneMaterial = new THREE.MeshStandardMaterial({
      color: 0xa21caf,
      metalness: 0.75,
      roughness: 0.22,
      emissive: 0x4c0519,
      emissiveIntensity: 0.4,
    })
    const backboneMesh = new THREE.Mesh(backboneGeometry, backboneMaterial)
    backboneMesh.rotation.z = Math.PI / 2 // default cylinder axis is Y — rotate onto X
    backboneMesh.userData.topic = 'backbone'
    scene.add(backboneMesh)
    backboneMeshRef.current = backboneMesh

    const backboneLabel = makeTextSprite('Bus Backbone')
    backboneLabel.position.set(0, 0.85, 0)
    scene.add(backboneLabel)

    // -------------------------------------------------------------
    // Terminators — thick end caps at both ends of the backbone.
    // -------------------------------------------------------------
    const terminatorGeometry = new THREE.CylinderGeometry(TERMINATOR_RADIUS, TERMINATOR_RADIUS, TERMINATOR_LENGTH, 20)
    const terminatorEdges = new THREE.EdgesGeometry(terminatorGeometry)
    terminatorMeshesRef.current = [-1, 1].map((sign) => {
      const material = new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        metalness: 0.6,
        roughness: 0.3,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.45,
      })
      const mesh = new THREE.Mesh(terminatorGeometry, material)
      mesh.rotation.z = Math.PI / 2
      mesh.position.x = sign * BACKBONE_HALF_LENGTH
      mesh.userData.topic = 'terminator'
      const edges = new THREE.LineSegments(
        terminatorEdges,
        new THREE.LineBasicMaterial({ color: 0xfff7ed, transparent: true, opacity: 0.5 })
      )
      mesh.add(edges)
      scene.add(mesh)

      const label = makeTextSprite('Terminator', { scale: 0.85 })
      label.position.set(sign * BACKBONE_HALF_LENGTH, 0.55, 0)
      scene.add(label)

      return mesh
    })

    // -------------------------------------------------------------
    // Nodes — distributed around the backbone (varying Y/Z), each
    // joined to the backbone by a perpendicular drop-cable connector.
    // -------------------------------------------------------------
    const nodeGeometry = new THREE.BoxGeometry(NODE_SIZE, NODE_SIZE, NODE_SIZE)
    const nodeEdgesGeometry = new THREE.EdgesGeometry(nodeGeometry)
    const connectorMaterialBase = () =>
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.32,
        metalness: 0.1,
        roughness: 0.6,
      })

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
      mesh.userData.topic = node.id

      const edges = new THREE.LineSegments(
        nodeEdgesGeometry,
        new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3 })
      )
      mesh.add(edges)
      scene.add(mesh)

      const connectorMaterial = connectorMaterialBase()
      const connector = makeConnector(
        new THREE.Vector3(node.x, 0, 0),
        new THREE.Vector3(node.x, node.y, node.z),
        DROP_RADIUS,
        connectorMaterial
      )
      scene.add(connector)

      const label = makeTextSprite(node.name, { scale: 0.85 })
      const labelOffset = 0.55
      const dirLen = Math.hypot(node.y, node.z) || 1
      label.position.set(
        node.x,
        node.y + (node.y / dirLen) * labelOffset,
        node.z + (node.z / dirLen) * labelOffset
      )
      scene.add(label)

      return { mesh, connector, node }
    })

    // -------------------------------------------------------------
    // Click-to-select (movement-threshold click, not drag-to-orbit),
    // same pattern as OLAPViewer's raycaster handling.
    // -------------------------------------------------------------
    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    let downX = 0
    let downY = 0

    const selectableMeshes = () => [
      backboneMesh,
      ...terminatorMeshesRef.current,
      ...nodeEntriesRef.current.map((e) => e.mesh),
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
      if (hits.length > 0) {
        const topic = hits[0].object.userData.topic
        if (topic) {
          setSelectedTopic((current) => (current === topic ? null : topic))
        }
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
      fitCameraToAspect(camera, controls, 1.3)
      updateSafeViewOffset(camera, container, true)
      renderer.setSize(w, h)
    }
    resizeObserverRef.current = new ResizeObserver(handleResize)
    resizeObserverRef.current.observe(container)

    // -------------------------------------------------------------
    // Animation loop — drives OrbitControls damping/autoRotate, the
    // render, and (when active) every in-flight signal packet.
    // -------------------------------------------------------------
    const animate = () => {
      rafRef.current = requestAnimationFrame(animate)
      updateSafeViewOffset(camera, container)
      controls.update()
      stepPackets()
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

      backboneGeometry.dispose()
      backboneMaterial.dispose()
      terminatorGeometry.dispose()
      terminatorEdges.dispose()
      terminatorMeshesRef.current.forEach((m) => m.material.dispose())
      nodeGeometry.dispose()
      nodeEdgesGeometry.dispose()
      nodeEntriesRef.current.forEach(({ mesh, connector }) => {
        mesh.material.dispose()
        connector.geometry.dispose()
        connector.material.dispose()
      })

      renderer.dispose()
      if (renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---------------------------------------------------------------------
  // Re-apply selection highlighting whenever selectedTopic changes —
  // same "recompute visual state from source of truth" approach as
  // OLAPViewer's per-cell effect.
  // ---------------------------------------------------------------------
  useEffect(() => {
    const backbone = backboneMeshRef.current
    if (backbone) {
      backbone.material.emissiveIntensity = selectedTopic === 'backbone' ? 0.9 : 0.4
    }
    terminatorMeshesRef.current.forEach((mesh) => {
      mesh.material.emissiveIntensity = selectedTopic === 'terminator' ? 0.9 : 0.45
    })
    nodeEntriesRef.current.forEach(({ mesh, connector, node }) => {
      const isSelected = selectedTopic === node.id
      mesh.material.emissiveIntensity = isSelected ? NODE_EMISSIVE_SELECTED : NODE_EMISSIVE_BASE
      connector.material.opacity = isSelected ? 0.85 : 0.32
      connector.material.color.set(isSelected ? 0xf0abfc : 0xffffff)
    })
  }, [selectedTopic])

  // ---------------------------------------------------------------------
  // Signal packets — advanced once per animation frame from stepPackets(),
  // called inside the render loop above. Kept as a plain ref array (not
  // React state) so packet motion never triggers a re-render.
  // ---------------------------------------------------------------------
  const pulseNode = useCallback((nodeId) => {
    const entry = nodeEntriesRef.current.find((e) => e.node.id === nodeId)
    if (!entry) return
    entry.mesh.material.emissiveIntensity = NODE_EMISSIVE_PULSE
    entry.connector.material.opacity = 0.9
    setTimeout(() => {
      const stillSelected = selectedTopicRef.current === nodeId
      entry.mesh.material.emissiveIntensity = stillSelected ? NODE_EMISSIVE_SELECTED : NODE_EMISSIVE_BASE
      entry.connector.material.opacity = stillSelected ? 0.85 : 0.32
    }, PULSE_MS)
  }, [])

  const spawnDropPacket = useCallback((node) => {
    const scene = sceneRef.current
    if (!scene) return
    const geometry = new THREE.SphereGeometry(PACKET_RADIUS * 0.85, 14, 14)
    const material = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 2,
    })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(node.x, 0, 0)
    scene.add(mesh)
    packetsRef.current.push({
      kind: 'drop',
      mesh,
      from: new THREE.Vector3(node.x, 0, 0),
      to: new THREE.Vector3(node.x, node.y, node.z),
      spawnedAt: performance.now(),
    })
    pulseNode(node.id)
  }, [pulseNode])

  const stepPackets = useCallback(() => {
    const scene = sceneRef.current
    if (!scene || packetsRef.current.length === 0) return

    const now = performance.now()
    const remaining = []

    packetsRef.current.forEach((packet) => {
      if (packet.kind === 'backbone') {
        const elapsed = (now - packet.spawnedAt) / 1000
        packet.mesh.position.x = packet.originX + packet.dir * SIGNAL_SPEED * elapsed

        NODES_3D.forEach((node) => {
          if (node.id === packet.sourceId || packet.crossedIds.has(node.id)) return
          const reached =
            packet.dir < 0 ? packet.mesh.position.x <= node.x : packet.mesh.position.x >= node.x
          if (reached) {
            packet.crossedIds.add(node.id)
            spawnDropPacket(node)
          }
        })

        if (Math.abs(packet.mesh.position.x) >= BACKBONE_HALF_LENGTH + 0.05) {
          scene.remove(packet.mesh)
          packet.mesh.geometry.dispose()
          packet.mesh.material.dispose()
          return // dropped, not kept
        }
        remaining.push(packet)
      } else {
        // 'drop' packet traveling from the backbone out to its node
        const t = Math.min(1, (now - packet.spawnedAt) / DROP_TRAVEL_MS)
        packet.mesh.position.lerpVectors(packet.from, packet.to, t)
        if (t >= 1) {
          scene.remove(packet.mesh)
          packet.mesh.geometry.dispose()
          packet.mesh.material.dispose()
          return
        }
        remaining.push(packet)
      }
    })

    packetsRef.current = remaining
    if (remaining.length === 0) {
      setIsAnimating(false)
    }
  }, [spawnDropPacket])

  const handleSendData = useCallback(() => {
    if (!selectedNode || isAnimating) return
    const scene = sceneRef.current
    if (!scene) return

    setIsAnimating(true)
    const packetGeometry = () => new THREE.SphereGeometry(PACKET_RADIUS, 16, 16)
    const packetMaterial = () =>
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 2 })

    ;[-1, 1].forEach((dir) => {
      const mesh = new THREE.Mesh(packetGeometry(), packetMaterial())
      mesh.position.set(selectedNode.x, 0, 0)
      scene.add(mesh)
      packetsRef.current.push({
        kind: 'backbone',
        mesh,
        dir,
        originX: selectedNode.x,
        sourceId: selectedNode.id,
        crossedIds: new Set(),
        spawnedAt: performance.now(),
      })
    })
    reportProgress('sent_data')
  }, [selectedNode, isAnimating, reportProgress])

  const handleSelectTopic = useCallback(
    (key) => {
      if (isAnimating) return
      setSelectedTopic((current) => (current === key ? null : key))
      reportProgress('selected_node')
    },
    [isAnimating, reportProgress]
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

  const handleReset = useCallback(() => {
    const camera = cameraRef.current
    const controls = controlsRef.current
    if (camera && controls) {
      camera.position.copy(aspectFitPosition(camera, DEFAULT_CAMERA_POSITION, DEFAULT_TARGET))
      controls.target.copy(DEFAULT_TARGET)
      controls.update()
    }
    setSelectedTopic(null)
  }, [])

  // Hands off to the app's existing /ai-tutor route with the current
  // subject/topic as router state — the exact same navigation mechanism
  // the DSA modules (Stack, Queue, Singly Linked List, etc.) use. No new
  // page, no change to the tutor's own chat logic.
  const handleAskAITutor = useCallback(() => {
    navigate('/ai-tutor', { state: { context: { subject: 'Computer Networks', topic: 'Bus Topology' } } })
  }, [navigate])

  return (
    <div className="bus-viewer-wrapper">
      {onBack && (
        <button onClick={onBack} className="bus-back-btn" title="Return to Computer Networks">
          <ArrowLeft size={16} />
          <span>Back to Computer Networks</span>
        </button>
      )}

      <div ref={containerRef} className="bus-canvas-container" />

      {/* Right-side explorer panel */}
      <aside className={`bus-sidebar ${!isSidebarOpen ? 'collapsed' : ''}`}>
        <div className="bus-sidebar-header">
          <button
            className="bus-sidebar-toggle-btn"
            onClick={() => setIsSidebarOpen((v) => !v)}
            title={isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          >
            <BookOpen size={17} color="#d946ef" />
            {isSidebarOpen && <span>Topology Explorer</span>}
          </button>
          {isSidebarOpen && <span className="bus-sidebar-count-badge">6 nodes</span>}
        </div>

        {isSidebarOpen && (
          <div className="bus-sidebar-content">
            <p className="bus-summary">{BUS_TOPOLOGY_SUMMARY}</p>

            <div className={`bus-detail-card ${selectedTopic ? 'active' : ''}`}>
              <div className="bus-detail-eyebrow">
                <Cable size={12} />
                <span>{copy.eyebrow}</span>
              </div>
              <h3 className="bus-detail-title">{copy.title}</h3>
              <p className="bus-detail-body">{copy.body}</p>
            </div>

            <div className="bus-dimension-section">
              <div className="bus-dimension-section-title">Learn About</div>
              <div className="bus-pill-row">
                {Object.keys(TOPIC_INFO).map((key) => (
                  <button
                    key={key}
                    className={`bus-pill ${selectedTopic === key ? 'active' : ''}`}
                    onClick={() => handleSelectTopic(key)}
                  >
                    {TOPIC_INFO[key].title}
                  </button>
                ))}
              </div>
            </div>

            <div className="bus-dimension-section">
              <div className="bus-dimension-section-title">Select a Computer</div>
              <div className="bus-pill-row compact">
                {NODES_3D.map((node) => (
                  <button
                    key={node.id}
                    className={`bus-pill ${selectedTopic === node.id ? 'active' : ''}`}
                    onClick={() => handleSelectTopic(node.id)}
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
      <div className="bus-toolbar-container">
        <div className="bus-toolbar-panel">
          <button className="bus-toolbar-btn" onClick={handleReset} title="Reset camera and selection">
            <RotateCcw size={15} />
            <span>Reset</span>
          </button>

          <div className="bus-toolbar-divider" />

          <button className="bus-toolbar-btn" onClick={handleZoomIn} title="Zoom in">
            <ZoomIn size={15} />
            <span>Zoom In</span>
          </button>
          <button className="bus-toolbar-btn" onClick={handleZoomOut} title="Zoom out">
            <ZoomOut size={15} />
            <span>Zoom Out</span>
          </button>

          <div className="bus-toolbar-divider" />

          <button
            className={`bus-toolbar-btn ${isAnimating ? 'active' : ''}`}
            onClick={handleSendData}
            disabled={!selectedNode || isAnimating}
            title={!selectedNode ? 'Select a computer first' : 'Simulate a signal on the bus'}
          >
            <Radio size={15} />
            <span>Send Data</span>
          </button>

          <div className="bus-toolbar-divider" />

          <button
            className="bus-toolbar-btn bus-ai-tutor-btn"
            onClick={handleAskAITutor}
            title="Get help from the AI Tutor on Bus Topology (Computer Networks)"
          >
            <Sparkles size={15} />
            <span>Ask AI Tutor</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export default BusTopologyViewer

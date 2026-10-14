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
  STAR_NODES,
  TOPIC_INFO,
  getTopologyExplorerCopy,
  STAR_TOPOLOGY_SUMMARY,
} from '../../data/starTopologyData'
import { useModuleProgress } from '../../hooks/useModuleProgress'
import './StarTopologyViewer.css'

// ---------------------------------------------------------------------
// Scene geometry — plain numbers, kept together the same way
// BusTopologyViewer keeps its backbone constants together, so the whole
// layout can be re-tuned in one place.
// ---------------------------------------------------------------------
const HUB_RADIUS = 0.42
const NODE_SIZE = 0.36
const NODE_ORBIT_RADIUS = 3.2
const CABLE_RADIUS = 0.035
const PACKET_RADIUS = 0.09

const SIGNAL_SPEED = 4.2 // units per second along a spoke
const PULSE_MS = 480

const DEFAULT_CAMERA_POSITION = new THREE.Vector3(0, 4.2, 8.4)
const DEFAULT_TARGET = new THREE.Vector3(0, 0, 0)

// Six nodes arranged symmetrically in a flat radial circle around the
// hub — a star topology's defining trait is that every link is a direct
// point-to-point spoke back to one center, so (unlike Bus Topology's
// spiral) all nodes sit on the same plane for maximum clarity.
const NODES_3D = STAR_NODES.map((node, i) => {
  const angle = (i / STAR_NODES.length) * Math.PI * 2
  const x = Math.cos(angle) * NODE_ORBIT_RADIUS
  const z = Math.sin(angle) * NODE_ORBIT_RADIUS
  return { ...node, x, y: 0, z, angle }
})

const NODE_BASE_COLOR = 0x2a1745
const NODE_EMISSIVE = 0xd946ef
const NODE_EMISSIVE_BASE = 0.22
const NODE_EMISSIVE_SELECTED = 0.75
const NODE_EMISSIVE_PULSE = 1.5

/** Builds a thin cylinder connecting two arbitrary 3D points — used for
 *  every node's direct spoke cable back to the hub. */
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

/** Small floating text label drawn onto a canvas texture — same
 *  technique as BusTopologyViewer's pill-shaped labels, reused here so
 *  both Computer Networks modules look identical at a glance. */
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
 * StarTopologyViewer
 * --------------------
 * The Computer Networks module for a Star Topology: a central hub with
 * six computer nodes arranged radially around it, each joined to the
 * hub by its own direct spoke cable (no node-to-node links). Built with
 * the same Three.js architecture as BusTopologyViewer.jsx (scene/camera/
 * renderer/OrbitControls set up in this component, geometry math kept
 * here, pure content/copy kept in ../../data/starTopologyData.js) so
 * every AR Lab module shares one consistent pattern.
 */
export const StarTopologyViewer = ({ onBack }) => {
  const containerRef = useRef(null)
  const sceneRef = useRef(null)
  const cameraRef = useRef(null)
  const rendererRef = useRef(null)
  const controlsRef = useRef(null)
  const rafRef = useRef(null)
  const resizeObserverRef = useRef(null)

  const hubMeshRef = useRef(null)
  const nodeEntriesRef = useRef([]) // [{ mesh, connector, node }]
  const packetsRef = useRef([]) // active traveling signal meshes

  const selectedTopicRef = useRef(null) // kept in sync for use inside timeouts
  const [selectedTopic, setSelectedTopic] = useState(null) // topic key | node id | 'hub' | null
  const reportProgress = useModuleProgress('star_topology', 'computer_networks')
  const navigate = useNavigate()
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)
  const [isAnimating, setIsAnimating] = useState(false)

  const selectedNode = NODES_3D.find((n) => n.id === selectedTopic) || null
  const copy = getTopologyExplorerCopy(selectedTopic === 'hub' ? 'hub' : selectedTopic)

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
    // other AR Lab module, so the metallic hub actually shades.
    scene.add(new THREE.AmbientLight(0xffffff, 0.85))
    const magentaLight = new THREE.DirectionalLight(0xd946ef, 1.7)
    magentaLight.position.set(6, 6, 4)
    scene.add(magentaLight)
    const marigoldLight = new THREE.DirectionalLight(0xf59e0b, 1.2)
    marigoldLight.position.set(-5, -3, -4)
    scene.add(marigoldLight)

    // -------------------------------------------------------------
    // Central Hub / Switch — a distinct metallic sphere at the origin.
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
    hubMesh.userData.topic = 'hub'
    scene.add(hubMesh)
    hubMeshRef.current = hubMesh

    const hubEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(HUB_RADIUS * 1.18, 0)),
      new THREE.LineBasicMaterial({ color: 0xf0abfc, transparent: true, opacity: 0.35 })
    )
    hubMesh.add(hubEdges)

    const hubLabel = makeTextSprite('Central Hub')
    hubLabel.position.set(0, HUB_RADIUS + 0.5, 0)
    scene.add(hubLabel)

    // -------------------------------------------------------------
    // Nodes — arranged radially around the hub, each joined to the hub
    // by its own direct spoke connector (no node-to-node links).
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
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(node.x, node.y, node.z),
        CABLE_RADIUS,
        connectorMaterial
      )
      scene.add(connector)

      const label = makeTextSprite(node.name, { scale: 0.85 })
      label.position.set(node.x, node.y + 0.55, node.z)
      scene.add(label)

      return { mesh, connector, node }
    })

    // -------------------------------------------------------------
    // Click-to-select (movement-threshold click, not drag-to-orbit),
    // same pattern as BusTopologyViewer's raycaster handling.
    // -------------------------------------------------------------
    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    let downX = 0
    let downY = 0

    const selectableMeshes = () => [hubMesh, ...nodeEntriesRef.current.map((e) => e.mesh)]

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
      fitCameraToAspect(camera, controls)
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

      hubGeometry.dispose()
      hubMaterial.dispose()
      hubEdges.geometry.dispose()
      hubEdges.material.dispose()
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
  // BusTopologyViewer/OLAPViewer.
  // ---------------------------------------------------------------------
  useEffect(() => {
    const hub = hubMeshRef.current
    if (hub) {
      hub.material.emissiveIntensity = selectedTopic === 'hub' ? 0.9 : 0.4
    }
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
  //
  // A star topology's defining behavior: a packet travels from the
  // source node straight to the hub, and only once it arrives does the
  // hub relay a second packet onward to the destination — it never goes
  // node-to-node directly, unlike Bus Topology's shared-cable broadcast.
  // ---------------------------------------------------------------------
  const pulseMesh = useCallback((entryOrHub, topicKey) => {
    const mesh = entryOrHub.mesh
    const connector = entryOrHub.connector
    mesh.material.emissiveIntensity = NODE_EMISSIVE_PULSE
    if (connector) connector.material.opacity = 0.9
    setTimeout(() => {
      const stillSelected = selectedTopicRef.current === topicKey
      mesh.material.emissiveIntensity = stillSelected
        ? topicKey === 'hub'
          ? 0.9
          : NODE_EMISSIVE_SELECTED
        : topicKey === 'hub'
          ? 0.4
          : NODE_EMISSIVE_BASE
      if (connector) connector.material.opacity = stillSelected ? 0.85 : 0.32
    }, PULSE_MS)
  }, [])

  const spawnRelayPacket = useCallback((fromNode, toNode) => {
    const scene = sceneRef.current
    if (!scene) return
    const geometry = new THREE.SphereGeometry(PACKET_RADIUS, 16, 16)
    const material = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 2,
    })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(0, 0, 0)
    scene.add(mesh)
    packetsRef.current.push({
      kind: 'relay',
      mesh,
      from: new THREE.Vector3(0, 0, 0),
      to: new THREE.Vector3(toNode.x, toNode.y, toNode.z),
      spawnedAt: performance.now(),
    })
  }, [])

  const stepPackets = useCallback(() => {
    const scene = sceneRef.current
    if (!scene || packetsRef.current.length === 0) return

    const now = performance.now()
    const remaining = []

    packetsRef.current.forEach((packet) => {
      const elapsed = now - packet.spawnedAt
      const distance = packet.from.distanceTo(packet.to)
      const durationMs = (distance / SIGNAL_SPEED) * 1000
      const t = Math.min(1, elapsed / Math.max(durationMs, 1))
      packet.mesh.position.lerpVectors(packet.from, packet.to, t)

      if (t >= 1) {
        scene.remove(packet.mesh)
        packet.mesh.geometry.dispose()
        packet.mesh.material.dispose()

        if (packet.kind === 'inbound') {
          // Reached the hub — pulse it, then relay onward to the destination.
          const hubEntry = { mesh: hubMeshRef.current }
          pulseMesh(hubEntry, 'hub')
          spawnRelayPacket(packet.sourceNode, packet.destNode)
        } else if (packet.kind === 'relay') {
          // Reached the destination node — pulse it, transmission complete.
          const destEntry = nodeEntriesRef.current.find((e) => e.node.id === packet.destNode?.id)
          if (destEntry) pulseMesh(destEntry, destEntry.node.id)
        }
        return
      }
      remaining.push(packet)
    })

    packetsRef.current = remaining
    if (remaining.length === 0) {
      setIsAnimating(false)
    }
  }, [pulseMesh, spawnRelayPacket])

  const handleSendData = useCallback(() => {
    if (!selectedNode || isAnimating) return
    const scene = sceneRef.current
    if (!scene) return

    // Send from the selected computer to the "next" computer around the
    // circle, via the hub — demonstrates the hub-relay behavior clearly
    // without needing a second explicit destination picker.
    const sourceIndex = NODES_3D.findIndex((n) => n.id === selectedNode.id)
    const destNode = NODES_3D[(sourceIndex + 1) % NODES_3D.length]

    setIsAnimating(true)
    const geometry = new THREE.SphereGeometry(PACKET_RADIUS, 16, 16)
    const material = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 2 })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(selectedNode.x, selectedNode.y, selectedNode.z)
    scene.add(mesh)
    packetsRef.current.push({
      kind: 'inbound',
      mesh,
      from: new THREE.Vector3(selectedNode.x, selectedNode.y, selectedNode.z),
      to: new THREE.Vector3(0, 0, 0),
      sourceNode: selectedNode,
      destNode,
      spawnedAt: performance.now(),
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
    navigate('/ai-tutor', { state: { context: { subject: 'Computer Networks', topic: 'Star Topology' } } })
  }, [navigate])

  return (
    <div className="star-viewer-wrapper">
      {onBack && (
        <button onClick={onBack} className="star-back-btn" title="Return to Computer Networks">
          <ArrowLeft size={16} />
          <span>Back to Computer Networks</span>
        </button>
      )}

      <div ref={containerRef} className="star-canvas-container" />

      {/* Right-side explorer panel */}
      <aside className={`star-sidebar ${!isSidebarOpen ? 'collapsed' : ''}`}>
        <div className="star-sidebar-header">
          <button
            className="star-sidebar-toggle-btn"
            onClick={() => setIsSidebarOpen((v) => !v)}
            title={isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          >
            <BookOpen size={17} color="#d946ef" />
            {isSidebarOpen && <span>Topology Explorer</span>}
          </button>
          {isSidebarOpen && <span className="star-sidebar-count-badge">6 nodes</span>}
        </div>

        {isSidebarOpen && (
          <div className="star-sidebar-content">
            <p className="star-summary">{STAR_TOPOLOGY_SUMMARY}</p>

            <div className={`star-detail-card ${selectedTopic ? 'active' : ''}`}>
              <div className="star-detail-eyebrow">
                <Cable size={12} />
                <span>{copy.eyebrow}</span>
              </div>
              <h3 className="star-detail-title">{copy.title}</h3>
              <p className="star-detail-body">{copy.body}</p>
            </div>

            <div className="star-dimension-section">
              <div className="star-dimension-section-title">Learn About</div>
              <div className="star-pill-row">
                {Object.keys(TOPIC_INFO).map((key) => (
                  <button
                    key={key}
                    className={`star-pill ${selectedTopic === key ? 'active' : ''}`}
                    onClick={() => handleSelectTopic(key)}
                  >
                    {TOPIC_INFO[key].title}
                  </button>
                ))}
              </div>
            </div>

            <div className="star-dimension-section">
              <div className="star-dimension-section-title">Select a Computer</div>
              <div className="star-pill-row compact">
                <button
                  className={`star-pill ${selectedTopic === 'hub' ? 'active' : ''}`}
                  onClick={() => handleSelectTopic('hub')}
                >
                  Central Hub
                </button>
                {NODES_3D.map((node) => (
                  <button
                    key={node.id}
                    className={`star-pill ${selectedTopic === node.id ? 'active' : ''}`}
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
      <div className="star-toolbar-container">
        <div className="star-toolbar-panel">
          <button className="star-toolbar-btn" onClick={handleReset} title="Reset camera and selection">
            <RotateCcw size={15} />
            <span>Reset</span>
          </button>

          <div className="star-toolbar-divider" />

          <button className="star-toolbar-btn" onClick={handleZoomIn} title="Zoom in">
            <ZoomIn size={15} />
            <span>Zoom In</span>
          </button>
          <button className="star-toolbar-btn" onClick={handleZoomOut} title="Zoom out">
            <ZoomOut size={15} />
            <span>Zoom Out</span>
          </button>

          <div className="star-toolbar-divider" />

          <button
            className={`star-toolbar-btn ${isAnimating ? 'active' : ''}`}
            onClick={handleSendData}
            disabled={!selectedNode || isAnimating}
            title={!selectedNode ? 'Select a computer first' : 'Send data through the hub'}
          >
            <Radio size={15} />
            <span>Send Data</span>
          </button>

          <div className="star-toolbar-divider" />

          <button
            className="star-toolbar-btn star-ai-tutor-btn"
            onClick={handleAskAITutor}
            title="Get help from the AI Tutor on Star Topology (Computer Networks)"
          >
            <Sparkles size={15} />
            <span>Ask AI Tutor</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export default StarTopologyViewer

/**
 * Mesh Topology data model — plain JS, framework-agnostic (no React or
 * Three.js imports), mirroring the same separation-of-concerns pattern as
 * ../ringTopologyData.js / ../starTopologyData.js: pure data + pure lookup
 * functions, kept apart from the component that renders and animates them.
 */

/**
 * The six client computers. Their 3D positions live in
 * MeshTopologyViewer.jsx (that's presentation, not content) — this just
 * names each node, same split as every other Computer Networks module.
 */
export const MESH_NODES = [
  { id: 'node-a', name: 'Computer A' },
  { id: 'node-b', name: 'Computer B' },
  { id: 'node-c', name: 'Computer C' },
  { id: 'node-d', name: 'Computer D' },
  { id: 'node-e', name: 'Computer E' },
  { id: 'node-f', name: 'Computer F' },
]

/**
 * The three "learn about" topics, plus per-node info, all addressed by a
 * single `selectedTopic` key so the sidebar's explanation card and the
 * "Learn about" quick-select list share one piece of state — the same
 * pattern every other AR Lab Computer Networks module uses.
 */
export const TOPIC_INFO = {
  full_vs_partial: {
    eyebrow: 'Two Flavors',
    title: 'Full vs Partial Mesh',
    body:
      'A Full Mesh links every computer directly to every other computer — for N computers that\u2019s N(N-1)/2 cables (15 for these six). A Partial Mesh keeps only the links that matter most, trading some redundancy for far less cabling.',
  },
  redundant_paths: {
    eyebrow: 'Why It\u2019s Resilient',
    title: 'Redundant Paths',
    body:
      'Because most computers have more than one cable, data can usually reach its destination even if a link goes down. If the direct path between two computers fails, the network can automatically re-route through a neighbor instead.',
  },
  routing_overhead: {
    eyebrow: 'The Trade-off',
    title: 'Routing & Overhead',
    body:
      'All that redundancy isn\u2019t free: every extra cable is more hardware to install and maintain, and every node needs to keep track of multiple possible routes to its neighbors, which adds management overhead as the network grows.',
  },
}

export function getNodeInfo(node) {
  return {
    eyebrow: 'Selected Computer',
    title: node.name,
    body: `${node.name} has a direct cable to several other computers in the mesh. Select a second computer to send data between them.`,
  }
}

export function getEdgeInfo(fromNode, toNode, isBroken, isCritical) {
  return {
    eyebrow: isBroken ? 'Link Severed' : isCritical ? 'Critical Link' : 'Redundant Link',
    title: `${fromNode.name} \u2194 ${toNode.name}`,
    body: isBroken
      ? `This cable has been severed. Any data sent between ${fromNode.name} and ${toNode.name} now has to find another path through the mesh, if one still exists.`
      : `A direct cable connects ${fromNode.name} and ${toNode.name}. Click it again to simulate this link failing and see how the network responds.`,
  }
}

/**
 * getTopologyExplorerCopy
 * -------------------------
 * `selection` is either a topic key (one of TOPIC_INFO's keys), a node id,
 * or null. Returns the { eyebrow, title, body } shown in the right-side
 * panel.
 */
export function getTopologyExplorerCopy(selection) {
  if (!selection) {
    return {
      eyebrow: 'Get started',
      title: 'Explore the Mesh Topology',
      body:
        'Click any two computers to send data between them, or click a cable to simulate that link failing — the mesh will try to route around it. Switch between Full Mesh and Partial Mesh to compare how much redundancy each design keeps.',
    }
  }
  if (TOPIC_INFO[selection]) return TOPIC_INFO[selection]
  const node = MESH_NODES.find((n) => n.id === selection)
  if (node) return getNodeInfo(node)
  return getTopologyExplorerCopy(null)
}

export const MESH_TOPOLOGY_SUMMARY =
  'In a mesh topology, computers connect directly to multiple (or, in a Full Mesh, every) other computer. The extra cabling buys maximum redundancy and fault tolerance: if one link goes down, data can usually still get through another way.'

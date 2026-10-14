/**
 * Ring Topology data model — plain JS, framework-agnostic (no React or
 * Three.js imports), mirroring the same separation-of-concerns pattern as
 * ../starTopologyData.js / ../busTopologyData.js: pure data + pure lookup
 * functions, kept apart from the component that renders and animates them.
 */

/**
 * The six client computers arranged around the ring. Positioning itself
 * lives in RingTopologyViewer.jsx (it's presentation, not content) — this
 * just names each node, in ring order (A connects to B, B to C, ... F
 * back to A).
 */
export const RING_NODES = [
  { id: 'node-a', name: 'Computer A' },
  { id: 'node-b', name: 'Computer B' },
  { id: 'node-c', name: 'Computer C' },
  { id: 'node-d', name: 'Computer D' },
  { id: 'node-e', name: 'Computer E' },
  { id: 'node-f', name: 'Computer F' },
]

/**
 * The three "learn about" topics, plus per-node and per-link info, all
 * addressed by a single `selectedTopic` key so the sidebar's explanation
 * card and every quick-select list share one piece of state — the same
 * pattern StarTopologyViewer/BusTopologyViewer use for their own
 * selections.
 */
export const TOPIC_INFO = {
  token_passing: {
    eyebrow: 'How Access Works',
    title: 'Token Passing',
    body:
      'A small special signal called a token continuously circulates the ring. A computer can only transmit data once it holds the token, which prevents two computers from sending at the same time and colliding.',
  },
  unidirectional_loop: {
    eyebrow: 'The Shape',
    title: 'Unidirectional Loop',
    body:
      'Every computer connects to exactly two neighbors, forming one continuous loop. Data normally travels around the ring in a single fixed direction, passing through every computer in between on its way to the destination.',
  },
  point_to_point: {
    eyebrow: 'How They Connect',
    title: 'Point-to-Point Links',
    body:
      "Each computer is wired directly to just the next computer in the ring — there's no shared cable and no central hub. If one link breaks, the loop is cut and data can no longer complete the circle.",
  },
}

export function getNodeInfo(node) {
  return {
    eyebrow: 'Connected Node',
    title: node.name,
    body: `${node.name} receives data from the computer before it in the ring and repeats it on to the computer after it — every node acts as a small relay for its neighbors.`,
  }
}

export function getEdgeInfo(fromNode, toNode, isBroken) {
  return {
    eyebrow: isBroken ? 'Broken Link' : 'Point-to-Point Link',
    title: `${fromNode.name} \u2194 ${toNode.name}`,
    body: isBroken
      ? `This link is now broken. Data traveling around the ring can no longer pass from ${fromNode.name} to ${toNode.name} — in a simple ring, that single break stops data from completing the loop. Click the link again to repair it.`
      : `A dedicated cable carries data directly from ${fromNode.name} to ${toNode.name}, one hop in the ring's fixed direction. Click this link to simulate it breaking.`,
  }
}

/**
 * getTopologyExplorerCopy
 * -------------------------
 * `selection` is a topic key, a node id, an edge key ('edge-<index>'), or
 * null. Callers resolve edge keys themselves (since that needs the live
 * broken-link state) and pass the resolved copy straight through.
 */
export function getTopologyExplorerCopy(selection) {
  if (!selection) {
    return {
      eyebrow: 'Get started',
      title: 'Explore the Ring Topology',
      body:
        'Click a computer or a link to learn what it does. Select a source, then a destination, to watch data hop around the ring — or click a link to simulate a broken connection.',
    }
  }
  if (TOPIC_INFO[selection]) return TOPIC_INFO[selection]
  const node = RING_NODES.find((n) => n.id === selection)
  if (node) return getNodeInfo(node)
  return getTopologyExplorerCopy(null)
}

export const RING_TOPOLOGY_SUMMARY =
  'In a ring topology, every device connects to exactly two neighbors, forming one continuous closed loop — data travels from computer to computer around the ring until it reaches its destination.'

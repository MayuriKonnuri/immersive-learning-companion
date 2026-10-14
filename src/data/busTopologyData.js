/**
 * Bus Topology data model — plain JS, framework-agnostic (no React or
 * Three.js imports), mirroring the same separation-of-concerns pattern
 * as ../olapData.js: pure data + pure lookup functions, kept apart from
 * the component that renders and animates them.
 */

/**
 * The computers/nodes hanging off the shared backbone cable. Alternating
 * `side` values are what let the diagram draw half the nodes above the
 * cable and half below, matching the classic bus-topology sketch.
 */
export const BUS_NODES = [
  { id: 'node-a', name: 'Computer A', side: 'top' },
  { id: 'node-b', name: 'Computer B', side: 'bottom' },
  { id: 'node-c', name: 'Computer C', side: 'top' },
  { id: 'node-d', name: 'Computer D', side: 'bottom' },
  { id: 'node-e', name: 'Computer E', side: 'top' },
  { id: 'node-f', name: 'Computer F', side: 'bottom' },
]

/**
 * The four "learn about" topics, plus per-node info, all addressed by a
 * single `selectedTopic` key so the sidebar's explanation card and the
 * "Learn about" quick-select list share one piece of state — the same
 * pattern OLAPViewer uses for its dimension selection.
 */
export const TOPIC_INFO = {
  backbone: {
    eyebrow: 'Shared Medium',
    title: 'Backbone Cable',
    body:
      'The backbone is the single cable that every device shares. All data placed on it travels along its full length, in both directions, so every connected device can potentially see it.',
  },
  terminator: {
    eyebrow: 'End of the Line',
    title: 'Terminators',
    body:
      'A terminator sits at each end of the backbone and absorbs the signal when it arrives. Without one, a signal would bounce back down the cable and collide with new data — so both ends must always be terminated.',
  },
  medium: {
    eyebrow: 'How It Works',
    title: 'Shared Communication Medium',
    body:
      'Because every device is attached to the same cable, only one device can transmit at a time — the rest have to wait their turn or risk their signals colliding on the wire.',
  },
}

export function getNodeInfo(node) {
  return {
    eyebrow: 'Connected Node',
    title: node.name,
    body: `${node.name} connects to the shared backbone through a short drop line called a tap. It listens to every signal that passes but only keeps the ones addressed to it.`,
  }
}

/**
 * getTopologyExplorerCopy
 * -------------------------
 * `selection` is either a topic key ('backbone' | 'terminator' | 'medium'),
 * a node id, or null. Returns the { eyebrow, title, body } shown in the
 * right-side panel.
 */
export function getTopologyExplorerCopy(selection) {
  if (!selection) {
    return {
      eyebrow: 'Get started',
      title: 'Explore the Bus Topology',
      body:
        'Click a computer, the backbone cable, or a terminator to learn what it does — or press Send Data to watch a signal travel across the network.',
    }
  }
  if (TOPIC_INFO[selection]) return TOPIC_INFO[selection]
  const node = BUS_NODES.find((n) => n.id === selection)
  if (node) return getNodeInfo(node)
  return getTopologyExplorerCopy(null)
}

export const BUS_TOPOLOGY_SUMMARY =
  'In a bus topology, all devices are connected to a single shared communication cable called the backbone.'

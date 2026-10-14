/**
 * Star Topology data model — plain JS, framework-agnostic (no React or
 * Three.js imports), mirroring the same separation-of-concerns pattern
 * as ../busTopologyData.js: pure data + pure lookup functions, kept
 * apart from the component that renders and animates them.
 */

/**
 * The six client computers arranged radially around the central hub.
 * Positioning itself lives in StarTopologyViewer.jsx (it's presentation,
 * not content) — this just names each node.
 */
export const STAR_NODES = [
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
 * pattern BusTopologyViewer/OLAPViewer use for their own selections.
 */
export const TOPIC_INFO = {
  hub: {
    eyebrow: 'The Center',
    title: 'Central Hub / Switch',
    body:
      'Every computer connects directly to this central device. It receives data from one computer and forwards it on to the computer it was meant for, rather than every device sharing one cable.',
  },
  links: {
    eyebrow: 'How They Connect',
    title: 'Point-to-Point Links',
    body:
      'Each computer has its own private cable running straight to the hub — no two computers share a link. If one cable is damaged, only that single computer loses its connection.',
  },
  control: {
    eyebrow: 'How It Works',
    title: 'Centralized Control',
    body:
      "Because all traffic passes through the hub, it can manage the whole network from one place — but it's also the single point of failure: if the hub goes down, every computer loses the network.",
  },
}

export function getNodeInfo(node) {
  return {
    eyebrow: 'Connected Node',
    title: node.name,
    body: `${node.name} reaches every other computer only through the central hub — there is no direct cable to any other computer on this network.`,
  }
}

/**
 * getTopologyExplorerCopy
 * -------------------------
 * `selection` is either a topic key ('hub' | 'links' | 'control'),
 * a node id, or null. Returns the { eyebrow, title, body } shown in the
 * right-side panel.
 */
export function getTopologyExplorerCopy(selection) {
  if (!selection) {
    return {
      eyebrow: 'Get started',
      title: 'Explore the Star Topology',
      body:
        'Click a computer or the central hub to learn what it does — or press Send Data to watch a signal travel from one computer, through the hub, to another.',
    }
  }
  if (TOPIC_INFO[selection]) return TOPIC_INFO[selection]
  const node = STAR_NODES.find((n) => n.id === selection)
  if (node) return getNodeInfo(node)
  return getTopologyExplorerCopy(null)
}

export const STAR_TOPOLOGY_SUMMARY =
  'In a star topology, every device connects directly to one central hub or switch — there are no direct links between the computers themselves.'

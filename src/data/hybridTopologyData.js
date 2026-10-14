/**
 * Hybrid Topology data model — plain JS, framework-agnostic (no React or
 * Three.js imports), mirroring the same separation-of-concerns pattern as
 * ../starTopologyData.js / ../ringTopologyData.js / ../busTopologyData.js:
 * pure data + pure lookup functions, kept apart from the component that
 * renders and animates them.
 *
 * A Hybrid Topology combines two or more distinct topologies into one
 * network so each sub-network can keep the strengths (and the isolated
 * failure domain) of its own shape, joined by a single backbone bridge.
 * This module models two selectable combinations:
 *   - Star-Ring Hybrid: Cluster A (Star) <-> Cluster B (Ring)
 *   - Star-Bus Hybrid:  Cluster A (Star) <-> Cluster B (Bus)
 * Cluster A's shape never changes between modes — only Cluster B's does
 * — which is what the "Hybrid Combination" toggle switches between.
 */

export const HYBRID_MODES = {
  STAR_RING: 'star_ring',
  STAR_BUS: 'star_bus',
}

export const HYBRID_MODE_LABEL = {
  [HYBRID_MODES.STAR_RING]: 'Star-Ring Hybrid',
  [HYBRID_MODES.STAR_BUS]: 'Star-Bus Hybrid',
}

/** Cluster A never changes shape: 4 clients around a central switch/hub. */
export const CLUSTER_A_NODES = [
  { id: 'a-client-1', name: 'A-Client 1' },
  { id: 'a-client-2', name: 'A-Client 2' },
  { id: 'a-client-3', name: 'A-Client 3' },
  { id: 'a-client-4', name: 'A-Client 4' },
]
export const CLUSTER_A_HUB = { id: 'a-hub', name: 'Core Switch / Bridge' }

/** Cluster B, Star-Ring mode: 4 clients in a closed loop. Node 0 doubles
 *  as the ring's gateway — the one node the backbone bridge lands on. */
export const CLUSTER_B_RING_NODES = [
  { id: 'b-ring-gateway', name: 'Ring Gateway' },
  { id: 'b-ring-2', name: 'B-Client 2' },
  { id: 'b-ring-3', name: 'B-Client 3' },
  { id: 'b-ring-4', name: 'B-Client 4' },
]

/** Cluster B, Star-Bus mode: 4 clients tapped onto one shared backbone
 *  rail. Node 0 doubles as the bus's gateway drop, closest to the bridge. */
export const CLUSTER_B_BUS_NODES = [
  { id: 'b-bus-gateway', name: 'Bus Gateway' },
  { id: 'b-bus-2', name: 'B-Client 2' },
  { id: 'b-bus-3', name: 'B-Client 3' },
  { id: 'b-bus-4', name: 'B-Client 4' },
]

export function getClusterBNodes(mode) {
  return mode === HYBRID_MODES.STAR_BUS ? CLUSTER_B_BUS_NODES : CLUSTER_B_RING_NODES
}

/**
 * The four "Learn About" topics from the spec, addressed by a single
 * `selectedTopic` key so the sidebar's explanation card and every
 * quick-select list share one piece of state — same pattern every other
 * AR Lab topology module uses.
 */
export const TOPIC_INFO = {
  star_ring_combination: {
    eyebrow: 'Combination',
    title: 'Star-Ring Combination',
    body:
      "Cluster A's star (every client wired straight to a central switch) is bridged to Cluster B's ring (clients wired only to their two neighbors in a closed loop). Each half keeps its own native behavior — the star's direct hub relay, the ring's one-directional hop — while the bridge lets traffic cross between them.",
  },
  star_bus_combination: {
    eyebrow: 'Combination',
    title: 'Star-Bus Combination',
    body:
      "Switch the Hybrid Combination toggle and Cluster B reshapes into a bus: its four clients tap onto one shared backbone rail instead of a loop. Cluster A's star half is unaffected — only Cluster B's internal wiring and its native broadcast behavior change.",
  },
  inter_cluster_bridges: {
    eyebrow: 'The Backbone',
    title: 'Inter-Cluster Bridges',
    body:
      "A single high-capacity trunk cable — the backbone bridge — is the only path between the two sub-networks. It runs from Cluster A's central hub to Cluster B's gateway node, arcing above the ground plane so it reads clearly apart from each cluster's own internal cabling.",
  },
  fault_isolation: {
    eyebrow: 'Resilience',
    title: 'Fault Isolation',
    body:
      "A hybrid topology's key benefit: failures stay contained to where they happen. Sever an internal ring link and only that hop is affected — the ring reroutes the other way around while Cluster A keeps running untouched. Sever the backbone bridge and the two clusters simply stop talking to each other, but each keeps operating fully on its own.",
  },
}

/** Quick-select entries for "Select a Sub-Network". */
export const SUBNET_INFO = {
  'cluster-a': {
    eyebrow: 'Sub-Network A',
    title: 'Cluster A (Star)',
    body: 'Four clients wired directly to Cluster A\u2019s central switch. Any client-to-client traffic inside this cluster is relayed once through that hub.',
  },
  'cluster-b': {
    eyebrow: 'Sub-Network B',
    title: (mode) => (mode === HYBRID_MODES.STAR_BUS ? 'Cluster B (Bus)' : 'Cluster B (Ring)'),
    body: (mode) =>
      mode === HYBRID_MODES.STAR_BUS
        ? 'Four clients tapped onto one shared backbone rail. Any client\u2019s transmission travels the length of the rail so every other client on it can hear it.'
        : 'Four clients wired only to their two neighbors, forming one closed loop. Traffic hops node-to-node around the ring until it reaches its destination.',
  },
  'core-backbone': {
    eyebrow: 'Core Interconnect',
    title: 'Core Backbone',
    body: 'The single trunk cable bridging Cluster A\u2019s hub to Cluster B\u2019s gateway. All cross-cluster traffic, in both directions, travels this one link.',
  },
}

export function getNodeInfo(node, clusterLabel) {
  return {
    eyebrow: clusterLabel,
    title: node.name,
    body: `${node.name} is a client on ${clusterLabel}. Select another client — in the same cluster or the other one — then use the toolbar to send data between them.`,
  }
}

export function getHubInfo() {
  return {
    eyebrow: 'Cluster A Core',
    title: CLUSTER_A_HUB.name,
    body: "Cluster A's central switch. Every A-side client connects directly to it, and it's also the anchor point for the backbone bridge into Cluster B.",
  }
}

export function getBackboneInfo(isDown) {
  return {
    eyebrow: isDown ? 'Cross-Cluster Link Down' : 'Core Interconnect',
    title: 'Backbone Bridge',
    body: isDown
      ? 'The backbone bridge is currently severed. Cluster A and Cluster B can no longer exchange data, but each sub-network keeps operating normally on its own — this is fault isolation in action. Click the bridge again to repair it.'
      : "This high-capacity trunk cable is the only path between Cluster A and Cluster B. Click it to simulate a cross-cluster failure, or use \u2018Send Cross-Cluster Data\u2019 to watch a packet cross it.",
  }
}

export function getRingEdgeInfo(fromNode, toNode, isBroken) {
  return {
    eyebrow: isBroken ? 'Broken Ring Link' : 'Ring Link',
    title: `${fromNode.name} \u2194 ${toNode.name}`,
    body: isBroken
      ? `This ring link is broken. Traffic that would cross from ${fromNode.name} to ${toNode.name} now re-routes the other way around Cluster B's loop instead \u2014 Cluster A is unaffected. Click the link again to repair it.`
      : `A dedicated hop in Cluster B's ring, from ${fromNode.name} to ${toNode.name}. Click to simulate this link failing.`,
  }
}

/**
 * getTopologyExplorerCopy
 * -------------------------
 * `selection` is a topic key, a node id, 'a-hub', 'backbone', a ring edge
 * key ('ring-edge-<index>'), a subnet key, or null. Anything that needs
 * live state (broken links, current mode) is resolved by the caller and
 * passed straight through.
 */
export function getTopologyExplorerCopy(selection, mode) {
  if (!selection) {
    return {
      eyebrow: 'Get started',
      title: 'Explore the Hybrid Topology',
      body:
        'Click any client, hub, link, or the backbone bridge to learn what it does. Pick a source client and a destination client, then send data between them \u2014 within a cluster, or across the bridge.',
    }
  }
  if (TOPIC_INFO[selection]) return TOPIC_INFO[selection]
  if (SUBNET_INFO[selection]) {
    const entry = SUBNET_INFO[selection]
    return {
      eyebrow: entry.eyebrow,
      title: typeof entry.title === 'function' ? entry.title(mode) : entry.title,
      body: typeof entry.body === 'function' ? entry.body(mode) : entry.body,
    }
  }
  if (selection === 'a-hub') return getHubInfo()
  const aNode = CLUSTER_A_NODES.find((n) => n.id === selection)
  if (aNode) return getNodeInfo(aNode, 'Cluster A (Star)')
  const bNodes = getClusterBNodes(mode)
  const bNode = bNodes.find((n) => n.id === selection)
  if (bNode) return getNodeInfo(bNode, mode === HYBRID_MODES.STAR_BUS ? 'Cluster B (Bus)' : 'Cluster B (Ring)')
  return getTopologyExplorerCopy(null, mode)
}

export const HYBRID_TOPOLOGY_SUMMARY =
  'A hybrid topology combines two or more distinct topologies \u2014 here, a Star cluster and a Ring or Bus cluster \u2014 into a single network joined by one backbone bridge. Each cluster keeps its own internal behavior and its own isolated failure domain, so a fault in one rarely affects the other.'

export const NODE_COUNT = CLUSTER_A_NODES.length + 1 /* hub */ + CLUSTER_B_RING_NODES.length

/**
 * Singly Linked List data model — plain JS, framework-agnostic (no React
 * or Three.js imports), mirroring the same separation-of-concerns
 * pattern as ./dequeData.js and ./priorityQueueData.js: pure data + pure
 * logic, kept apart from the component that renders and animates it.
 *
 * Unlike every queue-family module so far (Stack, Simple Queue, Circular
 * Queue, Priority Queue, Deque), a linked list is not stored as a fixed
 * array of slots. It is a genuine linked structure: each node holds a
 * `nextId` — a reference to another node, not an array index — and the
 * only entry point is `headId`. Order is never stored directly; it only
 * ever exists as the result of walking `nextId` from `headId`, exactly
 * like a real singly linked list (see spec section 21/22). Every
 * function below is pure — it takes a `list` and returns a new `list` —
 * so the component can verify the exact same logic with a plain
 * Node.js/console simulation before ever touching Three.js, the same
 * way circularQueueData's / dequeData's index math was verified.
 */

/**
 * Soft rendering ceiling for the 3D lane — a real linked list has no
 * capacity, but the 3D scene needs a manageable maximum node count, the
 * same way every other DSA module's ring/lane has a fixed CAPACITY.
 * Insert beyond this shows a "maximum visual capacity" message instead
 * of adding another node.
 */
export const LINKED_LIST_CAPACITY = 8

export const LINKED_LIST_SUMMARY =
  'A singly linked list is a chain of nodes where each node stores a value and a reference to the NEXT node — not a fixed array of slots. HEAD points to the first node; the last node\u2019s NEXT points to NULL. Nodes do not need to sit next to each other in memory — the NEXT references are what make it a list at all.'

/**
 * The five "learn about" topics, addressed by a single `selectedTopic`
 * key so the sidebar's explanation card and the quick-select pill list
 * share one piece of state — the same pattern every other DSA module's
 * TOPIC_INFO/getXExplorerCopy uses.
 */
export const TOPIC_INFO = {
  node: {
    eyebrow: 'The Building Block',
    title: 'Node = Data + Next',
    body:
      'Every node stores two things: its DATA, and a NEXT reference pointing at another node (or at NULL, if it\u2019s the last one). Nothing else connects the nodes together — no shared array, no fixed positions in memory.',
  },
  head: {
    eyebrow: 'The Entry Point',
    title: 'HEAD',
    body:
      'HEAD is a reference to the first node — it\u2019s how every operation finds its way into the list at all. Insert at Beginning always makes the new node the new HEAD; Delete at Beginning always moves HEAD to the next node.',
  },
  next: {
    eyebrow: 'The Connection',
    title: 'NEXT and NULL',
    body:
      'NEXT is what makes this a "linked" list rather than a plain array \u2014 each node points to the next one by reference. The last node\u2019s NEXT is NULL, which is how a traversal knows it has reached the end.',
  },
  insert: {
    eyebrow: 'Adding a Node',
    title: 'Insertion Relinks Pointers',
    body:
      'Insert at Beginning sets the new node\u2019s NEXT to the old HEAD, then moves HEAD to the new node. Insert at End walks to the last node and points its NEXT at the new node. Insert at Position walks to the node just before that position and splices the new node in between \u2014 no node ever moves, only NEXT references change.',
  },
  delete: {
    eyebrow: 'Removing a Node',
    title: 'Deletion Reconnects Pointers',
    body:
      'Delete at Beginning moves HEAD to the second node. Delete at End (or at any position) finds the node just before the one being removed and points its NEXT at whatever the removed node\u2019s NEXT was \u2014 bypassing the deleted node completely.',
  },
}

/**
 * getLinkedListExplorerCopy
 * ---------------------------
 * `selection` is a topic key ('node' | 'head' | 'next' | 'insert' |
 * 'delete') or null. Returns the { eyebrow, title, body } shown in the
 * right-side panel.
 */
export function getLinkedListExplorerCopy(selection) {
  if (!selection) {
    return {
      eyebrow: 'Get started',
      title: 'Explore the Linked List',
      body:
        'Enter a value and try Insert Beginning, Insert End, or Insert at Position to build the list, click any node to inspect it, or press Traverse to follow HEAD \u2192 NEXT \u2192 \u2026 \u2192 NULL step by step \u2014 or select a topic below to learn what it means.',
    }
  }
  if (TOPIC_INFO[selection]) return TOPIC_INFO[selection]
  return getLinkedListExplorerCopy(null)
}

/** A fresh, empty list: no nodes, HEAD points at nothing. */
export function createEmptyList() {
  return { headId: null, nodes: {} }
}

/** Number of nodes currently in the list. */
export function getSize(list) {
  return Object.keys(list.nodes).length
}

/**
 * toOrderedArray
 * ----------------
 * The ONLY place node order comes from: start at `headId` and follow
 * `nextId` until it runs out. This is exactly what a real traversal
 * does, and it's what the component calls to decide where each node
 * renders in the 3D lane and what "position" (1-indexed) a node has.
 * Guards against a corrupted/circular `nextId` chain by refusing to
 * revisit a node, so a bug elsewhere can never hang the renderer.
 */
export function toOrderedArray(list) {
  const order = []
  const seen = new Set()
  let currentId = list.headId
  while (currentId !== null && currentId !== undefined && !seen.has(currentId)) {
    const node = list.nodes[currentId]
    if (!node) break
    seen.add(currentId)
    order.push(node)
    currentId = node.nextId
  }
  return order
}

/** Insert at Beginning: newNode.next = head; head = newNode — exactly
 *  the spec's own pseudocode, nothing added. */
export function insertAtBeginning(list, id, value) {
  const nodes = { ...list.nodes, [id]: { id, value, nextId: list.headId } }
  return { headId: id, nodes }
}

/** Insert at End: walk to the last node (or, if the list is empty, this
 *  degrades to Insert at Beginning) and point its NEXT at the new node. */
export function insertAtEnd(list, id, value) {
  if (list.headId === null) return insertAtBeginning(list, id, value)
  const order = toOrderedArray(list)
  const last = order[order.length - 1]
  const nodes = {
    ...list.nodes,
    [last.id]: { ...last, nextId: id },
    [id]: { id, value, nextId: null },
  }
  return { headId: list.headId, nodes }
}

/**
 * Insert at Position (1-indexed: position 1 = new HEAD, position
 * size+1 = new tail). Returns { ok: false, error } for an invalid
 * position instead of throwing, so the caller can show a friendly
 * message per spec section 14, never a crash.
 */
export function insertAtPosition(list, id, value, position) {
  const size = getSize(list)
  if (!Number.isInteger(position) || position < 1 || position > size + 1) {
    return { ok: false, error: `Invalid position \u2014 must be between 1 and ${size + 1}.` }
  }
  if (position === 1) return { ok: true, list: insertAtBeginning(list, id, value) }
  const order = toOrderedArray(list)
  const prev = order[position - 2] // the node currently AT `position - 1`
  const nodes = {
    ...list.nodes,
    [prev.id]: { ...prev, nextId: id },
    [id]: { id, value, nextId: prev.nextId },
  }
  return { ok: true, list: { headId: list.headId, nodes } }
}

/** Delete at Beginning: head = head.next. */
export function deleteAtBeginning(list) {
  if (list.headId === null) return { ok: false, error: 'List is empty.' }
  const head = list.nodes[list.headId]
  const nodes = { ...list.nodes }
  delete nodes[head.id]
  return { ok: true, removedValue: head.value, list: { headId: head.nextId, nodes } }
}

/** Delete at End: find the node just before the last one and set its
 *  NEXT to null \u2014 that node becomes the new last node. */
export function deleteAtEnd(list) {
  if (list.headId === null) return { ok: false, error: 'List is empty.' }
  const order = toOrderedArray(list)
  const last = order[order.length - 1]
  const nodes = { ...list.nodes }
  delete nodes[last.id]
  if (order.length === 1) {
    return { ok: true, removedValue: last.value, list: { headId: null, nodes } }
  }
  const prev = order[order.length - 2]
  nodes[prev.id] = { ...prev, nextId: null }
  return { ok: true, removedValue: last.value, list: { headId: list.headId, nodes } }
}

/**
 * Delete at Position (1-indexed). The node before the deleted one
 * bypasses it: previous.next = current.next \u2014 exactly the spec's own
 * pseudocode.
 */
export function deleteAtPosition(list, position) {
  const size = getSize(list)
  if (!Number.isInteger(position) || position < 1 || position > size) {
    return { ok: false, error: `Invalid position \u2014 must be between 1 and ${size}.` }
  }
  if (position === 1) return deleteAtBeginning(list)
  const order = toOrderedArray(list)
  const prev = order[position - 2]
  const current = order[position - 1]
  const nodes = { ...list.nodes }
  delete nodes[current.id]
  nodes[prev.id] = { ...prev, nextId: current.nextId }
  return { ok: true, removedValue: current.value, list: { headId: list.headId, nodes } }
}

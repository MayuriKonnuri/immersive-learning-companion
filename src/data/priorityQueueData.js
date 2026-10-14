/**
 * Priority Queue data model — plain JS, framework-agnostic (no React or
 * Three.js imports), mirroring the same separation-of-concerns pattern
 * as ./queueData.js and ./circularQueueData.js: pure data + pure lookup
 * functions, kept apart from the component that renders and animates
 * them.
 *
 * Unlike Simple Queue / Circular Queue (where removal order is decided
 * purely by arrival time), a Priority Queue's removal order is decided
 * by a `priority` field carried on every element, with arrival time
 * (`insertionOrder`) only used to break ties between equal priorities.
 * comparePriorityQueueElements/insertionIndexFor below are the ONE place
 * that rule is implemented, so the visual order and the logical order
 * can never drift apart (see section 26 of the spec: "Do not rely only
 * on the visual order").
 */

/**
 * Priority Queue capacity is student-configurable at runtime (see the
 * "Size" control in PriorityQueueViewer's toolbar, the same pattern
 * Stack/Queue/Circular Queue use) — only the bounds and the starting
 * value are fixed. Slot 0 (the highest-priority position) is always
 * anchored at the same physical step, so — like Simple Queue — growing
 * or shrinking capacity only ever extends/retracts the staircase past
 * the last occupied step, never repositions an existing element.
 */
export const MIN_PRIORITY_QUEUE_CAPACITY = 4
export const MAX_PRIORITY_QUEUE_CAPACITY = 10
export const DEFAULT_PRIORITY_QUEUE_CAPACITY = 6

export const PRIORITY_QUEUE_SUMMARY =
  'A priority queue holds elements ordered by priority rather than by arrival time. A smaller priority number means a higher priority. New elements are inserted directly into their correct priority position, and only the highest-priority element — never simply the one inserted first — can be removed. When two elements share the same priority, whichever one was inserted first is removed first: FIFO only breaks ties within the same priority level.'

/**
 * Convention used consistently everywhere in this module (inputs,
 * labels, messages): Priority 1 is the HIGHEST priority. Larger numbers
 * are lower priority.
 */
export const PRIORITY_RULE_HEADLINE = 'Higher priority = Smaller priority number'
export const PRIORITY_RULE_STEPS = [
  'Higher priority → served first',
  'Same priority → FIFO order',
]

/**
 * The five "learn about" topics, addressed by a single `selectedTopic`
 * key so the sidebar's explanation card and the quick-select pill list
 * share one piece of state — the same pattern TOPIC_INFO/getQueueExplorerCopy
 * use in queueData.js. `priority` and `fifo` together are the concept
 * this module exists to teach: priority decides order first, FIFO only
 * ever breaks a tie.
 */
export const TOPIC_INFO = {
  insert: {
    eyebrow: 'Add an Element',
    title: 'Insert',
    body:
      'Insert adds a new element wherever its priority belongs — not at the rear. Every element with a smaller priority number stays ahead of it, and every element with a larger (or equal, later-arriving) priority number stays behind it.',
  },
  remove: {
    eyebrow: 'Remove an Element',
    title: 'Remove (Dequeue)',
    body:
      'Remove always takes the element with the highest priority — the smallest priority number currently in the queue — never simply the element that was inserted first. Removing from an empty priority queue is called an underflow.',
  },
  peek: {
    eyebrow: 'Look Without Removing',
    title: 'Peek (Next)',
    body:
      'Peek reads the value and priority of the element that would be removed next, without changing the queue at all. It answers "what would Remove take right now?" without actually removing anything.',
  },
  priority: {
    eyebrow: 'The Core Rule',
    title: 'Priority Comes First',
    body:
      'A smaller priority number means a higher priority. Priority 1 is served before Priority 2, which is served before Priority 3 — regardless of the order those elements were inserted in.',
  },
  fifo: {
    eyebrow: 'Breaking Ties',
    title: 'FIFO Among Equal Priorities',
    body:
      'When two or more elements share the same priority, whichever one was inserted first is removed first — the same FIFO rule Simple Queue uses everywhere, but here it only ever applies within one priority level.',
  },
}

/**
 * getPriorityQueueExplorerCopy
 * ------------------------------
 * `selection` is a topic key ('insert' | 'remove' | 'peek' | 'priority' |
 * 'fifo') or null. Returns the { eyebrow, title, body } shown in the
 * right-side panel.
 */
export function getPriorityQueueExplorerCopy(selection) {
  if (!selection) {
    return {
      eyebrow: 'Get started',
      title: 'Explore the Priority Queue',
      body:
        'Enter a value and a priority (1 = highest) and press Insert, press Remove to take out the highest-priority element, or press Peek to see what would be removed next — or select a topic below to learn what it means.',
    }
  }
  if (TOPIC_INFO[selection]) return TOPIC_INFO[selection]
  return getPriorityQueueExplorerCopy(null)
}

/**
 * comparePriorityQueueElements
 * ------------------------------
 * The single source of truth for ordering: smaller `priority` sorts
 * first (Priority 1 before Priority 2); when two elements share the
 * same priority, the smaller `insertionOrder` (the one inserted
 * earlier) sorts first. Every element carries { value, priority,
 * insertionOrder } (see spec section 26) so this comparison never needs
 * anything else.
 */
export function comparePriorityQueueElements(a, b) {
  if (a.priority !== b.priority) return a.priority - b.priority
  return a.insertionOrder - b.insertionOrder
}

/**
 * insertionIndexFor
 * -------------------
 * Given `elements` already kept in sorted order (see
 * comparePriorityQueueElements) and a new `candidate` element, returns
 * the index the candidate should be spliced into to keep that order —
 * i.e. the position right before the first existing element the
 * candidate must come before. Because `candidate.insertionOrder` is
 * always larger than every existing element's, ties on `priority` are
 * resolved correctly: the candidate lands AFTER every existing element
 * of the same priority (FIFO), never before.
 */
export function insertionIndexFor(elements, candidate) {
  for (let i = 0; i < elements.length; i += 1) {
    if (comparePriorityQueueElements(candidate, elements[i]) < 0) {
      return i
    }
  }
  return elements.length
}

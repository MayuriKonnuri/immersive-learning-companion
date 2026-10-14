/**
 * Double-Ended Queue (Deque) data model — plain JS, framework-agnostic
 * (no React or Three.js imports), mirroring the same separation-of-
 * concerns pattern as ./queueData.js and ./priorityQueueData.js: pure
 * data + pure lookup functions, kept apart from the component that
 * renders and animates them.
 *
 * The one thing that makes a Deque a Deque (and not "Linear Queue with
 * extra buttons") is that BOTH front and rear are active ends: Insert
 * Front / Delete Front operate on the front end, and Insert Rear /
 * Delete Rear operate on the rear end — a Simple Queue only ever
 * inserts at the rear and removes at the front. Visually the Deque is a
 * single horizontal lane, exactly like Linear Queue, with FRONT always
 * anchored at the lane's leftmost occupied slot and REAR at its
 * rightmost occupied slot.
 */

/**
 * Deque capacity is student-configurable at runtime (see the "Size"
 * control in DequeViewer's toolbar — the same pattern Simple Queue and
 * Priority Queue use), so there is no single fixed capacity constant —
 * only the bounds and the starting value.
 */
export const MIN_DEQUE_CAPACITY = 4
export const MAX_DEQUE_CAPACITY = 9
export const DEFAULT_DEQUE_CAPACITY = 6

export const DEQUE_SUMMARY =
  'A deque (double-ended queue) allows insertion and deletion from BOTH ends. Insert Front and Delete Front operate on the FRONT end; Insert Rear and Delete Rear operate on the REAR end. Unlike a Simple Queue — which can only insert at the rear and remove at the front — a deque can behave like a stack, a queue, or something in between, depending purely on which operations you choose to use.'

/**
 * The five "learn about" topics, addressed by a single `selectedTopic`
 * key so the sidebar's explanation card and the quick-select pill list
 * share one piece of state — the same pattern TOPIC_INFO/
 * getQueueExplorerCopy use in queueData.js. `bothEnds` is the concept
 * this module exists to teach: unlike every other queue variant, both
 * ends are genuinely active.
 */
export const TOPIC_INFO = {
  insertFront: {
    eyebrow: 'Add at the Front',
    title: 'Insert Front',
    body:
      'Insert Front adds a new element before the current front element. It becomes the new FRONT of the deque. If the deque is already at capacity, this is a Deque Overflow.',
  },
  insertRear: {
    eyebrow: 'Add at the Rear',
    title: 'Insert Rear',
    body:
      'Insert Rear adds a new element after the current rear element. It becomes the new REAR of the deque. If the deque is already at capacity, this is a Deque Overflow.',
  },
  deleteFront: {
    eyebrow: 'Remove from the Front',
    title: 'Delete Front',
    body:
      'Delete Front removes the current front element. Whichever element was next in line becomes the new FRONT. Deleting from an empty deque is called a Deque Underflow.',
  },
  deleteRear: {
    eyebrow: 'Remove from the Rear',
    title: 'Delete Rear',
    body:
      'Delete Rear removes the current rear element. Whichever element was second-to-last becomes the new REAR. Deleting from an empty deque is called a Deque Underflow.',
  },
  bothEnds: {
    eyebrow: 'The Core Rule',
    title: 'Both Ends Are Active',
    body:
      'A Simple Queue only ever inserts at the rear and removes at the front. A deque drops that restriction entirely — Insert Front, Insert Rear, Delete Front, and Delete Rear are all valid operations, and either end can grow or shrink independently of the other.',
  },
}

/**
 * getDequeExplorerCopy
 * -----------------------
 * `selection` is a topic key ('insertFront' | 'insertRear' |
 * 'deleteFront' | 'deleteRear' | 'bothEnds') or null. Returns the
 * { eyebrow, title, body } shown in the right-side panel.
 */
export function getDequeExplorerCopy(selection) {
  if (!selection) {
    return {
      eyebrow: 'Get started',
      title: 'Explore the Deque',
      body:
        'Enter a value and try Insert Front or Insert Rear to add it at either end, Delete Front or Delete Rear to remove from either end, or Peek Front / Peek Rear to look without removing — or select a topic below to learn what it means.',
    }
  }
  if (TOPIC_INFO[selection]) return TOPIC_INFO[selection]
  return getDequeExplorerCopy(null)
}

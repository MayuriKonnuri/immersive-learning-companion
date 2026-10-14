/**
 * Circular Queue data model — plain JS, framework-agnostic (no React or
 * Three.js imports), mirroring the same separation-of-concerns pattern
 * as ./queueData.js and ./stackData.js: pure data + pure lookup
 * functions, kept apart from the component that renders and animates
 * them.
 */

/**
 * Circular Queue capacity is student-configurable at runtime (see the
 * "Size" control in CircularQueueViewer's toolbar, the same pattern
 * Stack/Queue use) — only the bounds and the starting value are fixed.
 * Unlike Stack/Queue, every slot's position depends on the CURRENT
 * capacity (the angle between slots is 2π / capacity), so
 * CircularQueueViewer only allows changing size while the queue is
 * completely empty — see the comment on handleCapacityChange there for
 * why that's a deliberate, structural decision rather than a missing
 * feature.
 */
export const MIN_CIRCULAR_QUEUE_CAPACITY = 4
export const MAX_CIRCULAR_QUEUE_CAPACITY = 10
export const DEFAULT_CIRCULAR_QUEUE_CAPACITY = 6

export const CIRCULAR_QUEUE_SUMMARY =
  'A circular queue holds a fixed number of slots arranged in a ring. New elements still join at the REAR and only the FRONT can be removed, but once REAR reaches the last slot it wraps back around to slot 0 and reuses any freed space — nothing is ever shifted, and no space goes to waste.'

/**
 * The five "learn about" topics, addressed by a single `selectedTopic`
 * key so the sidebar's explanation card and the quick-select pill list
 * share one piece of state — the same pattern TOPIC_INFO/getQueueExplorerCopy
 * use in queueData.js. `wraparound` is the one concept unique to this
 * module — it's the entire reason Circular Queue exists as a distinct
 * data structure from Simple Queue.
 */
export const TOPIC_INFO = {
  enqueue: {
    eyebrow: 'Add an Element',
    title: 'Enqueue',
    body:
      'Enqueue places a new element into the slot REAR currently points to, then moves REAR one slot forward — wrapping back to slot 0 if it just filled the last slot. It only fails when every slot is already occupied.',
  },
  dequeue: {
    eyebrow: 'Remove an Element',
    title: 'Dequeue',
    body:
      'Dequeue empties the slot FRONT currently points to, then moves FRONT one slot forward — wrapping back to slot 0 the same way REAR does. That freed slot stays exactly where it is, ready for a future Enqueue to reuse.',
  },
  peek: {
    eyebrow: 'Look Without Removing',
    title: 'Peek (Front)',
    body:
      'Peek reads the value sitting in the FRONT slot without moving FRONT or changing anything else. It answers "what would Dequeue remove right now?" without actually removing it.',
  },
  wraparound: {
    eyebrow: 'What Makes It Circular',
    title: 'Wrap-Around',
    body:
      'When FRONT or REAR steps past the last slot (index Capacity − 1), it wraps back to slot 0 instead of running off the end — nextIndex = (index + 1) % capacity. This is how a circular queue reuses slots that Simple Queue would just leave empty forever.',
  },
  fifo: {
    eyebrow: 'The Core Rule',
    title: 'FIFO — First In, First Out',
    body:
      'Even though FRONT and REAR travel around the ring, removal order never changes: whatever was enqueued first is always dequeued first. The ring changes where elements live — never the order they leave in.',
  },
}

/**
 * getCircularQueueExplorerCopy
 * ------------------------------
 * `selection` is a topic key ('enqueue' | 'dequeue' | 'peek' |
 * 'wraparound' | 'fifo') or null. Returns the { eyebrow, title, body }
 * shown in the right-side panel.
 */
export function getCircularQueueExplorerCopy(selection) {
  if (!selection) {
    return {
      eyebrow: 'Get started',
      title: 'Explore the Circular Queue',
      body:
        'Enter a value and press Enqueue to add it at REAR, press Dequeue to remove the FRONT element, or press Peek to see the front value — or select a topic below to learn what it means. Fill the ring, dequeue a couple of slots, then enqueue again to watch REAR wrap around and reuse them.',
    }
  }
  if (TOPIC_INFO[selection]) return TOPIC_INFO[selection]
  return getCircularQueueExplorerCopy(null)
}

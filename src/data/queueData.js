/**
 * Queue data model — plain JS, framework-agnostic (no React or Three.js
 * imports), mirroring the same separation-of-concerns pattern as
 * ./stackData.js: pure data + pure lookup functions, kept apart from the
 * component that renders and animates them.
 */

/**
 * Queue capacity is student-configurable at runtime (see the "Size"
 * control in QueueViewer's toolbar, the same pattern StackViewer uses),
 * so there is no longer a single fixed MAX_QUEUE_SIZE — only the bounds
 * and the starting value.
 */
export const MIN_QUEUE_CAPACITY = 3
export const MAX_QUEUE_CAPACITY = 12
export const DEFAULT_QUEUE_CAPACITY = 8

export const QUEUE_SUMMARY =
  'A queue holds elements in one line. New elements always join at the REAR, and only the element at the FRONT can ever be removed. The first element enqueued is always the first one dequeued — that rule is called FIFO (First In, First Out).'

/**
 * The four "learn about" topics, addressed by a single `selectedTopic`
 * key so the sidebar's explanation card and the quick-select pill list
 * share one piece of state — the same pattern TOPIC_INFO/getStackExplorerCopy
 * use in stackData.js.
 */
export const TOPIC_INFO = {
  enqueue: {
    eyebrow: 'Add an Element',
    title: 'Enqueue',
    body:
      'Enqueue adds a new element to the REAR of the queue — the end furthest from the front. Every existing element stays exactly where it is; only the rear grows to make room for the newcomer.',
  },
  dequeue: {
    eyebrow: 'Remove an Element',
    title: 'Dequeue',
    body:
      'Dequeue removes only the element at the FRONT — never one from the middle or rear. Whatever was enqueued second becomes the new front. Dequeuing an empty queue is called an underflow.',
  },
  peek: {
    eyebrow: 'Look Without Removing',
    title: 'Peek (Front)',
    body:
      'Peek reads the value of the FRONT element without changing the queue at all. It answers "what would Dequeue remove right now?" without actually removing anything.',
  },
  fifo: {
    eyebrow: 'The Core Rule',
    title: 'FIFO — First In, First Out',
    body:
      'Whatever element was enqueued first is always the first one to leave. Enqueue 10, then 20, then 30, and Dequeue returns 10 first, then 20, then 30 — the same order they arrived in.',
  },
}

/**
 * getQueueExplorerCopy
 * ----------------------
 * `selection` is a topic key ('enqueue' | 'dequeue' | 'peek' | 'fifo') or
 * null. Returns the { eyebrow, title, body } shown in the right-side
 * panel.
 */
export function getQueueExplorerCopy(selection) {
  if (!selection) {
    return {
      eyebrow: 'Get started',
      title: 'Explore the Queue',
      body:
        'Enter a value and press Enqueue to add it to the rear, press Dequeue to remove the front element, or press Peek to see what the front element is — or select a topic below to learn what it means.',
    }
  }
  if (TOPIC_INFO[selection]) return TOPIC_INFO[selection]
  return getQueueExplorerCopy(null)
}

/**
 * Stack data model — plain JS, framework-agnostic (no React or Three.js
 * imports), mirroring the same separation-of-concerns pattern as
 * ../busTopologyData.js: pure data + pure lookup functions, kept apart
 * from the component that renders and animates them.
 */

/**
 * Stack capacity is student-configurable at runtime (see the "Stack
 * Size" control in StackViewer's toolbar), so there is no longer a
 * single fixed MAX_STACK_SIZE — only the bounds and the starting
 * value. StackViewer keeps the live value in a `capacity` state and
 * passes it through to every geometry calculation.
 */
export const MIN_STACK_CAPACITY = 3
export const MAX_STACK_CAPACITY = 12
export const DEFAULT_STACK_CAPACITY = 8

export const STACK_SUMMARY =
  'A stack holds elements in one column, and only the top of that column can be touched. The last element pushed on is always the first one popped off — that rule is called LIFO (Last In, First Out).'

/**
 * The four "learn about" topics, addressed by a single `selectedTopic`
 * key so the sidebar's explanation card and the quick-select pill list
 * share one piece of state — the same pattern TOPIC_INFO/getTopologyExplorerCopy
 * use in busTopologyData.js.
 */
export const TOPIC_INFO = {
  push: {
    eyebrow: 'Add an Element',
    title: 'Push',
    body:
      'Push adds a new element to the very top of the stack. Every existing element stays exactly where it is — only the top changes, and the new element becomes the one an observer would touch next.',
  },
  pop: {
    eyebrow: 'Remove an Element',
    title: 'Pop',
    body:
      'Pop removes only the topmost element — never one from the middle or bottom. Whatever was pushed second-to-last then becomes the new top. Popping an empty stack is called an underflow.',
  },
  peek: {
    eyebrow: 'Look Without Removing',
    title: 'Peek (Top)',
    body:
      'Peek reads the value of the top element without changing the stack at all. It answers "what would Pop remove right now?" without actually removing anything.',
  },
  lifo: {
    eyebrow: 'The Core Rule',
    title: 'LIFO — Last In, First Out',
    body:
      'Whatever element was pushed most recently is always the first one to come back off. Push 10, then 20, then 30, and Pop returns 30 first, then 20, then 10 — the reverse of the order they arrived in.',
  },
}

/**
 * getStackExplorerCopy
 * ----------------------
 * `selection` is a topic key ('push' | 'pop' | 'peek' | 'lifo') or null.
 * Returns the { eyebrow, title, body } shown in the right-side panel.
 */
export function getStackExplorerCopy(selection) {
  if (!selection) {
    return {
      eyebrow: 'Get started',
      title: 'Explore the Stack',
      body:
        'Enter a value and press Push to add it to the top, press Pop to remove the top element, or press Peek to see what the top element is — or select a topic below to learn what it means.',
    }
  }
  if (TOPIC_INFO[selection]) return TOPIC_INFO[selection]
  return getStackExplorerCopy(null)
}

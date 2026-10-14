/**
 * Fibonacci Series Using Recursion — data model
 * ------------------------------------------------
 * Plain JS, framework-agnostic (no React or Three.js imports), mirroring
 * the same separation-of-concerns pattern as ./linkedListData.js and
 * ./stackData.js: pure data + pure logic, kept apart from the component
 * that renders and animates it.
 *
 * `buildRecursionTree(n)` is the ONE authoritative recursive calculation
 * for this module (spec section 21/22) — it actually runs the naive
 * recursive Fibonacci algorithm and records every call it makes. Every
 * other feature of the viewer (the 3D tree, node labels, the Current
 * Call panel, the return/unwinding animation, and the statistics
 * section) reads from the object this returns. Nothing about the tree
 * or the numbers is ever hand-authored separately.
 */

/**
 * Soft rendering ceiling — naive recursive Fibonacci makes 2*F(n+1)-1
 * calls, so it explodes exponentially. n = 10 already means 177 nodes;
 * anything larger stops being a readable 3D tree. This mirrors every
 * other DSA module's fixed CAPACITY on its 3D lane/chamber.
 */
export const MAX_VISUAL_N = 10
export const MIN_VISUAL_N = 0
export const DEFAULT_N = 5

export const FIBONACCI_SUMMARY =
  'The Fibonacci sequence is defined by F(n) = F(n-1) + F(n-2), with base cases F(0) = 0 and F(1) = 1. A naive recursive implementation re-derives that definition literally — every call that is not a base case spawns two smaller calls of its own, all the way down to F(0) or F(1), and then the results travel back up the same calls that made them.'

/**
 * The four "learn about" topics, addressed by a single `selectedTopic`
 * key so the sidebar's explanation card and the quick-select pill list
 * share one piece of state — the same pattern every other DSA module's
 * TOPIC_INFO / getXExplorerCopy uses.
 */
export const TOPIC_INFO = {
  recurrence: {
    eyebrow: 'The Recursive Rule',
    title: 'F(n) = F(n-1) + F(n-2)',
    body:
      'Every call that isn\u2019t a base case is defined purely in terms of two smaller calls of the very same function. F(n) never computes anything itself \u2014 it just asks F(n-1) and F(n-2) for their answers and adds them together.',
  },
  base_case: {
    eyebrow: 'Where Recursion Stops',
    title: 'Base Cases: F(0) = 0, F(1) = 1',
    body:
      'Without a base case a recursive function would call itself forever. F(0) and F(1) are the two cases small enough to answer directly, with no further recursive calls \u2014 they are what every branch of the tree eventually bottoms out at.',
  },
  call_tree: {
    eyebrow: 'One Call, Two Children',
    title: 'The Call Tree Branches in Two',
    body:
      'Because F(n) makes two recursive calls instead of one, the calls form a tree, not a line. The SAME value of n can be requested by more than one branch \u2014 for example F(3) is computed separately inside both F(5)\u2019s and F(4)\u2019s subtrees \u2014 which is exactly why this approach gets so expensive.',
  },
  unwinding: {
    eyebrow: 'Returning Upward',
    title: 'Unwinding the Stack',
    body:
      'Once a call reaches a base case it returns immediately. A parent call cannot finish until BOTH of its children have returned \u2014 so results travel back up the tree from the base cases toward the root, the reverse order of how the calls were made.',
  },
  complexity: {
    eyebrow: 'Why This Gets Slow',
    title: 'O(2\u207f) Time, O(n) Space',
    body:
      'Naive recursive Fibonacci makes roughly 2\u00d7F(n+1)-1 calls \u2014 exponential in n \u2014 because many subproblems (like F(3) above) are recomputed from scratch every time they\u2019re needed instead of being reused. Space is only O(n) though, since at any single moment only one root-to-leaf chain of calls is actually waiting on the call stack.',
  },
}

/**
 * getFibonacciExplorerCopy
 * ---------------------------
 * `selection` is a topic key or null. Returns the { eyebrow, title,
 * body } shown in the right-side panel.
 */
export function getFibonacciExplorerCopy(selection) {
  if (!selection || !TOPIC_INFO[selection]) {
    return {
      eyebrow: 'Fibonacci Using Recursion',
      title: 'Watch a Recursive Definition Unfold',
      body: 'Select a node in the tree, or a topic below, to see how F(n) = F(n-1) + F(n-2) actually plays out call by call.',
    }
  }
  return TOPIC_INFO[selection]
}

/**
 * buildRecursionTree(n)
 * ------------------------
 * Actually runs naive recursive Fibonacci for the given n, recording
 * every call as a node. Returns:
 *
 *   rootId      — id of the F(n) call itself
 *   nodesById   — { [id]: RecursionCallNode }
 *   callOrder   — ids in the order each call is FIRST entered (pre-order
 *                 / "recursion going down")
 *   returnOrder — ids in the order each call actually returns a value
 *                 (post-order / "unwinding back up")
 *   stats       — { input, result, totalCalls, maxDepth, baseCases }
 *
 * RecursionCallNode shape (spec section 22):
 *   id, n, parentId, childIds, depth, isBaseCase, isRepeated, result
 */
export function buildRecursionTree(n) {
  const nodesById = {}
  const callOrder = []
  const returnOrder = []
  let counter = 0

  function call(k, parentId, depth) {
    const id = `f${counter++}`
    const isBaseCase = k === 0 || k === 1
    const node = {
      id,
      n: k,
      parentId,
      childIds: [],
      depth,
      isBaseCase,
      isRepeated: false,
      result: isBaseCase ? k : null,
    }
    nodesById[id] = node
    callOrder.push(id)

    if (isBaseCase) {
      returnOrder.push(id)
      return id
    }

    const leftId = call(k - 1, id, depth + 1)
    const rightId = call(k - 2, id, depth + 1)
    node.childIds = [leftId, rightId]
    node.result = nodesById[leftId].result + nodesById[rightId].result
    returnOrder.push(id)
    return id
  }

  const rootId = call(n, null, 0)

  let maxDepth = 0
  const countsByN = {}
  callOrder.forEach((id) => {
    const node = nodesById[id]
    if (node.depth > maxDepth) maxDepth = node.depth
    countsByN[node.n] = (countsByN[node.n] || 0) + 1
  })
  callOrder.forEach((id) => {
    nodesById[id].isRepeated = countsByN[nodesById[id].n] > 1
  })

  const baseCases = callOrder.filter((id) => nodesById[id].isBaseCase).length

  return {
    input: n,
    rootId,
    nodesById,
    callOrder,
    returnOrder,
    stats: {
      input: n,
      result: nodesById[rootId].result,
      totalCalls: callOrder.length,
      maxDepth,
      baseCases,
    },
  }
}

/**
 * layoutTree(tree)
 * ------------------
 * Assigns an { x, y } to every node in place — a standard "leaf
 * counter" tidy-tree layout: each leaf gets the next free integer slot
 * left-to-right, and every internal node centers itself directly above
 * (the average x of) its two children. depth already drives y (spec
 * section 15/23 — must work for any n, never a hard-coded position).
 */
export function layoutTree(tree) {
  const { nodesById, rootId } = tree
  let nextLeafX = 0

  function assign(id) {
    const node = nodesById[id]
    if (node.childIds.length === 0) {
      node.x = nextLeafX
      nextLeafX += 1
      return node.x
    }
    const xs = node.childIds.map(assign)
    node.x = xs.reduce((a, b) => a + b, 0) / xs.length
    return node.x
  }

  assign(rootId)
  // Exposed purely for presentation (node/text sizing, spacing) — not
  // part of the recursive calculation itself, which is untouched above.
  tree.leafCount = nextLeafX
  return tree
}

/** buildAnimationEvents(tree)
 *  Down phase (every call, in the order it's first entered) followed by
 *  the up/unwinding phase (every call, in the order it actually
 *  resolves) — exactly the two-phase play spec sections 8/9 describe. */
export function buildAnimationEvents(tree) {
  const events = []
  tree.callOrder.forEach((id) => events.push({ type: 'call', id }))
  tree.returnOrder.forEach((id) => events.push({ type: 'return', id }))
  return events
}

/** Plain iterative sequence for the compact "Fibonacci Sequence" panel
 *  (spec section 10) — a simple, independent fact about F(0..n), not
 *  itself a recursion visualization. */
export function fibonacciSequence(n) {
  if (n < 0) return []
  const seq = [0]
  if (n === 0) return seq
  seq.push(1)
  for (let i = 2; i <= n; i++) seq.push(seq[i - 1] + seq[i - 2])
  return seq
}

/**
 * validateInput(raw)
 * --------------------
 * Student-friendly validation (spec section 24) — never throws, never
 * lets the caller build a tree for a value that would freeze the UI.
 */
export function validateInput(raw) {
  if (raw === '' || raw === null || raw === undefined) {
    return { ok: false, error: 'Enter a value of n first.' }
  }
  const trimmed = String(raw).trim()
  if (!/^-?\d+$/.test(trimmed)) {
    return { ok: false, error: 'n must be a whole number \u2014 no decimals or letters.' }
  }
  const value = Number(trimmed)
  if (!Number.isSafeInteger(value)) {
    return { ok: false, error: 'That number is too large to work with.' }
  }
  if (value < MIN_VISUAL_N) {
    return { ok: false, error: 'n cannot be negative.' }
  }
  if (value > MAX_VISUAL_N) {
    return {
      ok: false,
      error: `To keep the tree readable, n is limited to ${MAX_VISUAL_N} here \u2014 naive recursion\u2019s call count roughly doubles with every step. Try n = ${MAX_VISUAL_N}!`,
    }
  }
  return { ok: true, value }
}

/**
 * getCurrentCallExplanation(node, nodesById, isResolved)
 * ----------------------------------------------------------
 * Drives the "Current Call" panel (spec section 6) for whichever node
 * is selected. `isResolved` lets the caller ask for the explanation as
 * it should read at the CURRENT point in an in-progress animation (a
 * node can exist without its result being revealed yet).
 */
export function getCurrentCallExplanation(node, nodesById, isResolved = true) {
  if (!node) return null

  if (node.isBaseCase) {
    return {
      heading: `F(${node.n})`,
      badge: 'BASE CASE',
      lines: [`F(${node.n}) = ${node.n}`, `Returns ${node.result}`],
    }
  }

  const left = nodesById[node.childIds[0]]
  const right = nodesById[node.childIds[1]]
  const lines = [
    'Recursive Rule: F(n) = F(n-1) + F(n-2)',
    `Breakdown: F(${node.n}) = F(${node.n - 1}) + F(${node.n - 2})`,
    `First recursive call \u2014 F(n-1) = F(${node.n}-1) = F(${left.n})`,
    `Second recursive call \u2014 F(n-2) = F(${node.n}-2) = F(${right.n})`,
  ]

  if (isResolved && node.result !== null) {
    lines.push(
      `F(${left.n}) \u2192 ${left.result}`,
      `F(${right.n}) \u2192 ${right.result}`,
      `Therefore: F(${node.n}) = ${left.result} + ${right.result} = ${node.result}`
    )
  } else {
    lines.push('Status: Waiting for child results...')
  }

  return { heading: `F(${node.n})`, badge: isResolved && node.result !== null ? 'Calculated' : 'In Progress', lines }
}

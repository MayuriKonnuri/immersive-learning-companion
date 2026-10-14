/**
 * Factorial Using Recursion — data model
 * ------------------------------------------------
 * Plain JS, framework-agnostic (no React or Three.js imports), mirroring
 * the same separation-of-concerns pattern as ./fibonacciRecursionData.js:
 * pure data + pure logic, kept apart from the component that renders and
 * animates it.
 *
 * `buildFactorialChain(n)` is the ONE authoritative recursive calculation
 * for this module — it actually runs the recursive factorial algorithm
 * and records every call it makes. Every other feature of the viewer
 * (the 3D chain, node labels, the Current Call panel, the
 * return/unwinding animation, and the statistics section) reads from the
 * object this returns. Nothing about the chain or the numbers is ever
 * hand-authored separately.
 *
 * Unlike Fibonacci, n! = n * (n-1)! makes exactly ONE recursive call per
 * level, so the recursion is a straight-line CHAIN, not a branching tree
 * — every node has at most one child.
 */

/**
 * Soft rendering ceiling. Factorial's call count only grows linearly
 * with n (n+1 calls, not exponential like Fibonacci's naive recursion),
 * so the real constraint here is keeping every intermediate value a
 * safe integer: 18! = 6,402,373,705,728,000 is the largest factorial
 * that stays below Number.MAX_SAFE_INTEGER, and 19! overflows it. This
 * mirrors every other DSA module's fixed CAPACITY on its 3D lane/chain.
 */
export const MAX_VISUAL_N = 15
export const MIN_VISUAL_N = 0
export const DEFAULT_N = 5

export const FACTORIAL_SUMMARY =
  'Factorial is defined by F(n) = n \u00d7 F(n-1), with base case F(0) = 1. A recursive implementation re-derives that definition literally — every call that is not the base case makes exactly ONE smaller call of its own, all the way down to F(0), and then the results travel back up the same calls that made them, each one multiplying in its own n along the way.'

/**
 * The four "learn about" topics, addressed by a single `selectedTopic`
 * key so the sidebar's explanation card and the quick-select pill list
 * share one piece of state — the same pattern every other DSA module's
 * TOPIC_INFO / getXExplorerCopy uses.
 */
export const TOPIC_INFO = {
  recurrence: {
    eyebrow: 'The Recursive Rule',
    title: 'F(n) = n \u00d7 F(n-1)',
    body:
      'Every call that isn\u2019t the base case is defined purely in terms of ONE smaller call of the very same function. F(n) never computes the whole answer itself \u2014 it just asks F(n-1) for its answer and multiplies it by n.',
  },
  base_case: {
    eyebrow: 'Where Recursion Stops',
    title: 'Base Case: F(0) = 1',
    body:
      'Without a base case a recursive function would call itself forever. F(0) is the one case small enough to answer directly, with no further recursive call \u2014 it is what the chain eventually bottoms out at, no matter how large n was.',
  },
  call_chain: {
    eyebrow: 'One Call, One Child',
    title: 'The Calls Form a Straight Chain',
    body:
      'Because F(n) makes exactly ONE recursive call instead of two, the calls never branch \u2014 they form a single line running from F(n) down to F(0). Every value of n along the way appears exactly once, which is why factorial never has Fibonacci\u2019s repeated-subproblem problem.',
  },
  unwinding: {
    eyebrow: 'Returning Upward',
    title: 'Unwinding the Stack',
    body:
      'Once a call reaches the base case it returns immediately. A parent call cannot finish until its ONE child has returned \u2014 so results travel back up the chain from F(0) toward the root, the reverse order of how the calls were made, each parent multiplying its own n by the value it received.',
  },
  complexity: {
    eyebrow: 'How Efficient Is This',
    title: 'O(n) Time, O(n) Space',
    body:
      'Recursive factorial makes exactly n + 1 calls \u2014 one for every value from n down to 0 \u2014 so the time it takes grows linearly with n, not exponentially like naive Fibonacci. Space is also O(n): at any moment, one unbroken chain of calls is waiting on the call stack, from F(n) all the way down to whichever call hasn\u2019t returned yet.',
  },
}

/**
 * getFactorialExplorerCopy
 * ---------------------------
 * `selection` is a topic key or null. Returns the { eyebrow, title,
 * body } shown in the right-side panel.
 */
export function getFactorialExplorerCopy(selection) {
  if (!selection || !TOPIC_INFO[selection]) {
    return {
      eyebrow: 'Factorial Using Recursion',
      title: 'Watch a Recursive Definition Unfold',
      body: 'Select a node in the chain, or a topic below, to see how F(n) = n \u00d7 F(n-1) actually plays out call by call.',
    }
  }
  return TOPIC_INFO[selection]
}

/**
 * buildFactorialChain(n)
 * ------------------------
 * Actually runs recursive factorial for the given n, recording every
 * call as a node. Returns:
 *
 *   rootId      — id of the F(n) call itself
 *   nodesById   — { [id]: RecursionCallNode }
 *   callOrder   — ids in the order each call is FIRST entered (pre-order
 *                 / "recursion going down")
 *   returnOrder — ids in the order each call actually returns a value
 *                 (post-order / "unwinding back up")
 *   stats       — { input, result, totalCalls, maxDepth, baseCases }
 *
 * RecursionCallNode shape:
 *   id, n, parentId, childIds (0 or 1 entries), depth, isBaseCase,
 *   result
 */
export function buildFactorialChain(n) {
  const nodesById = {}
  const callOrder = []
  const returnOrder = []
  let counter = 0

  function call(k, parentId, depth) {
    const id = `f${counter++}`
    const isBaseCase = k === 0
    const node = {
      id,
      n: k,
      parentId,
      childIds: [],
      depth,
      isBaseCase,
      result: isBaseCase ? 1 : null,
    }
    nodesById[id] = node
    callOrder.push(id)

    if (isBaseCase) {
      returnOrder.push(id)
      return id
    }

    const childId = call(k - 1, id, depth + 1)
    node.childIds = [childId]
    node.result = k * nodesById[childId].result
    returnOrder.push(id)
    return id
  }

  const rootId = call(n, null, 0)

  let maxDepth = 0
  callOrder.forEach((id) => {
    if (nodesById[id].depth > maxDepth) maxDepth = nodesById[id].depth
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
 * layoutTree(chain)
 * ------------------
 * Assigns an { x, y } to every node in place. Unlike Fibonacci's tidy
 * binary-tree layout, a factorial chain has exactly one node per depth,
 * so x is a small, steady diagonal offset per depth (spec: "clean
 * VERTICAL or slightly diagonal recursive call chain", never a wide
 * tree) while y comes from depth, same as every other DSA module's
 * layout — never a hard-coded position, always derived from the actual
 * chain that was built.
 */
const DIAGONAL_STEP = 0.32

export function layoutTree(chain) {
  const { nodesById, rootId } = chain
  let id = rootId
  let depth = 0
  while (id) {
    const node = nodesById[id]
    node.x = depth * DIAGONAL_STEP
    depth += 1
    id = node.childIds[0] || null
  }
  // Exposed purely for presentation (node/text sizing, spacing) — not
  // part of the recursive calculation itself, which is untouched above.
  // A chain has exactly one "leaf" (F(0)), so this is always 1 — kept
  // for parity with computeLayoutMetrics' signature.
  chain.leafCount = 1
  return chain
}

/** buildAnimationEvents(chain)
 *  Down phase (every call, in the order it's first entered) followed by
 *  the up/unwinding phase (every call, in the order it actually
 *  resolves) — the same two-phase play shape as every other recursion
 *  module in this project. */
export function buildAnimationEvents(chain) {
  const events = []
  chain.callOrder.forEach((id) => events.push({ type: 'call', id }))
  chain.returnOrder.forEach((id) => events.push({ type: 'return', id }))
  return events
}

/**
 * validateInput(raw)
 * --------------------
 * Student-friendly validation — never throws, never lets the caller
 * build a chain for a value that would freeze the UI or overflow safe
 * integer math.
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
      error: `To keep every step a safe, readable number, n is limited to ${MAX_VISUAL_N} here \u2014 factorial grows fast enough that larger results stop being safe integers. Try n = ${MAX_VISUAL_N}!`,
    }
  }
  return { ok: true, value }
}

/**
 * getCurrentCallExplanation(node, nodesById, isResolved)
 * ----------------------------------------------------------
 * Drives the "Current Call" panel for whichever node is selected.
 * `isResolved` lets the caller ask for the explanation as it should
 * read at the CURRENT point in an in-progress animation (a node can
 * exist without its result being revealed yet).
 */
export function getCurrentCallExplanation(node, nodesById, isResolved = true) {
  if (!node) return null

  if (node.isBaseCase) {
    return {
      heading: `F(${node.n})`,
      badge: 'BASE CASE',
      lines: [`F(${node.n}) = ${node.result}`, `Recursion stops here because factorial(0) = 1.`, `Returns ${node.result}`],
    }
  }

  const child = nodesById[node.childIds[0]]
  const lines = [
    'Recursive Rule: F(n) = n \u00d7 F(n-1)',
    `Breakdown: F(${node.n}) = ${node.n} \u00d7 F(${node.n - 1})`,
    `Next recursive call \u2014 F(n-1) = F(${child.n})`,
  ]

  if (isResolved && node.result !== null) {
    lines.push(`F(${child.n}) \u2192 ${child.result}`, `Therefore: F(${node.n}) = ${node.n} \u00d7 ${child.result} = ${node.result}`)
  } else {
    lines.push('Status: Waiting for result...')
  }

  return { heading: `F(${node.n})`, badge: isResolved && node.result !== null ? 'Calculated' : 'Waiting for Result', lines }
}

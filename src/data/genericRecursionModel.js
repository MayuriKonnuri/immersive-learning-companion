/**
 * genericRecursionModel
 * ----------------------
 * STAGES 3 + 5 of the Generic Recursion Visualizer pipeline:
 *
 *   trace (from the interpreter, or later from a backend)
 *     -> RECURSION MODEL  (this file: nodes, tree layout, statistics)
 *     -> PLAYBACK VIEW    (this file: per-step state of every call)
 *
 * Pure data — no React, no Three.js. Nothing here knows about factorial,
 * Fibonacci or any particular program: layout, statistics, per-call
 * state and explanations are all derived from the execution trace.
 *
 * Node (one recursive invocation):
 *   { id, functionName, callText, args, depth (root = 1), parentId,
 *     childIds, returnValue, hasValue, valueText, returnText, returnExpr,
 *     returnStmt, outputs:[printed text], locals, isBaseCase, row, slotX }
 *
 * Playback view at a step (see getPlaybackView) gives, per call:
 *   state    WAITING | ACTIVE | RETURNING | COMPLETED
 *   action   what the call is doing right now (from the latest event)
 *   statement the statement it is executing (only if the interpreter saw it)
 *   outputs  what it has PRINTED so far   (output events)
 *   locals   its local variables right now
 *   phase    DESCENDING | BASE CASE | UNWINDING
 * Printed output and the returned value are separate things throughout.
 */
import { formatValue } from './genericRecursionInterpreter'

export { formatValue }

const CHAIN_SLOT_PER_ROW = 0.3 // gentle diagonal so a chain reads top-to-bottom

export const PHASE_LABEL = {
  DESCENDING: 'CALL · going deeper',
  'BASE CASE': 'BASE CASE · turning around',
  UNWINDING: 'RETURN · unwinding',
}

const ACTION_LABEL = {
  call: 'Entered the call',
  condition: 'Evaluating a condition',
  stmt: 'Executing a statement',
  recurse: 'Calling child recursion',
  output: 'Printing output',
  'base-case': 'Base case reached',
  return: 'Returning to caller',
}

export function buildRecursionModel(trace) {
  const nodes = {}
  const order = []

  trace.calls.forEach((c) => {
    const callText = `${trace.functionName}(${c.args.map((a) => formatValue(a.value)).join(', ')})`
    nodes[c.id] = {
      ...c,
      functionName: trace.functionName,
      callText,
      childIds: [],
      valueText: c.hasValue ? formatValue(c.returnValue) : '',
      outputs: c.outputs || [],
      locals: c.locals || null,
      isBaseCase: false,
      row: c.depth - 1,
      slotX: 0,
    }
    order.push(c.id)
  })
  order.forEach((id) => {
    const n = nodes[id]
    if (n.parentId && nodes[n.parentId]) nodes[n.parentId].childIds.push(id)
  })
  order.forEach((id) => {
    nodes[id].isBaseCase = nodes[id].childIds.length === 0
  })

  const rootId = order[0]
  const isBranching = order.some((id) => nodes[id].childIds.length > 1)

  // ----- layout: tidy tree (leaves one slot apart, parents centred) -----
  if (isBranching) {
    let leaf = 0
    const place = (id) => {
      const n = nodes[id]
      if (n.childIds.length === 0) {
        n.slotX = leaf++
        return
      }
      n.childIds.forEach(place)
      n.slotX = (nodes[n.childIds[0]].slotX + nodes[n.childIds[n.childIds.length - 1]].slotX) / 2
    }
    place(rootId)
  } else {
    order.forEach((id) => {
      nodes[id].slotX = nodes[id].row * CHAIN_SLOT_PER_ROW
    })
  }
  const xs = order.map((id) => nodes[id].slotX)
  const mid = (Math.min(...xs) + Math.max(...xs)) / 2
  order.forEach((id) => {
    nodes[id].slotX -= mid
  })

  // ----- events: add index + phase (descending / base case / unwinding) -----
  const returnedKids = {}
  const events = trace.events.map((ev, index) => {
    const n = nodes[ev.id]
    let phase
    if (ev.type === 'call' || ev.type === 'recurse') phase = 'DESCENDING'
    else if (ev.type === 'base-case') phase = 'BASE CASE'
    else if (ev.type === 'return') phase = 'UNWINDING'
    else phase = returnedKids[ev.id] > 0 ? 'UNWINDING' : 'DESCENDING'
    if (ev.type === 'return' && n.parentId) returnedKids[n.parentId] = (returnedKids[n.parentId] || 0) + 1
    return { ...ev, index, phase }
  })

  // ----- statistics (all derived from the trace) -----
  const root = nodes[rootId]
  const chunks = (trace.output && trace.output.chunks) || []
  const consoleText = chunks.join('')
  const finalOutput = consoleText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join(' ')
  const stats = {
    input: trace.input,
    functionName: trace.functionName,
    totalCalls: order.length,
    maxDepth: Math.max(...order.map((id) => nodes[id].depth)),
    baseCases: order.filter((id) => nodes[id].isBaseCase).length,
    result: root.hasValue ? root.valueText : null, // null = the program returns nothing
    output: finalOutput || null, // null = the program prints nothing
  }

  return {
    functionName: trace.functionName,
    input: trace.input,
    nodes,
    order,
    rootId,
    events,
    isBranching,
    stats,
    consoleText,
  }
}

/**
 * The state of every call after `step` events have happened.
 * `complete` = the finished picture (everything returned, nothing highlighted).
 */
export function getPlaybackView(model, step, complete = false) {
  const info = {}
  const revealed = new Set()
  let console_ = ''

  if (complete) {
    model.order.forEach((id) => {
      const n = model.nodes[id]
      const lastIdx = (() => {
        for (let i = model.events.length - 1; i >= 0; i--) if (model.events[i].id === id) return i
        return -1
      })()
      info[id] = {
        state: 'COMPLETED',
        action: null,
        statement: n.returnStmt || null,
        outputs: n.outputs.slice(),
        locals: n.locals,
        phase: 'UNWINDING',
        lastEvent: lastIdx,
      }
      revealed.add(id)
    })
    return { info, states: stateMap(info), revealed, focusId: null, event: null, consoleText: model.consoleText }
  }

  let returning = null
  const upTo = Math.min(step, model.events.length)
  for (let i = 0; i < upTo; i++) {
    const ev = model.events[i]
    const n = model.nodes[ev.id]
    if (returning) {
      info[returning].state = 'COMPLETED'
      returning = null
    }
    const rec =
      info[ev.id] ||
      (info[ev.id] = { state: 'ACTIVE', action: null, statement: null, outputs: [], locals: null, phase: 'DESCENDING', lastEvent: i })
    rec.lastEvent = i
    rec.phase = ev.phase
    rec.action = ACTION_LABEL[ev.type]
    if (ev.locals) rec.locals = ev.locals

    switch (ev.type) {
      case 'call':
        revealed.add(ev.id)
        rec.state = 'ACTIVE'
        rec.statement = null
        if (n.parentId && info[n.parentId]) info[n.parentId].state = 'WAITING'
        break
      case 'condition':
      case 'stmt':
      case 'recurse':
        rec.state = 'ACTIVE'
        rec.statement = ev.text
        break
      case 'output':
        rec.state = 'ACTIVE'
        rec.statement = ev.stmt || rec.statement
        rec.outputs.push(ev.text)
        console_ += ev.raw
        break
      case 'base-case':
        rec.state = 'ACTIVE'
        break
      default: // return
        rec.state = 'RETURNING'
        rec.statement = ev.stmt || rec.statement
        rec.locals = ev.locals || rec.locals
        returning = ev.id
        if (n.parentId && info[n.parentId]) info[n.parentId].state = 'WAITING'
    }
  }
  return {
    info,
    states: stateMap(info),
    revealed,
    focusId: upTo > 0 ? model.events[upTo - 1].id : null,
    event: upTo > 0 ? model.events[upTo - 1] : null,
    consoleText: console_,
  }
}

function stateMap(info) {
  const states = {}
  Object.keys(info).forEach((id) => {
    states[id] = info[id].state
  })
  return states
}

export function stateLabel(node, state, rec) {
  if (!state) return ''
  if (state === 'COMPLETED') return 'RETURNED'
  if (state === 'ACTIVE' && rec && rec.action === ACTION_LABEL['base-case']) return 'BASE CASE'
  return state
}

export const argsText = (node) => node.args.map((a) => `${a.name} = ${formatValue(a.value)}`).join(', ')

// ---------------------------------------------------------------------
// Explanations — generated from the execution events, never per-program.
// ---------------------------------------------------------------------
function explainReturnEvent(model, ev) {
  const n = model.nodes[ev.id]
  const parent = n.parentId ? model.nodes[n.parentId] : null
  const kids = n.childIds.map((k) => model.nodes[k])
  const dest = parent ? ` to ${parent.callText}` : ''
  const printed = n.outputs.length ? ` (It printed ${n.outputs.map((o) => `"${o}"`).join(', ')} along the way.)` : ''

  if (!n.hasValue) {
    const lead = n.isBaseCase
      ? `${n.callText} is the base case and simply returns${dest} — it has no return value.`
      : `${n.callText} has finished and returns${dest} — it has no return value.`
    return `${lead}${printed}`
  }
  if (n.isBaseCase) {
    return `${n.callText} returns ${n.valueText}${dest}${n.returnStmt ? ` (\`${n.returnStmt}\`)` : ''}. Unwinding starts from here.${printed}`
  }
  const got = kids.filter((k) => k.hasValue).map((k) => `${k.callText} returned ${k.valueText}`)
  const head = got.length ? `${got.join(' and ')}, ` : ''
  let calc
  if (n.returnText && n.returnText !== n.valueText) {
    calc = `so ${n.callText} calculates ${n.returnText} = ${n.valueText}`
  } else {
    calc = `so ${n.callText} returns ${n.valueText}`
  }
  const tail = parent ? ` It hands ${n.valueText} back${dest}.` : ` ${n.valueText} is the final return value.`
  return `${head ? head + calc : `${n.callText} returns ${n.valueText}`}.${tail}${printed}`
}

/** Plain-language description of one execution event. */
export function explainEvent(model, index) {
  const ev = model.events[index]
  if (!ev) return ''
  const n = model.nodes[ev.id]
  const parent = n.parentId ? model.nodes[n.parentId] : null
  switch (ev.type) {
    case 'call':
      return parent
        ? `${parent.callText} called ${n.callText}. It gets its own copy of the arguments (${argsText(n)}) and starts running.`
        : `The program starts by calling ${n.callText} (${argsText(n)}).`
    case 'condition':
      return `${n.callText} evaluates the condition \`${ev.text}\` and it is ${ev.result ? 'true' : 'false'}.`
    case 'stmt':
      return `${n.callText} runs \`${ev.text}\`.`
    case 'recurse': {
      const child = model.nodes[ev.childId]
      return `${n.callText} runs \`${ev.text}\`, which calls ${child.callText}. ${n.callText} now waits for that call to return.`
    }
    case 'output':
      return `${n.callText} prints ${ev.text} with \`${ev.stmt}\`. This is printed output — it is not a return value.`
    case 'base-case':
      return `${n.callText} reached a base case: it makes no further recursive call, so the recursion stops going deeper and the calls start to return.`
    default:
      return explainReturnEvent(model, ev)
  }
}

/** Explanation for a node: its latest event as of this playback view. */
export function explainNodeInView(model, view, id) {
  const rec = view.info[id]
  if (!rec || rec.lastEvent < 0) return ''
  return explainEvent(model, rec.lastEvent)
}

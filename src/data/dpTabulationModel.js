/**
 * dpTabulationModel
 * ------------------
 * STAGES 3 + 5 of the Dynamic Programming (Tabulation) visualizer:
 *
 *   trace (runDpProgram, in genericRecursionInterpreter.js)
 *     -> DP MODEL      (this file: dimensions, ordered playback steps, stats)
 *     -> PLAYBACK VIEW (this file: the table at a given step + explanation)
 *
 * Pure data, no React / Three.js, and nothing specific to Fibonacci,
 * knapsack or any other problem: every formula, dependency and value
 * comes from the write events the interpreter recorded while really
 * executing the student's code.
 *
 * Playback steps (one "Next" press each):
 *   create   the table is created
 *   init     a cell is set without reading other table cells (base case)
 *   calc     a cell is selected; its dependencies, formula and the
 *            calculation are shown, but the value is NOT stored yet
 *   store    the calculated value is written into the cell
 *   final    the finished table and the value the function returns
 *
 * Cell states in a view:
 *   EMPTY   never written (shows the creation value dimmed, or nothing for
 *           an uninitialised C array)
 *   FILLED  holds a stored value
 *   CALC    the cell being calculated right now
 *   STORED  the cell whose value was just stored
 *   DEP     a cell the current calculation reads
 *   ANSWER  a cell the function's return statement reads
 */
import { tileText, formatValue } from './genericRecursionInterpreter'

export const STEP_LABEL = {
  create: 'CREATE TABLE',
  init: 'INITIALIZE',
  calc: 'CALCULATE',
  store: 'STORE',
  final: 'FINAL RESULT',
}

const cellKey = (cell) => cell.join(',')

export function buildDpModel(trace) {
  const dims = trace.table.dims
  const is2D = dims.length === 2
  const rows = is2D ? dims[0] : 1
  const cols = is2D ? dims[1] : dims[0]
  const writes = trace.events.filter((e) => e.type === 'write')

  const steps = [{ kind: 'create' }]
  writes.forEach((w, wi) => {
    if (w.kind === 'init') steps.push({ kind: 'init', w, wi })
    else {
      steps.push({ kind: 'calc', w, wi })
      steps.push({ kind: 'store', w, wi })
    }
  })
  steps.push({ kind: 'final' })

  const written = new Set(writes.map((w) => cellKey(w.cell)))
  const cells = rows * cols
  const chunks = (trace.output && trace.output.chunks) || []
  const outputText = chunks
    .join('')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join(' ')

  const stats = {
    input: trace.input,
    tableName: trace.table.name,
    dimsText: is2D ? `${rows} × ${cols}` : `1D · ${cols} cells`,
    rows: is2D ? rows : null,
    cols: is2D ? cols : null,
    cells,
    writes: writes.length,
    computedCells: written.size,
    result: trace.final.hasValue ? trace.final.valueText : null,
    output: outputText || null,
    bindings: trace.bindings || [],
    warnings: trace.warnings || [],
  }

  return {
    functionName: trace.functionName,
    input: trace.input,
    table: trace.table,
    is2D,
    rows,
    cols,
    steps,
    writes,
    final: trace.final,
    stats,
    otherTables: trace.otherTables || [],
    // index (1-based step count) of the last step that stores a value
    lastWriteStep: (() => {
      for (let i = steps.length - 1; i >= 0; i--) if (steps[i].kind === 'init' || steps[i].kind === 'store') return i + 1
      return 1
    })(),
    firstComputeStep: (() => {
      const i = steps.findIndex((st) => st.kind === 'store')
      return i < 0 ? null : i + 1
    })(),
  }
}

const emptyGrid = (model) => {
  const grid = []
  for (let r = 0; r < model.rows; r++) {
    const row = []
    for (let c = 0; c < model.cols; c++) {
      const initial = model.is2D ? model.table.initial[r][c] : model.table.initial[c]
      row.push({
        r,
        c,
        cell: model.is2D ? [r, c] : [c],
        value: initial,
        written: false,
        state: 'EMPTY',
        // an uninitialised C array shows nothing until it is assigned
        showValue: model.table.init !== 'uninit',
      })
    }
    grid.push(row)
  }
  return grid
}

/**
 * The table after `step` playback steps (step 0 = nothing yet).
 * `complete` = the finished picture used right after "Generate".
 */
export function getDpView(model, step, complete = false) {
  const grid = emptyGrid(model)
  const at = (cell) => (model.is2D ? grid[cell[0]][cell[1]] : grid[0][cell[0]])
  const lastWrite = {}
  let filled = 0
  let writesDone = 0

  const upTo = complete ? model.steps.length : Math.min(step, model.steps.length)
  for (let i = 0; i < upTo; i++) {
    const st = model.steps[i]
    if (st.kind === 'init' || st.kind === 'store') {
      const g = at(st.w.cell)
      if (!g.written) filled++
      g.value = st.w.value
      g.written = true
      g.showValue = true
      g.state = 'FILLED'
      lastWrite[cellKey(st.w.cell)] = st.w
      writesDone++
    }
  }

  const current = !complete && upTo > 0 ? model.steps[upTo - 1] : null
  if (current) {
    const w = current.w
    if (current.kind === 'init') at(w.cell).state = 'STORED'
    if (current.kind === 'calc' || current.kind === 'store') {
      w.deps.forEach((d) => {
        at(d.cell).state = 'DEP'
      })
      at(w.cell).state = current.kind === 'calc' ? 'CALC' : 'STORED'
    }
  }
  const finishing = complete || (current && current.kind === 'final')
  if (finishing) {
    model.final.reads.forEach((r) => {
      at(r.cell).state = 'ANSWER'
    })
  }

  return {
    grid,
    current,
    complete,
    step: upTo,
    filled,
    writesDone,
    lastWrite,
    // cells to draw dependency arrows from (current calculation only)
    arrows:
      current && (current.kind === 'calc' || current.kind === 'store')
        ? current.w.deps.filter((d) => cellKey(d.cell) !== cellKey(current.w.cell)).map((d) => d.cell)
        : [],
    arrowTarget: current && (current.kind === 'calc' || current.kind === 'store') ? current.w.cell : null,
  }
}

// ---------------------------------------------------------------------
// Explanations — generated from the recorded events only.
// ---------------------------------------------------------------------
const depsText = (deps) => deps.map((d) => `${d.label} (= ${d.valueText})`).join(' and ')

// One temporary-variable step recorded while the code really ran, e.g.
//   include_item = item_value + dp[2][20] = 120 + 100 = 220
export const chainText = (c) => (c.values === c.valueText ? `${c.formula} = ${c.valueText}` : `${c.formula} = ${c.values} = ${c.valueText}`)
const chainSentence = (w) => (w.chain && w.chain.length ? ` Along the way the code worked out: ${w.chain.map(chainText).join('; ')}.` : '')

export function explainWrite(w, phase) {
  const inputs = w.inputs && w.inputs.length ? ` It also uses ${w.inputs.map((i) => `${i.label} = ${i.valueText}`).join(', ')} from the input.` : ''
  if (w.kind === 'init') {
    return `${w.label} is set to ${w.valueText} by \`${w.stmt}\`. This cell is filled without reading other table cells, so it works as a starting (base) value.${inputs}`
  }
  if (phase === 'calc') {
    return `To get ${w.label}, the code runs \`${w.stmt}\`. It reads ${depsText(w.deps)}.${inputs}${chainSentence(w)} So ${w.formula}, which with the real values is ${w.values} = ${w.valueText}. The result is not stored yet.`
  }
  return `${w.label} now stores ${w.valueText} — it came from ${depsText(w.deps)}: ${w.values} = ${w.valueText}.${chainSentence(w)}`
}

export function explainStep(model, st) {
  if (!st) return ''
  const t = model.table
  switch (st.kind) {
    case 'create': {
      const size = model.is2D ? `${model.rows} rows × ${model.cols} columns` : `${model.cols} cells`
      const how =
        t.init === 'uninit'
          ? 'Its cells have no value yet (an uninitialised C array), so they are shown empty.'
          : 'Every cell starts with the value the code gave it when creating the table (shown dimmed until the algorithm writes its own value).'
      return `The code creates the table ${t.name} with ${size}. ${how}`
    }
    case 'init':
      return explainWrite(st.w, 'init')
    case 'calc':
      return explainWrite(st.w, 'calc')
    case 'store':
      return explainWrite(st.w, 'store')
    default: {
      const f = model.final
      if (!f.hasValue) return `The table is complete. The function returns no value.`
      const from = f.reads.length ? ` It reads ${f.reads.map((r) => `${r.label} (= ${formatValue(r.value)})`).join(' and ')}.` : ''
      return `The table is complete. The function returns ${f.valueText}${f.formula ? ` with \`${f.formula}\`` : ''}.${from}`
    }
  }
}

export { tileText }

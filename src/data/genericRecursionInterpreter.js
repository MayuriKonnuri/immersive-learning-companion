/**
 * genericRecursionInterpreter
 * -----------------------------
 * STAGE 2 of the Generic Recursion Visualizer pipeline:
 *
 *   1. user input  ->  2. CODE ANALYSIS / EXECUTION (this file)
 *   ->  3. recursion model  ->  4. Three.js  ->  5. step playback
 *
 * This is a small, SAFE interpreter for the educational subset of C, C++,
 * Java and Python that recursion examples use: integer/decimal
 * and read-only list/array arguments (indexing, len/length/size, Python
 * slices), if / else if / else, return, local variables, arithmetic,
 * comparisons, && || !, ternaries, simple while / for loops, and calls.
 * It never uses eval() or new Function() — pasted code is tokenised and
 * parsed into a plain AST and walked with hard limits (see LIMITS), so it
 * can neither freeze the browser nor recurse forever.
 *
 * Its ONLY output is a "trace" — what the code really did for the test
 * case, as an ordered list of execution events:
 *
 *   {
 *     functionName, input, inputValues,
 *     calls:  [{ id, parentId, depth, args:[{name,value}],
 *                returnValue, hasValue, returnText, returnExpr, returnStmt,
 *                outputs:[text], locals }],
 *     events: [ ...in true execution order, each { type, id, locals? } ...
 *       { type:'call' }                          call entered (args known)
 *       { type:'condition', text, result }       an `if` condition evaluated
 *       { type:'stmt', text }                    a plain statement ran
 *       { type:'recurse', childId, text }        about to make a recursive call
 *       { type:'output', text, raw, stmt }       something was PRINTED
 *       { type:'base-case' }                     no further recursive call
 *       { type:'return', hasValue, value, stmt, calc }   the RETURN VALUE
 *     ],
 *     output: { chunks:[raw printed text] }
 *   }
 *
 * Printed output and returned values are kept separate: `print(n)` is an
 * 'output' event, `return n` is a 'return' event.
 *
 * genericRecursionModel.buildRecursionModel() turns a trace into the
 * renderable model. When a backend execution service is wired in later,
 * it only has to return this same trace shape — nothing downstream
 * changes (see buildExecutionRequest in genericRecursionLanguages.js).
 *
 * Not a compiler: pointer arithmetic, strings, dictionaries/maps, mutating
 * arrays, objects and I/O are out of scope. Methods inside a Python/Java/
 * C++ `Solution` class are found like plain functions (`self.f(...)` and
 * `this.f(...)` calls work). printf / print / cout / System.out statements are
 * recognised and skipped. Anything else unsupported raises the friendly
 * "Unable to understand the recursion structure" error.
 */

export const LIMITS = {
  MAX_NODES: 300, // recursion-tree size the 3D view stays readable at
  MAX_DEPTH: 100, // deepest recursion we will follow
  MAX_STEPS: 120000, // total statements + expressions evaluated
  MAX_EVENTS: 3000, // recorded execution events (playback steps)
  MAX_OUTPUT_CHARS: 4000, // printed output kept
  // Dynamic-programming (tabulation) mode
  MAX_CELLS: 400, // cells in the DP table we will draw
  MAX_ALLOC: 100000, // elements any one array may have
  MAX_DP_WRITES: 1500, // table updates recorded
}

export const ERROR_MESSAGES = {
  EMPTY_CODE: 'Please enter your recursive code.',
  EMPTY_TEST: 'Please enter a test case.',
  UNDERSTAND: 'Unable to analyze this code. Please check the supported syntax.',
  NO_RECURSION: 'No recursive function was detected in the provided code.',
  TOO_MANY: 'This test case produces too many recursive calls. Try a smaller test case.',
  UNSUPPORTED:
    'This code uses a feature that is not currently supported by the recursion visualizer.',
  // ---- Dynamic Programming (tabulation) visualizer ----
  EMPTY_CODE_DP: 'Please enter your Dynamic Programming code.',
  UNSUPPORTED_DP: 'This code uses a construct that the DP visualizer does not support yet.',
  NO_FUNCTION:
    'No function was found. Put your DP code inside a function (for example fib(n)) so the test case can be passed to it.',
  NO_DP:
    'No DP table was detected. Create an array/list (for example dp = [0] * (n + 1)) and fill it with assignments such as dp[i] = ... inside a function.',
  TOO_BIG: 'This DP table is too large to visualize (limit: 400 cells). Try a smaller test case.',
  TOO_MANY_DP: 'This test case needs too many table updates to visualize. Try a smaller test case.',
  DIM3: 'The DP visualizer supports 1D and 2D tables only. This code uses a table with more dimensions.',
  TOO_DEEP:
    'This recursion goes too deep and may never reach a base case. Check the base case, or try a smaller test case.',
}

export class RecursionInputError extends Error {
  constructor(code, message) {
    super(message || ERROR_MESSAGES[code] || ERROR_MESSAGES.UNDERSTAND)
    this.code = code
  }
}

const fail = () => {
  throw new RecursionInputError('UNDERSTAND')
}
// A construct we recognise as valid code but deliberately do not execute
// (array declarations, unknown library calls, mutation of lists ...).
const unsupported = () => {
  throw new RecursionInputError('UNSUPPORTED')
}

// ---------------------------------------------------------------------
// 1. Tokenizer
// ---------------------------------------------------------------------
const OPS3 = ['<<=', '>>=']
const OPS2 = [
  '==', '!=', '<=', '>=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '++', '--',
  '<<', '>>', '->', '::', '**',
]

/** Value of a simple numeric #define body: `1e9`, `1000000007`, `1e9 + 7`. */
function constantFromText(text) {
  const t = text.replace(/[()]/g, '').replace(/(\d)[LlUu]+\b/g, '$1').trim()
  const num = '(\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?)'
  const m = new RegExp(`^${num}(?:\\s*([+\\-*])\\s*${num})?$`).exec(t)
  if (!m) return undefined
  const a = Number(m[1])
  if (!m[2]) return a
  const b = Number(m[3])
  return m[2] === '+' ? a + b : m[2] === '-' ? a - b : a * b
}

function tokenize(src, family) {
  const py = family === 'python'
  const toks = []
  const defines = {}
  toks.defines = defines
  const n = src.length
  const indents = [0]
  let i = 0
  let line = 1
  let depth = 0
  let atLineStart = true
  const push = (t, v) => toks.push({ t, v, line })

  while (i < n) {
    if (py && atLineStart && depth === 0) {
      let col = 0
      let j = i
      while (j < n && (src[j] === ' ' || src[j] === '\t')) {
        col += src[j] === '\t' ? 4 : 1
        j++
      }
      if (j >= n) {
        i = j
        break
      }
      if (src[j] === '\n' || src[j] === '\r' || src[j] === '#') {
        while (j < n && src[j] !== '\n') j++
        i = j < n ? j + 1 : j
        line++
        continue
      }
      i = j
      if (col > indents[indents.length - 1]) {
        indents.push(col)
        push('indent')
      } else {
        while (col < indents[indents.length - 1]) {
          indents.pop()
          push('dedent')
        }
      }
      atLineStart = false
      continue
    }

    const c = src[i]

    if (c === '\n') {
      line++
      i++
      if (py && depth === 0) {
        const last = toks[toks.length - 1]
        if (last && last.t !== 'nl') push('nl')
        atLineStart = true
      }
      continue
    }
    if (c === ' ' || c === '\t' || c === '\r') {
      i++
      continue
    }
    if (py && c === '\\' && src[i + 1] === '\n') {
      i += 2
      line++
      continue
    }

    // comments
    if (py && c === '#') {
      while (i < n && src[i] !== '\n') i++
      continue
    }
    if (!py && c === '#') {
      // preprocessor line. #include is ignored; simple numeric
      // `#define NAME value` constants are remembered (e.g. INF, MOD).
      let j = i
      while (j < n && src[j] !== '\n') j++
      const dm = /^#\s*define\s+([A-Za-z_]\w*)\s+(.+?)\s*$/.exec(src.slice(i, j))
      if (dm) {
        const v = constantFromText(dm[2])
        if (v !== undefined) defines[dm[1]] = v
      }
      i = j
      continue
    }
    if (!py && c === '/' && src[i + 1] === '/') {
      while (i < n && src[i] !== '\n') i++
      continue
    }
    if (!py && c === '/' && src[i + 1] === '*') {
      i += 2
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') line++
        i++
      }
      if (i >= n) fail()
      i += 2
      continue
    }

    // strings
    if (c === '"' || (py && c === "'")) {
      const triple = py && src.startsWith(c.repeat(3), i)
      let text = ''
      if (triple) {
        const close = src.indexOf(c.repeat(3), i + 3)
        if (close < 0) fail()
        text = src.slice(i + 3, close)
        for (let k = i; k < close; k++) if (src[k] === '\n') line++
        i = close + 3
      } else {
        i++
        const esc = { n: '\n', t: '\t', r: '\r', '0': '\0', '\\': '\\', '"': '"', "'": "'" }
        while (i < n && src[i] !== c) {
          if (src[i] === '\\') {
            i++
            text += esc[src[i]] !== undefined ? esc[src[i]] : '\\' + src[i]
          } else {
            if (src[i] === '\n') fail()
            text += src[i]
          }
          i++
        }
        if (i >= n) fail()
        i++
      }
      push('str', text)
      continue
    }
    // C/C++/Java character literal -> its numeric code
    if (!py && c === "'") {
      let j = i + 1
      let ch = src[j]
      if (ch === '\\') {
        j++
        const esc = { n: 10, t: 9, r: 13, '0': 0 }
        ch = String.fromCharCode(esc[src[j]] ?? src.charCodeAt(j))
      }
      if (src[j + 1] !== "'") fail()
      push('num', ch.charCodeAt(0))
      i = j + 2
      continue
    }

    // numbers
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      const m = /^(0[xX][0-9a-fA-F]+|\d[\d_]*(\.\d*)?([eE][+-]?\d+)?|\.\d+([eE][+-]?\d+)?)/.exec(src.slice(i))
      let text = m[0]
      i += text.length
      while (!py && i < n && /[uUlLfF]/.test(src[i])) i++
      push('num', Number(text.replace(/_/g, '')))
      continue
    }

    // identifiers / keywords
    if (/[A-Za-z_$]/.test(c)) {
      let j = i + 1
      while (j < n && /[A-Za-z0-9_$]/.test(src[j])) j++
      push('id', src.slice(i, j))
      i = j
      continue
    }

    // operators
    const three = src.slice(i, i + 3)
    const two = src.slice(i, i + 2)
    let op = null
    if (py && three === '//=') op = '//='
    else if (OPS3.includes(three)) op = three
    else if (py && two === '//') op = '//'
    else if (OPS2.includes(two)) op = two
    else if ('+-*/%=<>!&|^~?:;,.(){}[]'.includes(c)) op = c
    else fail()

    if (op === '(' || op === '[' || op === '{') depth++
    if (op === ')' || op === ']' || op === '}') depth = Math.max(0, depth - 1)
    push('op', op)
    i += op.length
  }

  if (py) {
    const last = toks[toks.length - 1]
    if (last && last.t !== 'nl' && last.t !== 'dedent') push('nl')
    while (indents.length > 1) {
      indents.pop()
      push('dedent')
    }
  }
  return toks
}

const isOpTok = (tk, v) => tk && tk.t === 'op' && tk.v === v
const isIdTok = (tk, v) => tk && tk.t === 'id' && tk.v === v

function matchClose(toks, openIdx, open, close) {
  let d = 0
  for (let i = openIdx; i < toks.length; i++) {
    if (isOpTok(toks[i], open)) d++
    else if (isOpTok(toks[i], close)) {
      d--
      if (d === 0) return i
    }
  }
  return -1
}

// ---------------------------------------------------------------------
// 2. Function discovery
// ---------------------------------------------------------------------
const CONTROL_WORDS = new Set([
  'if', 'while', 'for', 'switch', 'return', 'else', 'catch', 'sizeof', 'new', 'do', 'elif',
])

function splitTopLevel(toks) {
  const groups = []
  let cur = []
  let d = 0
  toks.forEach((tk) => {
    if (tk.t === 'op' && (tk.v === '(' || tk.v === '[' || tk.v === '{')) d++
    if (tk.t === 'op' && (tk.v === ')' || tk.v === ']' || tk.v === '}')) d--
    if (d === 0 && isOpTok(tk, ',')) {
      groups.push(cur)
      cur = []
    } else cur.push(tk)
  })
  if (cur.length) groups.push(cur)
  return groups
}

function parseCParams(toks) {
  if (toks.length === 0) return []
  if (toks.length === 1 && isIdTok(toks[0], 'void')) return []
  return splitTopLevel(toks).map((g) => {
    const ids = g.filter((tk) => tk.t === 'id')
    if (ids.length < 2) fail()
    return { name: ids[ids.length - 1].v }
  })
}

function parsePyParams(toks) {
  if (toks.length === 0) return []
  const groups = splitTopLevel(toks)
  if (groups[0] && groups[0][0] && isIdTok(groups[0][0], 'self')) groups.shift()
  return groups.map((g) => {
    if (!g[0] || g[0].t !== 'id') fail()
    const eq = g.findIndex((tk) => isOpTok(tk, '='))
    let def
    if (eq >= 0) {
      if (g[eq + 1] && g[eq + 1].t === 'num' && g.length === eq + 2) def = g[eq + 1].v
      else fail()
    }
    return { name: g[0].v, def }
  })
}

function skipPyBlock(toks, colonIdx) {
  let k = colonIdx
  while (k < toks.length && toks[k].t !== 'nl') k++
  k++
  if (toks[k] && toks[k].t === 'indent') {
    let d = 0
    for (; k < toks.length; k++) {
      if (toks[k].t === 'indent') d++
      else if (toks[k].t === 'dedent') {
        d--
        if (d === 0) return k + 1
      }
    }
  }
  return k
}

function findFunctions(toks, family) {
  const fns = []
  let i = 0
  if (family === 'python') {
    while (i < toks.length) {
      if (isIdTok(toks[i], 'def') && toks[i + 1] && toks[i + 1].t === 'id' && isOpTok(toks[i + 2], '(')) {
        const close = matchClose(toks, i + 2, '(', ')')
        if (close < 0) fail()
        let k = close + 1
        while (k < toks.length && !isOpTok(toks[k], ':')) k++
        if (k >= toks.length) fail()
        const end = skipPyBlock(toks, k)
        fns.push({
          name: toks[i + 1].v,
          paramToks: toks.slice(i + 3, close),
          bodyPos: k,
          bodyEnd: end,
          tokens: toks,
          family,
        })
        i = end
        continue
      }
      i++
    }
    return fns
  }

  while (i < toks.length) {
    const tk = toks[i]
    const prev = toks[i - 1]
    if (
      tk.t === 'id' &&
      isOpTok(toks[i + 1], '(') &&
      prev &&
      prev.t === 'id' &&
      !CONTROL_WORDS.has(tk.v) &&
      !CONTROL_WORDS.has(prev.v)
    ) {
      const close = matchClose(toks, i + 1, '(', ')')
      if (close > 0) {
        let k = close + 1
        while (toks[k] && toks[k].t === 'id') k++ // throws X / const / noexcept
        if (isOpTok(toks[k], '{')) {
          const end = matchClose(toks, k, '{', '}')
          if (end < 0) fail()
          if (tk.v !== 'main') {
            fns.push({
              name: tk.v,
              paramToks: toks.slice(i + 2, close),
              bodyPos: k,
              bodyEnd: end + 1,
              tokens: toks,
              family,
            })
          }
          i = end + 1
          continue
        }
      }
    }
    i++
  }
  return fns
}

function isRecursive(fn) {
  const { tokens, name } = fn
  for (let i = fn.bodyPos; i < fn.bodyEnd; i++) {
    if (isIdTok(tokens[i], name) && isOpTok(tokens[i + 1], '(')) return true
  }
  return false
}

// ---------------------------------------------------------------------
// 3. Parser -> AST
// ---------------------------------------------------------------------
const TYPE_WORDS = new Set([
  'int', 'long', 'short', 'float', 'double', 'char', 'bool', 'boolean', 'unsigned',
  'signed', 'auto', 'var', 'final', 'const', 'static', 'size_t',
])
const INT_TYPES = new Set(['int', 'long', 'short', 'char', 'size_t', 'unsigned', 'signed'])
// Input / diagnostics statements we skip (output is NOT skipped: print,
// printf, puts, putchar, cout and System.out are executed and recorded).
const IO_WORDS = new Set(['scanf', 'cin', 'cerr', 'clog', 'fprintf', 'assert', 'getchar', 'fflush'])
const ASSIGN_OPS = new Set(['=', '+=', '-=', '*=', '/=', '%=', '//='])
const PREC = {
  '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5,
  '==': 6, '!=': 6, '<': 7, '<=': 7, '>': 7, '>=': 7,
  '<<': 8, '>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10, '//': 10,
}
const QUALIFIER_OK = new Set(['Math', 'std', 'math', 'this', 'self'])

function constantFor(qual, name) {
  if (name === 'MAX_VALUE') return qual === 'Long' ? 9223372036854775807 : qual === 'Double' ? 1.7976931348623157e308 : 2147483647
  if (name === 'MIN_VALUE') return qual === 'Long' ? -9223372036854775808 : qual === 'Double' ? 5e-324 : -2147483648
  if (name === 'inf' && qual === 'math') return Infinity
  return undefined
}

const GLOBAL_CONSTANTS = {
  INT_MAX: 2147483647,
  INT_MIN: -2147483648,
  LLONG_MAX: 9223372036854775807,
  LLONG_MIN: -9223372036854775808,
  UINT_MAX: 4294967295,
  inf: Infinity,
}

class Parser {
  constructor(toks, pos, family) {
    this.toks = toks
    this.pos = pos
    this.py = family === 'python'
  }
  peek(o = 0) {
    return this.toks[this.pos + o]
  }
  next() {
    return this.toks[this.pos++]
  }
  isOp(v, o = 0) {
    return isOpTok(this.peek(o), v)
  }
  isId(v, o = 0) {
    return isIdTok(this.peek(o), v)
  }
  expectOp(v) {
    if (!this.isOp(v)) fail()
    return this.next()
  }

  endStmt() {
    if (this.py) {
      const t = this.peek()
      if (!t || t.t === 'dedent') return
      if (t.t !== 'nl') fail()
      this.next()
    } else {
      this.expectOp(';')
    }
  }

  parseBlock() {
    if (this.py) {
      this.expectOp(':')
      if (this.peek() && this.peek().t === 'nl') {
        this.next()
        if (!this.peek() || this.peek().t !== 'indent') fail()
        this.next()
        const body = []
        while (this.peek() && this.peek().t !== 'dedent') body.push(this.parseStatement())
        this.next()
        return body
      }
      return [this.parseStatement()]
    }
    if (this.isOp('{')) {
      this.next()
      const body = []
      while (!this.isOp('}')) {
        if (!this.peek()) fail()
        body.push(this.parseStatement())
      }
      this.next()
      return body
    }
    return [this.parseStatement()]
  }

  /** At `<`: skips a template argument list, returns how many extra
   *  `vector` words it contained (vector<vector<int>> -> 1). */
  skipGenerics() {
    let d = 0
    let vecs = 0
    do {
      const tk = this.next()
      if (!tk) fail()
      if (isOpTok(tk, '<')) d++
      else if (isOpTok(tk, '>')) d--
      else if (isOpTok(tk, '>>')) d -= 2
      else if (tk.t === 'id' && tk.v === 'vector') vecs++
    } while (d > 0)
    return vecs
  }

  parseBraceList() {
    this.expectOp('{')
    const items = []
    while (!this.isOp('}')) {
      if (this.isOp('{')) unsupported()
      items.push(this.parseAssign())
      if (this.isOp(',')) this.next()
      else break
    }
    this.expectOp('}')
    return items
  }

  skipIoStatement() {
    let d = 0
    for (;;) {
      const t = this.peek()
      if (!t) fail()
      if (t.t === 'op' && (t.v === '(' || t.v === '[')) d++
      if (t.t === 'op' && (t.v === ')' || t.v === ']')) d--
      if (this.py) {
        if (t.t === 'nl' && d <= 0) {
          this.next()
          return
        }
        if (t.t === 'dedent' && d <= 0) return
      } else if (isOpTok(t, ';') && d <= 0) {
        this.next()
        return
      }
      this.next()
    }
  }

  parseStatement() {
    const t = this.peek()
    if (!t) fail()
    if (isOpTok(t, ';')) {
      this.next()
      return { k: 'empty' }
    }
    if (!this.py && isOpTok(t, '{')) return { k: 'block', body: this.parseBlock() }

    if (t.t === 'id') {
      switch (t.v) {
        case 'if':
          return this.parseIf()
        case 'while':
          return this.parseWhile()
        case 'for':
          return this.parseFor()
        case 'return':
          return this.parseReturn()
        case 'break':
        case 'continue':
          this.next()
          this.endStmt()
          return { k: t.v }
        case 'pass':
          if (this.py) {
            this.next()
            this.endStmt()
            return { k: 'empty' }
          }
          break
        default:
      }
      // C++ stream output:  cout << a << " " << endl;
      if (!this.py && (t.v === 'cout' || (t.v === 'std' && this.isOp('::', 1) && this.isId('cout', 2)))) {
        return this.parseCout()
      }
      const ioName = t.v === 'std' && this.isOp('::', 1) && this.peek(2) ? this.peek(2).v : t.v
      if (IO_WORDS.has(ioName) && (this.isOp('(', 1) || this.isOp('.', 1) || this.isOp('::', 1) || this.isOp('<<', 1) || this.isOp('>>', 1))) {
        this.skipIoStatement()
        return { k: 'empty' }
      }
      // C++:  vector<int> dp(n + 1, 0);
      if (!this.py && (t.v === 'vector' || (t.v === 'std' && this.isOp('::', 1) && this.isId('vector', 2)))) {
        const tokStart = this.pos
        if (t.v === 'std') {
          this.next()
          this.next()
        }
        this.next()
        if (!this.isOp('<')) fail()
        const depth = 1 + this.skipGenerics()
        const nm = this.next()
        if (!nm || nm.t !== 'id') fail()
        let e
        if (this.isOp('(')) {
          this.next()
          const args = []
          while (!this.isOp(')')) {
            args.push(this.parseAssign())
            if (this.isOp(',')) this.next()
            else break
          }
          this.expectOp(')')
          e = { k: 'newvec', depth, args }
        } else if (this.isOp('=')) {
          this.next()
          e = this.parseAssign()
        } else unsupported()
        const tokEnd = this.pos
        this.endStmt()
        return { k: 'decl', items: [{ name: nm.v, e }], tokStart, tokEnd }
      }
      // Java:  int[] dp = new int[n + 1];   int[][] dp = new int[n][m];
      if (!this.py && TYPE_WORDS.has(t.v)) {
        let k = 0
        while (this.peek(k) && this.peek(k).t === 'id' && TYPE_WORDS.has(this.peek(k).v)) k++
        if (this.isOp('[', k) && this.isOp(']', k + 1)) {
          const tokStart = this.pos
          this.pos += k
          while (this.isOp('[') && this.isOp(']', 1)) {
            this.next()
            this.next()
          }
          const nm = this.next()
          if (!nm || nm.t !== 'id') fail()
          let e = null
          if (this.isOp('=')) {
            this.next()
            if (this.isOp('{')) unsupported()
            e = this.parseAssign()
          }
          const tokEnd = this.pos
          this.endStmt()
          return { k: 'decl', items: [{ name: nm.v, e }], tokStart, tokEnd }
        }
      }
      if (!this.py && TYPE_WORDS.has(t.v) && this.peek(1) && this.peek(1).t === 'id') {
        const d = this.parseDecl()
        this.endStmt()
        return d
      }
    }
    const tokStart = this.pos
    const e = this.parseExpr()
    const tokEnd = this.pos
    this.endStmt()
    return { k: 'expr', e, tokStart, tokEnd }
  }

  parseCout() {
    const tokStart = this.pos
    if (this.isId('std')) {
      this.next()
      this.next()
    }
    this.next() // cout
    const args = []
    while (this.isOp('<<')) {
      this.next()
      args.push(this.parseBinary(9))
    }
    if (args.length === 0) fail()
    const tokEnd = this.pos
    this.endStmt()
    return { k: 'expr', e: { k: 'call', name: '__cout', args }, tokStart, tokEnd }
  }

  parseDecl() {
    const tokStart = this.pos
    while (this.peek() && this.peek().t === 'id' && TYPE_WORDS.has(this.peek().v) && this.peek(1) && this.peek(1).t === 'id') {
      this.next()
    }
    const items = []
    for (;;) {
      const nm = this.next()
      if (!nm || nm.t !== 'id') fail()
      let dims = null
      if (this.isOp('[')) {
        dims = []
        while (this.isOp('[')) {
          this.next()
          if (this.isOp(']')) unsupported()
          dims.push(this.parseAssign())
          this.expectOp(']')
        }
      }
      let e = null
      let initList = null
      if (this.isOp('=')) {
        this.next()
        if (this.isOp('{')) {
          if (!dims) unsupported()
          initList = this.parseBraceList()
        } else e = this.parseAssign()
      }
      items.push({ name: nm.v, e, dims, initList })
      if (this.isOp(',')) {
        this.next()
        continue
      }
      break
    }
    return { k: 'decl', items, tokStart, tokEnd: this.pos }
  }

  parseIf() {
    this.next() // if | elif
    let cond
    let condStart
    let condEnd
    if (this.py) {
      condStart = this.pos
      cond = this.parseExpr()
      condEnd = this.pos
    } else {
      this.expectOp('(')
      condStart = this.pos
      cond = this.parseExpr()
      condEnd = this.pos
      this.expectOp(')')
    }
    const then = this.parseBlock()
    let els = []
    if (this.py && this.isId('elif')) {
      els = [this.parseIf()]
    } else if (this.isId('else')) {
      this.next()
      if (!this.py && this.isId('if')) els = [this.parseIf()]
      else els = this.parseBlock()
    }
    return { k: 'if', cond, condStart, condEnd, then, els }
  }

  parseWhile() {
    this.next()
    let cond
    if (this.py) cond = this.parseExpr()
    else {
      this.expectOp('(')
      cond = this.parseExpr()
      this.expectOp(')')
    }
    return { k: 'while', cond, body: this.parseBlock() }
  }

  parseFor() {
    this.next()
    if (this.py) {
      const v = this.next()
      if (!v || v.t !== 'id') fail()
      if (!this.isId('in')) fail()
      this.next()
      if (!(this.isId('range') && this.isOp('(', 1))) {
        // for x in some_list:
        return { k: 'foreach', name: v.v, e: this.parseExpr(), body: this.parseBlock() }
      }
      this.next()
      this.expectOp('(')
      const args = []
      while (!this.isOp(')')) {
        args.push(this.parseAssign())
        if (this.isOp(',')) this.next()
        else break
      }
      this.expectOp(')')
      if (args.length < 1 || args.length > 3) fail()
      return { k: 'forrange', name: v.v, args, body: this.parseBlock() }
    }
    this.expectOp('(')
    // C++ / Java range-for:  for (int c : coins)   for (auto& c : coins)
    {
      let k = 0
      while (this.peek(k) && ((this.peek(k).t === 'id' && TYPE_WORDS.has(this.peek(k).v)) || isOpTok(this.peek(k), '&'))) k++
      if (k > 0 && this.peek(k) && this.peek(k).t === 'id' && isOpTok(this.peek(k + 1), ':')) {
        const nm = this.peek(k).v
        this.pos += k + 2
        const e = this.parseExpr()
        this.expectOp(')')
        return { k: 'foreach', name: nm, e, body: this.parseBlock() }
      }
    }
    let init = { k: 'empty' }
    if (!this.isOp(';')) {
      const t = this.peek()
      if (t.t === 'id' && TYPE_WORDS.has(t.v) && this.peek(1) && this.peek(1).t === 'id') init = this.parseDecl()
      else init = { k: 'expr', e: this.parseExpr() }
    }
    this.expectOp(';')
    const cond = this.isOp(';') ? null : this.parseExpr()
    this.expectOp(';')
    const step = this.isOp(')') ? null : this.parseExpr()
    this.expectOp(')')
    return { k: 'for', init, cond, step, body: this.parseBlock() }
  }

  parseReturn() {
    this.next()
    const t = this.peek()
    const noValue = this.py ? !t || t.t === 'nl' || t.t === 'dedent' : isOpTok(t, ';')
    if (noValue) {
      this.endStmt()
      return { k: 'return', e: null }
    }
    const tokStart = this.pos
    const e = this.parseExpr()
    const tokEnd = this.pos
    this.endStmt()
    return { k: 'return', e, tokStart, tokEnd }
  }

  // ----- expressions ---------------------------------------------------
  parseExpr() {
    return this.parseAssign()
  }

  parseAssign() {
    const t = this.peek()
    const o = this.peek(1)
    if (t && t.t === 'id' && o && o.t === 'op' && ASSIGN_OPS.has(o.v)) {
      this.next()
      this.next()
      return { k: 'assign', name: t.v, op: o.v, e: this.parseAssign() }
    }
    const left = this.parseTernary()
    const nt = this.peek()
    // dp[i] = ...   dp[i][j] += ...
    if (left.k === 'index' && nt && nt.t === 'op' && ASSIGN_OPS.has(nt.v)) {
      this.next()
      return { k: 'iassign', target: left, op: nt.v, e: this.parseAssign() }
    }
    return left
  }

  parseTernary() {
    const c = this.parseBinary(1)
    if (!this.py && this.isOp('?')) {
      this.next()
      const a = this.parseAssign()
      this.expectOp(':')
      const b = this.parseAssign()
      return { k: 'cond', c, a, b }
    }
    if (this.py && this.isId('if')) {
      this.next()
      const cond = this.parseBinary(1)
      if (!this.isId('else')) fail()
      this.next()
      const b = this.parseTernary()
      return { k: 'cond', c: cond, a: c, b }
    }
    return c
  }

  parseBinary(minPrec) {
    let left
    if (this.py && this.isId('not')) {
      this.next()
      left = { k: 'un', op: '!', e: this.parseBinary(6) }
    } else {
      left = this.parseUnary()
    }
    for (;;) {
      const t = this.peek()
      if (!t) break
      let op = null
      if (t.t === 'op') op = t.v
      else if (this.py && t.t === 'id' && (t.v === 'and' || t.v === 'or')) op = t.v === 'and' ? '&&' : '||'
      const p = op && PREC[op]
      if (!p || p < minPrec) break
      this.next()
      const right = this.parseBinary(p + 1)
      left = { k: 'bin', op, l: left, r: right }
    }
    return left
  }

  parseUnary() {
    const t = this.peek()
    if (t && t.t === 'op') {
      if (t.v === '-' || t.v === '+' || t.v === '!' || t.v === '~') {
        this.next()
        return { k: 'un', op: t.v, e: this.parseUnary() }
      }
      if ((t.v === '++' || t.v === '--') && this.peek(1) && this.peek(1).t === 'id') {
        this.next()
        const nm = this.next().v
        return { k: 'incdec', name: nm, delta: t.v === '++' ? 1 : -1, prefix: true }
      }
    }
    return this.parsePow()
  }

  parsePow() {
    const base = this.parsePostfix()
    if (this.py && this.isOp('**')) {
      this.next()
      return { k: 'bin', op: '**', l: base, r: this.parseUnary() }
    }
    return base
  }

  parsePostfix() {
    let e = this.parsePrimary()
    for (;;) {
      if (this.isOp('[')) {
        this.next()
        if (this.py && this.isOp(':')) {
          this.next()
          const hi = this.isOp(']') ? null : this.parseAssign()
          this.expectOp(']')
          e = { k: 'slice', e, lo: null, hi }
          continue
        }
        const idx = this.parseAssign()
        if (this.py && this.isOp(':')) {
          this.next()
          const hi = this.isOp(']') ? null : this.parseAssign()
          this.expectOp(']')
          e = { k: 'slice', e, lo: idx, hi }
          continue
        }
        this.expectOp(']')
        e = { k: 'index', e, i: idx }
        continue
      }
      break
    }
    if (!this.py && e.k === 'var' && (this.isOp('++') || this.isOp('--'))) {
      const d = this.next().v === '++' ? 1 : -1
      return { k: 'incdec', name: e.name, delta: d, prefix: false }
    }
    return e
  }

  parsePrimary() {
    const t = this.next()
    if (!t) fail()
    if (t.t === 'num') return { k: 'num', v: t.v }
    if (t.t === 'str') return { k: 'str', v: t.v }
    if (this.py && t.t === 'op' && t.v === '[') {
      if (this.isOp(']')) {
        this.next()
        return { k: 'list', items: [] }
      }
      const first = this.parseAssign()
      if (this.isId('for')) {
        this.next()
        const v = this.next()
        if (!v || v.t !== 'id' || !this.isId('in')) fail()
        this.next()
        if (!this.isId('range')) unsupported()
        this.next()
        this.expectOp('(')
        const args = []
        while (!this.isOp(')')) {
          args.push(this.parseAssign())
          if (this.isOp(',')) this.next()
          else break
        }
        this.expectOp(')')
        if (args.length < 1 || args.length > 3) fail()
        this.expectOp(']')
        return { k: 'listcomp', e: first, name: v.v, args }
      }
      const items = [first]
      while (this.isOp(',')) {
        this.next()
        if (this.isOp(']')) break
        items.push(this.parseAssign())
      }
      this.expectOp(']')
      return { k: 'list', items }
    }
    if (t.t === 'op' && t.v === '(') {
      // C-style cast: (int) x
      const a = this.peek()
      if (!this.py && a && a.t === 'id' && TYPE_WORDS.has(a.v) && this.isOp(')', 1)) {
        this.next()
        this.next()
        const e = this.parseUnary()
        return INT_TYPES.has(a.v) ? { k: 'un', op: 'trunc', e } : e
      }
      const e = this.parseExpr()
      this.expectOp(')')
      return e
    }
    if (t.t === 'id') {
      if (t.v === 'true' || t.v === 'True') return { k: 'num', v: true }
      if (t.v === 'false' || t.v === 'False') return { k: 'num', v: false }
      let name = t.v
      // Java: new int[n + 1]   new int[n + 1][m + 1]   new boolean[n]
      if (name === 'new') {
        const ty = this.next()
        if (!ty || ty.t !== 'id' || !TYPE_WORDS.has(ty.v) || !this.isOp('[')) unsupported()
        const dims = []
        while (this.isOp('[')) {
          this.next()
          if (this.isOp(']')) unsupported()
          dims.push(this.parseAssign())
          this.expectOp(']')
        }
        return { k: 'newarr', dims, fill: ty.v === 'boolean' || ty.v === 'bool' ? false : 0 }
      }
      // C++: vector<int>(n + 1, 0)   vector<vector<int>>(n + 1, vector<int>(m + 1))
      if (name === 'std' && this.isOp('::') && this.isId('vector', 1)) {
        this.next()
        this.next()
        name = 'vector'
      }
      if (name === 'vector' && this.isOp('<')) {
        const depth = 1 + this.skipGenerics()
        this.expectOp('(')
        const args = []
        while (!this.isOp(')')) {
          args.push(this.parseAssign())
          if (this.isOp(',')) this.next()
          else break
        }
        this.expectOp(')')
        return { k: 'newvec', depth, args }
      }
      // Java output: System.out.println / print / printf
      if (
        name === 'System' &&
        this.isOp('.') &&
        this.isId('out', 1) &&
        this.isOp('.', 2) &&
        this.peek(3) &&
        ['println', 'print', 'printf', 'format'].includes(this.peek(3).v)
      ) {
        const m = this.peek(3).v
        this.pos += 4
        name = m === 'println' ? '__println' : m === 'print' ? '__print' : '__printf'
        if (!this.isOp('(')) fail()
      }
      // nums.length / nums.size() / nums.length()
      if (
        this.isOp('.') &&
        this.peek(1) &&
        (isIdTok(this.peek(1), 'length') || isIdTok(this.peek(1), 'size')) &&
        !QUALIFIER_OK.has(name)
      ) {
        this.next()
        this.next()
        if (this.isOp('(')) {
          this.next()
          this.expectOp(')')
        }
        return { k: 'len', e: { k: 'var', name } }
      }
      // Qualified names: Math.max, std::max, Main.fact, this.f ...
      while ((this.isOp('.') || this.isOp('::')) && this.peek(1) && this.peek(1).t === 'id') {
        if (!(QUALIFIER_OK.has(name) || /^[A-Z]/.test(name))) unsupported()
        this.next()
        const qual = name
        name = this.next().v
        if (name === 'endl') break
        if (!this.isOp('(')) {
          const c = constantFor(qual, name)
          if (c !== undefined) return { k: 'num', v: c }
          unsupported()
        }
      }
      if (name === 'endl') return { k: 'str', v: '\n' }
      if (this.isOp('(')) {
        if (this.py && name === 'print') name = '__pyprint'
        else if (!this.py && (name === 'printf' || name === 'puts' || name === 'putchar')) {
          name = name === 'printf' ? '__printf' : name === 'puts' ? '__println' : '__putchar'
        }
        this.next()
        const args = []
        while (!this.isOp(')')) {
          args.push(this.parseAssign())
          if (this.isOp(',')) this.next()
          else break
        }
        this.expectOp(')')
        return { k: 'call', name, args }
      }
      return { k: 'var', name }
    }
    return fail()
  }
}

// ---------------------------------------------------------------------
// 4. Evaluator
// ---------------------------------------------------------------------
const BUILTINS = {
  abs: (a) => Math.abs(a),
  fabs: (a) => Math.abs(a),
  max: (...a) => (a.length === 1 && Array.isArray(a[0]) ? Math.max(...a[0]) : Math.max(...a)),
  min: (...a) => (a.length === 1 && Array.isArray(a[0]) ? Math.min(...a[0]) : Math.min(...a)),
  pow: (a, b) => Math.pow(a, b),
  sqrt: (a) => Math.sqrt(a),
  floor: (a) => Math.floor(a),
  ceil: (a) => Math.ceil(a),
  float: (a) => (a === 'inf' ? Infinity : a === '-inf' ? -Infinity : Number(a)),
  int: (a) => Math.trunc(a),
}

const tokenText = (tk) => (tk.t === 'num' ? String(tk.v) : tk.t === 'str' ? JSON.stringify(tk.v) : tk.v)

/** Joins tokens into readable source text: `n * factorial(n - 1)`. */
function joinTokens(list) {
  let out = ''
  list.forEach((tk, i) => {
    const s = tokenText(tk)
    const prev = list[i - 1]
    const prevIsValue = prev && (prev.t === 'id' || prev.t === 'num' || prev.t === 'str' || isOpTok(prev, ')') || isOpTok(prev, ']'))
    const tight =
      i === 0 ||
      isOpTok(tk, ')') ||
      isOpTok(tk, ']') ||
      isOpTok(tk, ',') ||
      isOpTok(tk, '.') ||
      isOpTok(tk, '::') ||
      ((isOpTok(tk, '(') || isOpTok(tk, '[')) && prev && (prev.t === 'id' || isOpTok(prev, ')') || isOpTok(prev, ']'))) ||
      isOpTok(prev, '(') ||
      isOpTok(prev, '[') ||
      isOpTok(prev, '.') ||
      isOpTok(prev, '::') ||
      // unary minus / not:  -n   !done
      ((isOpTok(prev, '-') || isOpTok(prev, '!') || isOpTok(prev, '~')) && (i < 2 || !(list[i - 2].t === 'id' || list[i - 2].t === 'num' || isOpTok(list[i - 2], ')') || isOpTok(list[i - 2], ']'))) && prevIsValue !== undefined)
    out += (tight ? '' : ' ') + s
  })
  return out
}

export function formatValue(v) {
  if (v === undefined || v === null) return ''
  if (Array.isArray(v)) {
    const shown = v.slice(0, 6).map(formatValue).join(', ')
    return `[${shown}${v.length > 6 ? ', …' : ''}]`
  }
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return Number.isNaN(v) ? 'NaN' : v > 0 ? '∞' : '-∞'
    if (Number.isInteger(v)) return Math.abs(v) >= 1e21 ? v.toExponential(4) : String(v)
    return String(Number(v.toFixed(6)))
  }
  return String(v)
}

// ---------------------------------------------------------------------
// DP helpers: expression printing for "formula" / "values" lines.
// ---------------------------------------------------------------------
const cellLabel = (table, idxs) => `${table.name}[${idxs.join('][')}]`

/** Short text for a table tile. */
export function tileText(v) {
  if (typeof v === 'boolean') return v ? 'T' : 'F'
  return formatValue(v)
}

function deepCopy(a) {
  return Array.isArray(a) ? a.map(deepCopy) : a
}

const fmtVal = (v, py) => (typeof v === 'boolean' && py ? (v ? 'True' : 'False') : formatValue(v))

function binSrc(n, sub, py) {
  const p = PREC[n.op] || 0
  const side = (c, right) => {
    const t = sub(c)
    if (c.k === 'bin') {
      const cp = PREC[c.op] || 0
      if (cp < p || (right && cp === p && ['-', '/', '%', '//'].includes(n.op))) return `(${t})`
    } else if (c.k === 'cond') return `(${t})`
    return t
  }
  const opText = py ? (n.op === '&&' ? 'and' : n.op === '||' ? 'or' : n.op) : n.op
  return `${side(n.l, false)} ${opText} ${side(n.r, true)}`
}

/** Symbolic source text of an expression, e.g. `dp[i - 1] + dp[i - 2]`. */
function exprSrc(n, py) {
  const sub = (c) => exprSrc(c, py)
  switch (n.k) {
    case 'num':
      return fmtVal(n.v, py)
    case 'str':
      return JSON.stringify(n.v)
    case 'var':
      return n.name
    case 'index':
      return `${sub(n.e)}[${sub(n.i)}]`
    case 'slice':
      return `${sub(n.e)}[${n.lo ? sub(n.lo) : ''}:${n.hi ? sub(n.hi) : ''}]`
    case 'len':
      return py ? `len(${sub(n.e)})` : `${sub(n.e)}.length`
    case 'un': {
      const inner = n.e.k === 'bin' || n.e.k === 'cond' ? `(${sub(n.e)})` : sub(n.e)
      return `${n.op === 'trunc' ? '(int)' : n.op === '!' && py ? 'not ' : n.op}${inner}`
    }
    case 'bin':
      return binSrc(n, sub, py)
    case 'call':
      return `${n.name}(${n.args.map(sub).join(', ')})`
    case 'cond':
      return py ? `${sub(n.a)} if ${sub(n.c)} else ${sub(n.b)}` : `${sub(n.c)} ? ${sub(n.a)} : ${sub(n.b)}`
    case 'list':
      return `[${n.items.map(sub).join(', ')}]`
    default:
      return '…'
  }
}

/** Same expression, using what really happened while it was evaluated.
 *  mode 'formula': table reads become concrete cells  (dp[3] = dp[2] + dp[1])
 *  mode 'values' : everything becomes numbers          (1 + 1)               */
function renderExpr(n, mode, info, py) {
  const rec = info.get(n)
  const sub = (c) => renderExpr(c, mode, info, py)
  switch (n.k) {
    case 'num':
    case 'str':
      return exprSrc(n, py)
    case 'var':
      return mode === 'values' && rec ? fmtVal(rec.value, py) : n.name
    case 'index':
      return rec ? (mode === 'formula' ? rec.label : fmtVal(rec.value, py)) : exprSrc(n, py)
    case 'len':
      return mode === 'values' && rec ? fmtVal(rec.value, py) : exprSrc(n, py)
    case 'bin':
      return binSrc(n, sub, py)
    case 'un': {
      const inner = n.e.k === 'bin' || n.e.k === 'cond' ? `(${sub(n.e)})` : sub(n.e)
      return `${n.op === 'trunc' ? '(int)' : n.op === '!' && py ? 'not ' : n.op}${inner}`
    }
    case 'call':
      return `${n.name}(${n.args.map(sub).join(', ')})`
    case 'cond': {
      const c = info.get(n.c)
      if (mode === 'values' && c) return sub(c.value ? n.a : n.b)
      return py ? `${sub(n.a)} if ${sub(n.c)} else ${sub(n.b)}` : `${sub(n.c)} ? ${sub(n.a)} : ${sub(n.b)}`
    }
    default:
      return rec ? fmtVal(rec.value, py) : exprSrc(n, py)
  }
}

class Interpreter {
  constructor(fnMap, targetName, family, opts = {}) {
    this.mode = opts.mode || 'recursion' // 'recursion' | 'dp'
    this.consts = opts.consts || {}
    this.fnMap = fnMap
    this.target = targetName
    this.py = family === 'python'
    this.steps = 0
    this.callDepth = 0
    this.stack = [] // traced call records currently in progress
    this.calls = []
    this.events = []
    this.outputChunks = []
    this.outputLength = 0
    // ---- DP (tabulation) tracking; unused in recursion mode ----
    this.entryFn = null
    this.tables = new Map() // root array -> table record
    this.rowOwner = new Map() // row array -> { table, row }
    this.tableList = []
    this.created = new WeakSet()
    this.createInfo = new WeakMap()
    this.readLog = null
    this.nodeInfo = null
    this.curStmtRef = null
    this.dpEvents = []
    this.dpWriteCount = 0
    this.finalInfo = null
  }

  tick() {
    if (++this.steps > LIMITS.MAX_STEPS) throw new RecursionInputError('TOO_MANY')
  }

  getAst(fn) {
    if (!fn.ast) {
      const p = new Parser(fn.tokens, fn.bodyPos, fn.family)
      fn.ast = p.parseBlock()
    }
    return fn.ast
  }

  // ===================================================================
  // Arrays / DP tables
  // ===================================================================
  markCreated(arr, init) {
    if (this.mode !== 'dp') return
    this.created.add(arr)
    this.createInfo.set(arr, { init })
  }

  makeNested(dims, fill) {
    let total = 1
    dims.forEach((d) => {
      if (typeof d !== 'number' || !Number.isInteger(d) || d < 0) fail()
      total *= Math.max(d, 1)
    })
    if (total > LIMITS.MAX_ALLOC) throw new RecursionInputError('TOO_BIG')
    const build = (k) =>
      Array.from({ length: dims[k] }, () => (k === dims.length - 1 ? fill : build(k + 1)))
    return build(0)
  }

  repeatList(list, times) {
    if (!Number.isInteger(times) || times < 0) fail()
    if (list.length * times > LIMITS.MAX_ALLOC) throw new RecursionInputError('TOO_BIG')
    const out = []
    for (let i = 0; i < times; i++) for (const x of list) out.push(x) // inner lists are shared, as in Python
    this.markCreated(out, 'filled')
    return out
  }

  /** C-style declaration:  int dp[n + 1];   int dp[n][m] = {0}; */
  declArray(it, frame) {
    const dims = it.dims.map((d) => this.evalExpr(d, frame))
    const arr = this.makeNested(dims, 0)
    if (it.initList) {
      const vals = it.initList.map((x) => this.evalExpr(x, frame))
      if (dims.length === 1) {
        if (vals.length > dims[0]) fail()
        vals.forEach((v, i) => {
          arr[i] = v
        })
      } else if (!(vals.length === 1 && vals[0] === 0)) {
        unsupported()
      }
      this.markCreated(arr, 'filled')
    } else {
      this.markCreated(arr, 'uninit') // C does not initialise a local array
    }
    return arr
  }

  currentStmtText() {
    const r = this.curStmtRef
    return r ? this.textOf(r.fn, r.start, r.end) : ''
  }

  scalarVars(frame, used) {
    const names = frame.fn.params.map((p) => p.name)
    const out = {}
    frame.vars.forEach((v, k) => {
      if (names.includes(k) || !(typeof v === 'number' || typeof v === 'boolean')) return
      // a derived temporary left over from an earlier iteration that this
      // statement does not use would only mislead — leave it out
      if (used && frame.prov && frame.prov.has(k) && !used.has(k)) return
      out[k] = formatValue(v)
    })
    return out
  }

  tableOf(arr) {
    const t = this.tables.get(arr)
    if (t) return { table: t, prefix: [] }
    const r = this.rowOwner.get(arr)
    return r ? { table: r.table, prefix: [r.row] } : null
  }

  /** A freshly created array that gets a name becomes a candidate DP table. */
  bindTable(name, value) {
    if (!Array.isArray(value) || !this.created.has(value) || this.tables.has(value) || value.length === 0) return
    let dims
    if (Array.isArray(value[0])) {
      const cols = value[0].length
      if (value.some((r) => !Array.isArray(r) || r.length !== cols)) {
        throw new RecursionInputError('UNSUPPORTED_DP', 'The DP visualizer needs a rectangular table (every row the same length).')
      }
      if (cols > 0 && Array.isArray(value[0][0])) throw new RecursionInputError('DIM3')
      dims = [value.length, cols]
    } else {
      if (value.some(Array.isArray)) throw new RecursionInputError('UNSUPPORTED_DP')
      dims = [value.length]
    }
    const info = this.createInfo.get(value) || { init: 'filled' }
    const rec = {
      id: `t${this.tableList.length + 1}`,
      name,
      dims,
      root: value,
      init: info.init,
      initial: deepCopy(value),
      writes: 0,
      written: new Set(),
    }
    this.tables.set(value, rec)
    if (dims.length === 2) value.forEach((row, r) => this.rowOwner.set(row, { table: rec, row: r }))
    this.tableList.push(rec)
    this.dpEvents.push({
      type: 'table-created',
      table: rec.id,
      name,
      dims,
      init: rec.init,
      initial: rec.initial,
      stmt: this.currentStmtText(),
    })
  }

  flattenIndex(e) {
    const idxNodes = []
    let n = e
    while (n.k === 'index') {
      idxNodes.unshift(n.i)
      n = n.e
    }
    return { baseNode: n, idxNodes }
  }

  /** dp[i]  /  dp[i][j]  read. In DP mode every table read is logged so a
   *  write can say exactly which cells it depended on. */
  evalIndex(e, frame) {
    const { baseNode, idxNodes } = this.flattenIndex(e)
    const base = this.evalExpr(baseNode, frame)
    if (!Array.isArray(base)) fail()
    let cur = base
    const idxs = []
    for (const n of idxNodes) {
      let i = this.evalExpr(n, frame)
      if (typeof i !== 'number' || !Number.isInteger(i) || !Array.isArray(cur)) fail()
      if (this.py && i < 0) i += cur.length
      if (i < 0 || i >= cur.length) {
        throw new RecursionInputError('UNDERSTAND', 'The code reads a list/array position that does not exist for this test case.')
      }
      idxs.push(i)
      cur = cur[i]
    }
    if (this.mode === 'dp' && !Array.isArray(cur)) {
      const ref = this.tableOf(base)
      if (ref) {
        const full = ref.prefix.concat(idxs)
        const label = cellLabel(ref.table, full)
        if (ref.table.init === 'uninit' && !ref.table.written.has(full.join(','))) {
          throw new RecursionInputError(
            'UNDERSTAND',
            `${label} is read before it was assigned. (In C a local array is not initialised automatically.)`
          )
        }
        if (this.readLog) this.readLog.push({ label, cell: full, tableId: ref.table.id, value: cur })
        if (this.nodeInfo) this.nodeInfo.set(e, { label, value: cur })
      } else if (this.nodeInfo) {
        const label = `${baseNode.k === 'var' ? baseNode.name : 'a'}[${idxs.join('][')}]`
        this.nodeInfo.set(e, { label, value: cur })
        if (this.readLog) this.readLog.push({ label, cell: idxs, tableId: null, value: cur })
      }
    }
    return cur
  }

  /** dp[i] = expr   dp[i][j] += expr */
  evalIAssign(e, frame) {
    const { baseNode, idxNodes } = this.flattenIndex(e.target)
    const base = this.evalExpr(baseNode, frame)
    if (!Array.isArray(base)) fail()
    const ref = this.mode === 'dp' ? this.tableOf(base) : null

    // indices first: reads inside them are not "dependencies" of the value
    let container = base
    const idxs = []
    for (let k = 0; k < idxNodes.length; k++) {
      let i = this.evalExpr(idxNodes[k], frame)
      if (typeof i !== 'number' || !Number.isInteger(i) || !Array.isArray(container)) fail()
      if (this.py && i < 0) i += container.length
      if (i < 0 || i >= container.length) {
        throw new RecursionInputError(
          'UNDERSTAND',
          `The code writes outside the table/array (index ${i}, size ${container.length}).`
        )
      }
      idxs.push(i)
      if (k < idxNodes.length - 1) container = container[i]
    }
    const last = idxs[idxs.length - 1]
    const full = ref ? ref.prefix.concat(idxs) : idxs

    const prevLog = this.readLog
    const prevInfo = this.nodeInfo
    if (ref) {
      this.readLog = []
      this.nodeInfo = new Map()
    }
    try {
      let old
      if (e.op !== '=') {
        old = container[last]
        if (ref) {
          const label = cellLabel(ref.table, full)
          if (ref.table.init === 'uninit' && !ref.table.written.has(full.join(','))) {
            throw new RecursionInputError(
              'UNDERSTAND',
              `${label} is read before it was assigned. (In C a local array is not initialised automatically.)`
            )
          }
          this.readLog.push({ label, cell: full, tableId: ref.table.id, value: old })
        }
      }
      const rhs = this.evalExpr(e.e, frame)
      if (rhs === undefined) fail()
      const newVal = e.op === '=' ? rhs : this.applyOp(e.op.slice(0, -1), old, rhs)
      container[last] = newVal
      if (ref && !Array.isArray(newVal)) this.recordWrite(ref.table, full, e, old, newVal, frame)
      return newVal
    } finally {
      this.readLog = prevLog
      this.nodeInfo = prevInfo
    }
  }

  // -------------------------------------------------------------------
  // Provenance of scalar (temporary) variables — DP mode only.
  //
  //   exclude_item = dp[i - 1][w]
  //   include_item = item_value + dp[i - 1][w - item_weight]
  //   dp[i][w] = max(exclude_item, include_item)
  //
  // The last statement reads NO table cell itself; it reads two variables.
  // Without provenance the write looked like a base value (deps = []).
  // Each scalar assignment therefore remembers which table cells / input
  // values its right-hand side read (including what the variables it uses
  // had read), so a later table write can list its REAL dependencies.
  // -------------------------------------------------------------------
  varsIn(node, out = new Set(), depth = 0) {
    if (!node || typeof node !== 'object' || depth > 60) return out
    if (Array.isArray(node)) {
      node.forEach((n) => this.varsIn(n, out, depth + 1))
      return out
    }
    if (node.k === 'var') out.add(node.name)
    for (const key in node) {
      if (key[0] === '_' || key === 'tokens') continue
      const v = node[key]
      if (v && typeof v === 'object') this.varsIn(v, out, depth + 1)
    }
    return out
  }

  readKey(r) {
    return `${r.tableId || ''}|${r.cell ? r.cell.join(',') : ''}|${r.label}`
  }

  setProv(frame, name, prov) {
    if (!frame.prov) frame.prov = new Map()
    if (prov) frame.prov.set(name, prov)
    else frame.prov.delete(name)
  }

  /** Evaluate the value assigned to scalar `name` and remember what it read. */
  evalTracked(name, expr, frame, op) {
    if (this.mode !== 'dp') return this.evalExpr(expr, frame)
    const prevLog = this.readLog
    const prevInfo = this.nodeInfo
    const oldProv = op && op !== '=' && frame.prov ? frame.prov.get(name) : null
    this.readLog = []
    this.nodeInfo = new Map()
    let val
    let reads
    let info
    try {
      val = this.evalExpr(expr, frame)
      reads = this.readLog
      info = this.nodeInfo
    } finally {
      this.readLog = prevLog
      this.nodeInfo = prevInfo
    }
    if (prevLog) reads.forEach((r) => prevLog.push(r)) // nested inside another tracked expression
    if (Array.isArray(val) || val === undefined) {
      this.setProv(frame, name, null)
      return val
    }
    const merged = []
    const seen = new Set()
    const add = (r) => {
      const k = this.readKey(r)
      if (!seen.has(k)) {
        seen.add(k)
        merged.push(r)
      }
    }
    reads.forEach(add)
    const chain = []
    const addChain = (c) => {
      if (!chain.some((x) => x.name === c.name)) chain.push(c)
    }
    this.varsIn(expr).forEach((nm) => {
      const p = frame.prov && frame.prov.get(nm)
      if (p) {
        p.reads.forEach(add)
        p.chain.forEach(addChain)
      }
    })
    if (oldProv) {
      oldProv.reads.forEach(add)
      oldProv.chain.filter((c) => c.name !== name).forEach(addChain)
    }
    if (merged.length === 0) {
      this.setProv(frame, name, null)
      return val
    }
    let formula = ''
    let values = ''
    try {
      formula = renderExpr(expr, 'formula', info, this.py)
      values = renderExpr(expr, 'values', info, this.py)
    } catch (err) {
      formula = ''
      values = ''
    }
    const finalVal = op && op !== '=' ? undefined : val
    // `chain` entries are filled in by the caller once the final value is known
    this.setProv(frame, name, { reads: merged, chain, formula, values, expr })
    return finalVal === undefined ? val : finalVal
  }

  /** After the variable's final value is known, complete its chain entry. */
  finishProv(frame, name, finalValue, op) {
    if (this.mode !== 'dp' || !frame.prov) return
    const p = frame.prov.get(name)
    if (!p) return
    const entryOp = op && op !== '=' ? ` ${op} ` : ' = '
    p.chain = p.chain.filter((c) => c.name !== name)
    p.chain.push({
      name,
      formula: `${name}${entryOp}${p.formula}`,
      values: p.values,
      valueText: tileText(finalValue),
    })
  }

  recordWrite(table, cell, e, old, newVal, frame) {
    if (++this.dpWriteCount > LIMITS.MAX_DP_WRITES) throw new RecursionInputError('TOO_MANY_DP')
    const label = cellLabel(table, cell)
    const deps = []
    const inputs = []
    const seenDeps = new Set()
    const seenInputs = new Set()
    // Reads made earlier by the temporary variables this statement uses
    const usedNames = this.varsIn(e.e)
    const provReads = []
    const chain = []
    if (frame.prov) {
      usedNames.forEach((nm) => {
        const p = frame.prov.get(nm)
        if (!p) return
        p.reads.forEach((r) => provReads.push(r))
        p.chain.forEach((c) => {
          if (!chain.some((x) => x.name === c.name)) chain.push(c)
        })
      })
    }
    this.readLog.concat(provReads).forEach((r) => {
      if (r.tableId === table.id) {
        const key = r.cell.join(',')
        if (!seenDeps.has(key)) {
          seenDeps.add(key)
          deps.push({ label: r.label, cell: r.cell, value: r.value, valueText: tileText(r.value) })
        }
      } else if (!seenInputs.has(r.label)) {
        seenInputs.add(r.label)
        inputs.push({ label: r.label, value: r.value, valueText: tileText(r.value) })
      }
    })
    const rhsFormula = renderExpr(e.e, 'formula', this.nodeInfo, this.py)
    const rhsValues = renderExpr(e.e, 'values', this.nodeInfo, this.py)
    let values = rhsValues
    if (e.op !== '=') {
      const wrap = e.e.k === 'bin' || e.e.k === 'cond' ? `(${rhsValues})` : rhsValues
      values = `${fmtVal(old, this.py)} ${e.op.slice(0, -1)} ${wrap}`
    }
    this.dpEvents.push({
      type: 'write',
      table: table.id,
      cell,
      label,
      op: e.op,
      kind: deps.length ? 'compute' : 'init',
      stmt: this.currentStmtText(),
      formula: `${label} ${e.op} ${rhsFormula}`,
      values,
      value: newVal,
      valueText: tileText(newVal),
      deps,
      inputs,
      chain,
      vars: this.scalarVars(frame, usedNames),
    })
    table.writes++
    table.written.add(cell.join(','))
  }

  textOf(fn, start, end) {
    return joinTokens(fn.tokens.slice(start, end))
  }

  hasTargetCall(fn, start, end) {
    for (let i = start; i < end; i++) {
      if (isIdTok(fn.tokens[i], this.target) && isOpTok(fn.tokens[i + 1], '(')) return true
    }
    return false
  }

  /** Non-parameter variables of a traced frame, as display strings. */
  localsOf(frame) {
    if (!frame || !frame.node) return null
    const names = frame.fn.params.map((p) => p.name)
    let out = null
    frame.vars.forEach((v, k) => {
      if (!names.includes(k)) {
        out = out || {}
        out[k] = formatValue(v)
      }
    })
    return out
  }

  /** Appends one execution event to the trace. Every event names the call
   *  it belongs to and carries that call's local variables at that moment. */
  emit(ev, frame) {
    if (this.events.length >= LIMITS.MAX_EVENTS) throw new RecursionInputError('TOO_MANY')
    const locals = this.localsOf(frame)
    if (locals) ev.locals = locals
    this.events.push(ev)
  }

  callFunction(name, argVals) {
    const fn = this.fnMap.get(name)
    if (!fn) unsupported()
    const params = fn.params
    const vars = new Map()
    params.forEach((p, idx) => {
      if (idx < argVals.length) vars.set(p.name, argVals[idx])
      else if (p.def !== undefined) vars.set(p.name, p.def)
      else fail()
    })
    if (argVals.length > params.length) fail()

    if (++this.callDepth > LIMITS.MAX_DEPTH) throw new RecursionInputError('TOO_DEEP')

    let node = null
    const frame = { vars, node: null, fn }
    if (name === this.target) {
      if (this.calls.length >= LIMITS.MAX_NODES) throw new RecursionInputError('TOO_MANY')
      const parent = this.stack[this.stack.length - 1] || null
      node = {
        id: `c${this.calls.length + 1}`,
        parentId: parent ? parent.id : null,
        depth: this.stack.length + 1,
        args: params.map((p) => ({ name: p.name, value: vars.get(p.name) })),
        childIds: [],
        returnValue: undefined,
        hasValue: false,
        returnText: null,
        returnExpr: null,
        returnStmt: null,
        outputs: [],
        finalLocals: null,
        _stmt: '',
        _frame: frame,
      }
      frame.node = node
      if (parent) {
        parent.childIds.push(node.id)
        // The parent is about to make a recursive call: record that moment.
        this.emit({ type: 'recurse', id: parent.id, childId: node.id, text: parent._stmt }, parent._frame)
      }
      this.calls.push(node)
      this.stack.push(node)
      this.emit({ type: 'call', id: node.id }, null)
    }

    let result
    try {
      const sig = this.execBlock(this.getAst(fn), frame)
      result = sig && sig.sig === 'return' ? sig.value : undefined
    } finally {
      this.callDepth--
      if (node) this.stack.pop()
    }

    if (node) {
      node.returnValue = result
      node.hasValue = result !== undefined
      node.finalLocals = this.localsOf(frame)
      // A call that made no further recursive call is a base case.
      if (node.childIds.length === 0) this.emit({ type: 'base-case', id: node.id }, frame)
      this.emit(
        {
          type: 'return',
          id: node.id,
          hasValue: node.hasValue,
          value: node.hasValue ? formatValue(result) : '',
          stmt: node.returnStmt,
          calc: node.returnText,
        },
        frame
      )
    }
    return result
  }

  execBlock(stmts, frame) {
    for (const s of stmts) {
      const r = this.execStmt(s, frame)
      if (r) return r
    }
    return null
  }

  execStmt(s, frame) {
    this.tick()
    switch (s.k) {
      case 'empty':
        return null
      case 'block':
        return this.execBlock(s.body, frame)
      case 'expr': {
        const node = frame.node
        if (this.mode === 'dp') this.curStmtRef = { fn: frame.fn, start: s.tokStart, end: s.tokEnd }
        if (node) {
          const text = this.textOf(frame.fn, s.tokStart, s.tokEnd)
          node._stmt = text
          const isOutput = s.e.k === 'call' && s.e.name.startsWith('__')
          if (!isOutput && !this.hasTargetCall(frame.fn, s.tokStart, s.tokEnd)) {
            this.emit({ type: 'stmt', id: node.id, text }, frame)
          }
        }
        this.evalExpr(s.e, frame)
        return null
      }
      case 'decl': {
        const node = frame.node
        let announce = false
        if (node) {
          const text = this.textOf(frame.fn, s.tokStart, s.tokEnd)
          node._stmt = text
          announce = !this.hasTargetCall(frame.fn, s.tokStart, s.tokEnd)
        }
        if (this.mode === 'dp') this.curStmtRef = { fn: frame.fn, start: s.tokStart, end: s.tokEnd }
        s.items.forEach((it) => {
          const val = it.dims ? this.declArray(it, frame) : it.e ? this.evalTracked(it.name, it.e, frame) : 0
          frame.vars.set(it.name, val)
          if (this.mode === 'dp') {
            if (it.e && !it.dims) this.finishProv(frame, it.name, val)
            else this.setProv(frame, it.name, null)
          }
          if (this.mode === 'dp') this.bindTable(it.name, val)
        })
        if (announce) this.emit({ type: 'stmt', id: node.id, text: node._stmt }, frame)
        return null
      }
      case 'if': {
        const node = frame.node
        const text = this.textOf(frame.fn, s.condStart, s.condEnd)
        if (node) node._stmt = text
        const c = this.truthy(this.evalExpr(s.cond, frame))
        if (node) this.emit({ type: 'condition', id: node.id, text, result: c }, frame)
        return this.execBlock(c ? s.then : s.els, frame)
      }
      case 'while':
        while (this.truthy(this.evalExpr(s.cond, frame))) {
          const r = this.execBlock(s.body, frame)
          if (r && r.sig === 'return') return r
          if (r && r.sig === 'break') break
          this.tick()
        }
        return null
      case 'for': {
        this.execStmt(s.init, frame)
        while (s.cond === null || this.truthy(this.evalExpr(s.cond, frame))) {
          const r = this.execBlock(s.body, frame)
          if (r && r.sig === 'return') return r
          if (r && r.sig === 'break') break
          if (s.step) this.evalExpr(s.step, frame)
          this.tick()
        }
        return null
      }
      case 'forrange': {
        const a = s.args.map((x) => this.evalExpr(x, frame))
        const start = a.length > 1 ? a[0] : 0
        const stop = a.length > 1 ? a[1] : a[0]
        const step = a.length > 2 ? a[2] : 1
        if (!step) fail()
        for (let v = start; step > 0 ? v < stop : v > stop; v += step) {
          frame.vars.set(s.name, v)
          if (this.mode === 'dp' && frame.prov) frame.prov.delete(s.name)
          const r = this.execBlock(s.body, frame)
          if (r && r.sig === 'return') return r
          if (r && r.sig === 'break') break
          this.tick()
        }
        return null
      }
      case 'foreach': {
        const list = this.evalExpr(s.e, frame)
        if (!Array.isArray(list)) fail()
        for (const v of list.slice()) {
          frame.vars.set(s.name, v)
          if (this.mode === 'dp' && frame.prov) frame.prov.delete(s.name)
          const r = this.execBlock(s.body, frame)
          if (r && r.sig === 'return') return r
          if (r && r.sig === 'break') break
          this.tick()
        }
        return null
      }
      case 'break':
        return { sig: 'break' }
      case 'continue':
        return { sig: 'continue' }
      case 'return': {
        if (this.mode === 'dp') {
          if (!s.e) return { sig: 'return', value: undefined }
          const isEntry = frame.fn === this.entryFn
          const prevLog = this.readLog
          const prevInfo = this.nodeInfo
          if (isEntry) {
            this.readLog = []
            this.nodeInfo = new Map()
          }
          let value
          try {
            value = this.evalExpr(s.e, frame)
            if (isEntry) {
              this.finalInfo = {
                formula: `return ${renderExpr(s.e, 'formula', this.nodeInfo, this.py)}`,
                reads: this.readLog.filter((r) => r.tableId).map((r) => ({ tableId: r.tableId, label: r.label, cell: r.cell, value: r.value })),
              }
            }
          } finally {
            if (isEntry) {
              this.readLog = prevLog
              this.nodeInfo = prevInfo
            }
          }
          return { sig: 'return', value }
        }
        const node = frame.node
        if (!s.e) {
          if (node) node.returnStmt = 'return'
          return { sig: 'return', value: undefined }
        }
        const before = node ? node.childIds.length : 0
        if (node) node._stmt = `return ${this.textOf(frame.fn, s.tokStart, s.tokEnd)}`
        const value = this.evalExpr(s.e, frame)
        if (node) {
          this.recordReturnText(node, frame, s, before)
          node.returnStmt = `return ${node.returnExpr}`
        }
        return { sig: 'return', value }
      }
      default:
        return fail()
    }
  }

  /** Captures the return statement as readable text, with this call's
   *  values and its children's returned values substituted in, e.g.
   *  `n * factorial(n - 1)`  ->  `4 * 6`. Null when it can't be done
   *  reliably (the explanation then simply omits the arithmetic). */
  recordReturnText(node, frame, stmt, childrenBefore) {
    const toks = frame.fn.tokens.slice(stmt.tokStart, stmt.tokEnd)
    node.returnExpr = joinTokens(toks)
    const kids = node.childIds.slice(childrenBefore).map((id) => this.calls.find((c) => c.id === id))
    const out = []
    let kidIdx = 0
    let ok = true
    for (let i = 0; i < toks.length; i++) {
      const tk = toks[i]
      if (tk.t === 'id' && tk.v === this.target && isOpTok(toks[i + 1], '(')) {
        const close = matchClose(toks, i + 1, '(', ')')
        const kid = kids[kidIdx++]
        if (close < 0 || !kid || !kid.hasValue) {
          ok = false
          break
        }
        out.push({ t: 'num', v: formatValue(kid.returnValue) })
        i = close
      } else if (tk.t === 'id' && frame.vars.has(tk.v) && !isOpTok(toks[i + 1], '(')) {
        out.push({ t: 'num', v: formatValue(frame.vars.get(tk.v)) })
      } else {
        out.push(tk)
      }
    }
    if (!ok || kidIdx !== kids.length) {
      node.returnText = null
      return
    }
    node.returnText = joinTokens(out)
  }

  truthy(v) {
    return Array.isArray(v) ? v.length > 0 : Boolean(v)
  }

  // ----- printed output ------------------------------------------------
  fmtOut(v) {
    if (typeof v === 'string') return v
    if (typeof v === 'boolean') return this.py ? (v ? 'True' : 'False') : v ? 'true' : 'false'
    if (Array.isArray(v)) return `[${v.map((x) => this.fmtOut(x)).join(', ')}]`
    return formatValue(v)
  }

  formatPrintf(fmt, args) {
    if (typeof fmt !== 'string') fail()
    let ai = 0
    return fmt.replace(/%(-?\d*)(?:\.(\d+))?(?:ll|l|h|z)?([diufsxXcgen%])/g, (m, width, prec, conv) => {
      if (conv === '%') return '%'
      if (conv === 'n') return '\n'
      const a = args[ai++]
      let out
      switch (conv) {
        case 'd':
        case 'i':
        case 'u':
          out = String(Math.trunc(Number(a)))
          break
        case 'f':
        case 'e':
        case 'g':
          out = Number(a).toFixed(prec === undefined ? 6 : Number(prec))
          break
        case 's':
          out = this.fmtOut(a)
          break
        case 'c':
          out = typeof a === 'number' ? String.fromCharCode(a) : String(a)
          break
        case 'x':
          out = Math.trunc(Number(a)).toString(16)
          break
        default:
          out = Math.trunc(Number(a)).toString(16).toUpperCase()
      }
      const w = width ? Math.abs(Number(width)) : 0
      return width && width.startsWith('-') ? out.padEnd(w) : out.padStart(w)
    })
  }

  evalOutputCall(e, frame) {
    const kw = {}
    let argNodes = e.args
    if (e.name === '__pyprint') {
      argNodes = []
      e.args.forEach((a) => {
        if (a.k === 'assign' && a.op === '=' && (a.name === 'sep' || a.name === 'end')) {
          kw[a.name] = String(this.evalExpr(a.e, frame))
        } else if (a.k === 'assign' && a.op === '=' && (a.name === 'flush' || a.name === 'file')) {
          // ignored
        } else argNodes.push(a)
      })
    }
    const vals = argNodes.map((a) => this.evalExpr(a, frame))
    if (vals.some((v) => v === undefined)) fail()

    let text
    switch (e.name) {
      case '__println':
        text = `${vals.length ? this.fmtOut(vals[0]) : ''}\n`
        break
      case '__print':
        if (!vals.length) fail()
        text = this.fmtOut(vals[0])
        break
      case '__printf':
        text = this.formatPrintf(vals[0], vals.slice(1))
        break
      case '__putchar':
        text = String.fromCharCode(vals[0])
        break
      case '__cout':
        text = vals.map((v) => this.fmtOut(v)).join('')
        break
      default:
        text = `${vals.map((v) => this.fmtOut(v)).join(kw.sep !== undefined ? kw.sep : ' ')}${kw.end !== undefined ? kw.end : '\n'}`
    }

    const holder = frame.node || this.stack[this.stack.length - 1]
    if (!holder) {
      if (this.mode === 'dp') this.outputChunks.push(text)
      return undefined
    }
    this.outputLength += text.length
    if (this.outputLength > LIMITS.MAX_OUTPUT_CHARS) throw new RecursionInputError('TOO_MANY')
    this.outputChunks.push(text)
    let shown = text.replace(/\n$/, '')
    if (shown === '') shown = '↵'
    holder.outputs.push(shown)
    this.emit({ type: 'output', id: holder.id, text: shown, raw: text, stmt: holder._stmt }, holder._frame)
    return undefined
  }

  evalExpr(e, frame) {
    const r = this.evalInner(e, frame)
    if (this.nodeInfo && e.k !== 'index') this.nodeInfo.set(e, { value: r })
    return r
  }

  evalInner(e, frame) {
    this.tick()
    switch (e.k) {
      case 'num':
        return e.v
      case 'str':
        return e.v
      case 'var':
        if (!frame.vars.has(e.name)) {
          if (Object.prototype.hasOwnProperty.call(this.consts, e.name)) return this.consts[e.name]
          if (Object.prototype.hasOwnProperty.call(GLOBAL_CONSTANTS, e.name)) return GLOBAL_CONSTANTS[e.name]
          unsupported()
        }
        return frame.vars.get(e.name)
      case 'list': {
        const arr = e.items.map((x) => this.evalExpr(x, frame))
        this.markCreated(arr, 'filled')
        return arr
      }
      case 'listcomp': {
        const a = e.args.map((x) => this.evalExpr(x, frame))
        const start = a.length > 1 ? a[0] : 0
        const stop = a.length > 1 ? a[1] : a[0]
        const step = a.length > 2 ? a[2] : 1
        if (!step) fail()
        const had = frame.vars.has(e.name)
        const prev = frame.vars.get(e.name)
        const out = []
        for (let v = start; step > 0 ? v < stop : v > stop; v += step) {
          frame.vars.set(e.name, v)
          out.push(this.evalExpr(e.e, frame))
          if (out.length > LIMITS.MAX_ALLOC) throw new RecursionInputError('TOO_BIG')
          this.tick()
        }
        if (had) frame.vars.set(e.name, prev)
        else frame.vars.delete(e.name)
        this.markCreated(out, 'filled')
        return out
      }
      case 'newarr': {
        const arr = this.makeNested(e.dims.map((d) => this.evalExpr(d, frame)), e.fill)
        this.markCreated(arr, 'filled')
        return arr
      }
      case 'newvec': {
        const args = e.args.map((x) => this.evalExpr(x, frame))
        const size = args[0]
        if (typeof size !== 'number' || !Number.isInteger(size) || size < 0) fail()
        if (size > LIMITS.MAX_ALLOC) throw new RecursionInputError('TOO_BIG')
        const fill = args.length > 1 ? args[1] : 0
        const arr = Array.from({ length: size }, () => (Array.isArray(fill) ? deepCopy(fill) : fill))
        if (Array.isArray(fill) && size * fill.length > LIMITS.MAX_ALLOC) throw new RecursionInputError('TOO_BIG')
        this.markCreated(arr, 'filled')
        return arr
      }
      case 'iassign':
        return this.evalIAssign(e, frame)
      case 'len': {
        const a = this.evalExpr(e.e, frame)
        if (!Array.isArray(a)) fail()
        return a.length
      }
      case 'index':
        return this.evalIndex(e, frame)
      case 'slice': {
        const a = this.evalExpr(e.e, frame)
        if (!Array.isArray(a)) fail()
        const lo = e.lo ? this.evalExpr(e.lo, frame) : 0
        const hi = e.hi ? this.evalExpr(e.hi, frame) : a.length
        return a.slice(lo, hi)
      }
      case 'cond':
        return this.truthy(this.evalExpr(e.c, frame)) ? this.evalExpr(e.a, frame) : this.evalExpr(e.b, frame)
      case 'un': {
        const v = this.evalExpr(e.e, frame)
        if (v === undefined) fail()
        if (e.op === '-') return -v
        if (e.op === '+') return +v
        if (e.op === '!') return !this.truthy(v)
        if (e.op === '~') return ~v
        return Math.trunc(v)
      }
      case 'bin':
        return this.evalBinary(e, frame)
      case 'assign': {
        const rhs = this.evalTracked(e.name, e.e, frame, e.op)
        if (rhs === undefined) fail()
        let val = rhs
        if (e.op !== '=') {
          if (!frame.vars.has(e.name)) fail()
          val = this.applyOp(e.op.slice(0, -1), frame.vars.get(e.name), rhs)
        }
        frame.vars.set(e.name, val)
        if (this.mode === 'dp') this.finishProv(frame, e.name, val, e.op)
        if (this.mode === 'dp') this.bindTable(e.name, val)
        return val
      }
      case 'incdec': {
        if (!frame.vars.has(e.name)) fail()
        const old = frame.vars.get(e.name)
        frame.vars.set(e.name, old + e.delta)
        return e.prefix ? old + e.delta : old
      }
      case 'call': {
        if (e.name.startsWith('__')) return this.evalOutputCall(e, frame)
        const args = e.args.map((a) => this.evalExpr(a, frame))
        if (args.some((a) => a === undefined)) fail()
        if (this.fnMap.has(e.name)) return this.callFunction(e.name, args)
        if (e.name === 'len' && Array.isArray(args[0])) return args[0].length
        if (BUILTINS[e.name]) return BUILTINS[e.name](...args)
        return unsupported()
      }
      default:
        return fail()
    }
  }

  evalBinary(e, frame) {
    if (e.op === '&&') {
      return this.truthy(this.evalExpr(e.l, frame)) ? this.truthy(this.evalExpr(e.r, frame)) : false
    }
    if (e.op === '||') {
      return this.truthy(this.evalExpr(e.l, frame)) ? true : this.truthy(this.evalExpr(e.r, frame))
    }
    const l = this.evalExpr(e.l, frame)
    const r = this.evalExpr(e.r, frame)
    if (l === undefined || r === undefined) fail()
    return this.applyOp(e.op, l, r)
  }

  applyOp(op, l, r) {
    switch (op) {
      case '+':
        if (Array.isArray(l) && Array.isArray(r)) {
          const joined = l.concat(r)
          this.markCreated(joined, 'filled')
          return joined
        }
        return l + r
      case '-': return l - r
      case '*':
        if (Array.isArray(l) && typeof r === 'number') return this.repeatList(l, r)
        if (Array.isArray(r) && typeof l === 'number') return this.repeatList(r, l)
        return l * r
      case '/':
        if (r === 0) throw new RecursionInputError('UNDERSTAND', 'The code divides by zero for this test case.')
        if (!this.py && Number.isInteger(l) && Number.isInteger(r)) return Math.trunc(l / r)
        return l / r
      case '//':
        if (r === 0) throw new RecursionInputError('UNDERSTAND', 'The code divides by zero for this test case.')
        return Math.floor(l / r)
      case '%':
        if (r === 0) throw new RecursionInputError('UNDERSTAND', 'The code takes a remainder by zero for this test case.')
        return this.py ? ((l % r) + r) % r : l % r
      case '**': return Math.pow(l, r)
      case '==': return l === r || (typeof l !== 'string' && typeof r !== 'string' && Number(l) === Number(r))
      case '!=': return !(l === r || (typeof l !== 'string' && typeof r !== 'string' && Number(l) === Number(r)))
      case '<': return l < r
      case '<=': return l <= r
      case '>': return l > r
      case '>=': return l >= r
      case '&': return l & r
      case '|': return l | r
      case '^': return l ^ r
      case '<<': return l << r
      case '>>': return l >> r
      default: return fail()
    }
  }
}

// ---------------------------------------------------------------------
// 5. Test case parsing + public entry point
// ---------------------------------------------------------------------
function parseTestCase(text, recursiveNames) {
  let body = text.trim().replace(/;$/, '')
  let requestedName = null
  const call = /^([A-Za-z_]\w*)\s*\(([\s\S]*)\)$/.exec(body)
  if (call && recursiveNames.includes(call[1])) {
    requestedName = call[1]
    body = call[2]
  }
  // Remember `name = value` labels (top-level only) so a labelled test case
  // can be bound to the function's parameters BY NAME, not just by position.
  let labels = null
  {
    const segs = []
    let depth = 0
    let cur = ''
    for (const ch of body) {
      if (ch === '[' || ch === '{' || ch === '(') depth++
      else if (ch === ']' || ch === '}' || ch === ')') depth--
      if (ch === ',' && depth === 0) {
        segs.push(cur)
        cur = ''
      } else cur += ch
    }
    segs.push(cur)
    const found = segs.map((sg) => /^\s*([A-Za-z_]\w*)\s*=(?!=)/.exec(sg))
    if (found.length > 0 && found.every(Boolean)) labels = found.map((m) => m[1])
  }
  body = body.replace(/[A-Za-z_]\w*\s*=\s*/g, '').trim()

  const bad = () =>
    new RecursionInputError(
      'UNDERSTAND',
      'The test case must be numbers or lists of numbers, like 5, 10, 3, or [2, 7, 1] (or a call such as fib(6)).'
    )
  const re = /\s*(\[|\]|\{|\}|,|[+-]?(?:\d+(?:\.\d*)?|\.\d+)|true|True|false|False)/y
  const tokens = []
  let pos = 0
  while (pos < body.length) {
    re.lastIndex = pos
    const m = re.exec(body)
    if (!m) throw bad()
    tokens.push(m[1])
    pos = re.lastIndex
  }
  let ti = 0
  const parseVal = () => {
    const tk = tokens[ti++]
    if (tk === '[' || tk === '{') {
      const close = tk === '[' ? ']' : '}'
      const arr = []
      while (tokens[ti] !== close) {
        if (ti >= tokens.length) throw bad()
        if (tokens[ti] === ',') {
          ti++
          continue
        }
        arr.push(parseVal())
      }
      ti++
      return arr
    }
    if (tk === undefined || tk === ']' || tk === '}' || tk === ',') throw bad()
    if (/^(true|True)$/.test(tk)) return true
    if (/^(false|False)$/.test(tk)) return false
    return Number(tk)
  }
  const values = []
  while (ti < tokens.length) {
    if (tokens[ti] === ',') {
      ti++
      continue
    }
    values.push(parseVal())
  }
  return { requestedName, values, labels }
}

/**
 * runRecursiveProgram({ code, languageKey, testCase })
 * ------------------------------------------------------
 * Returns { ok: true, trace } or { ok: false, error, code }. Never
 * throws — every failure becomes one of the friendly ERROR_MESSAGES.
 */
export function runRecursiveProgram({ code, languageKey, testCase, languageFamily }) {
  try {
    if (!code || !code.trim()) throw new RecursionInputError('EMPTY_CODE')
    if (!testCase || !testCase.trim()) throw new RecursionInputError('EMPTY_TEST')

    const family = languageFamily || (languageKey === 'python' ? 'python' : 'clike')
    const toks = tokenize(code, family)
    const fns = findFunctions(toks, family)
    if (fns.length === 0) throw new RecursionInputError('UNDERSTAND')

    const recursive = fns.filter(isRecursive)
    if (recursive.length === 0) throw new RecursionInputError('NO_RECURSION')

    const { requestedName, values } = parseTestCase(testCase, recursive.map((f) => f.name))

    fns.forEach((f) => {
      f.params = family === 'python' ? parsePyParams(f.paramToks) : parseCParams(f.paramToks)
    })

    const target =
      (requestedName && recursive.find((f) => f.name === requestedName)) ||
      recursive.find((f) => f.params.length === values.length) ||
      recursive[0]

    const minArgs = target.params.filter((p) => p.def === undefined).length
    if (values.length < minArgs || values.length > target.params.length) {
      const names = target.params.map((p) => p.name).join(', ')
      throw new RecursionInputError(
        'UNDERSTAND',
        `${target.name}() takes ${target.params.length} input${target.params.length === 1 ? '' : 's'} (${names}), but the test case has ${values.length}.`
      )
    }

    const fnMap = new Map(fns.map((f) => [f.name, f]))
    const interp = new Interpreter(fnMap, target.name, family)
    interp.callFunction(target.name, values)

    const calls = interp.calls.map((c) => ({
      id: c.id,
      parentId: c.parentId,
      depth: c.depth,
      args: c.args,
      returnValue: c.returnValue,
      hasValue: c.hasValue,
      returnText: c.returnText,
      returnExpr: c.returnExpr,
      returnStmt: c.returnStmt,
      outputs: c.outputs,
      locals: c.finalLocals,
    }))

    return {
      ok: true,
      trace: {
        functionName: target.name,
        input: values.map(formatValue).join(', '),
        inputValues: values,
        calls,
        events: interp.events,
        output: { chunks: interp.outputChunks },
      },
    }
  } catch (err) {
    if (err instanceof RecursionInputError) return { ok: false, error: err.message, code: err.code }
    return { ok: false, error: ERROR_MESSAGES.UNDERSTAND, code: 'UNDERSTAND' }
  }
}


// ---------------------------------------------------------------------
// Test-case label -> parameter binding (DP).
// ---------------------------------------------------------------------
const LABEL_CLASSES = [
  ['capacity', ['capacity', 'cap', 'maxweight', 'maxcapacity', 'knapsackcapacity', 'bagcapacity', 'limit']],
  ['weights', ['weight', 'weights', 'wt', 'wts', 'wgt', 'wgts']],
  ['values', ['value', 'values', 'val', 'vals', 'profit', 'profits', 'price', 'prices']],
]
function labelClass(name) {
  if (name === 'W') return 'capacity' // classic knapsack: W = capacity
  if (name === 'w') return 'weights'
  const t = name.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^items?/, '')
  for (const [cls, words] of LABEL_CLASSES) if (words.includes(t)) return cls
  return null
}
/** Map<paramName, valueIndex> when EVERY label can be matched to its own parameter, else null. */
function bindLabelsToParams(labels, pnames) {
  const out = new Map()
  const usedParam = new Set()
  const pending = []
  labels.forEach((l, i) => {
    if (pnames.includes(l) && !usedParam.has(l)) {
      out.set(l, i)
      usedParam.add(l)
    } else pending.push(i)
  })
  for (const i of pending) {
    const cls = labelClass(labels[i])
    const hit = cls && pnames.find((n) => !usedParam.has(n) && labelClass(n) === cls)
    if (!hit) return null
    out.set(hit, i)
    usedParam.add(hit)
  }
  return out
}

/** Honest hints for a result that is probably not what the student meant. */
function dpWarnings(warnings, events, result) {
  const out = warnings.slice()
  const writes = events.filter((e) => e.type === 'write')
  if (writes.length > 0 && writes.every((w) => w.value === 0) && (result === 0 || result === undefined) && out.length === 0) {
    out.push(
      'Every value the code stored is 0. That is a correct result only if no item/choice can contribute — check that each test-case value is bound to the parameter you expect.'
    )
  }
  return out
}

// ---------------------------------------------------------------------
// 6. Dynamic Programming (tabulation) entry point
// ---------------------------------------------------------------------
/**
 * runDpProgram({ code, languageKey, testCase })
 * ------------------------------------------------
 * Runs the student's tabulation code with the SAME safe interpreter and
 * records how the DP table is created and filled:
 *
 *   trace = {
 *     kind: 'dp', functionName, input, inputValues,
 *     table:  { id, name, dims:[rows] | [rows, cols], initial, init },
 *     events: [
 *       { type:'table-created', ... },                 table made
 *       { type:'write', cell:[i] | [i,j], label,       one table update:
 *         kind:'init' | 'compute', op, stmt,
 *         formula  ('dp[3] = dp[2] + dp[1]'),
 *         values   ('1 + 1'), value, valueText,
 *         deps:[{label, cell, value}],                 cells it READ
 *         inputs:[{label, value}], vars:{i:'3'} },     other arrays / loop vars
 *     ],
 *     final: { hasValue, valueText, formula, reads },
 *     output: { chunks }, otherTables: [names]
 *   }
 *
 * Everything in it comes from really executing the code; nothing is
 * inferred from the function name. Never throws — returns
 * { ok:false, error } for anything it cannot do safely.
 */
export function runDpProgram({ code, languageKey, testCase, languageFamily }) {
  try {
    if (!code || !code.trim()) throw new RecursionInputError('EMPTY_CODE', ERROR_MESSAGES.EMPTY_CODE_DP)
    if (!testCase || !testCase.trim()) throw new RecursionInputError('EMPTY_TEST')

    const family = languageFamily || (languageKey === 'python' ? 'python' : 'clike')
    const toks = tokenize(code, family)
    const fns = findFunctions(toks, family)
    if (fns.length === 0) throw new RecursionInputError('NO_FUNCTION')

    const parsed = parseTestCase(testCase, fns.map((f) => f.name))
    const { requestedName, labels } = parsed
    let values = parsed.values
    fns.forEach((f) => {
      f.params = family === 'python' ? parsePyParams(f.paramToks) : parseCParams(f.paramToks)
    })

    const hasLoop = (f) => {
      for (let i = f.bodyPos; i < f.bodyEnd; i++) {
        if (isIdTok(f.tokens[i], 'for') || isIdTok(f.tokens[i], 'while')) return true
      }
      return false
    }
    const fits = (f) => {
      const minArgs = f.params.filter((p) => p.def === undefined).length
      return values.length >= minArgs && values.length <= f.params.length
    }
    const entry =
      (requestedName && fns.find((f) => f.name === requestedName)) ||
      fns.find((f) => hasLoop(f) && fits(f)) ||
      fns.find(fits) ||
      fns[0]

    if (!fits(entry)) {
      const names = entry.params.map((p) => p.name).join(', ')
      throw new RecursionInputError(
        'UNDERSTAND',
        `${entry.name}() takes ${entry.params.length} input${entry.params.length === 1 ? '' : 's'} (${names}), but the test case has ${values.length}.`
      )
    }

    // Labelled test case (`val = [...], wt = [...], W = 15`): bind each value to
    // the parameter of the same name, whatever order the student typed them in.
    // When the names differ from the parameter names (item_weights vs wt) the
    // names are matched by meaning (weight/wt, value/val, capacity/W ...).
    // If they still cannot be matched the values are bound BY POSITION — and
    // the student is told, because a swapped binding (the weights list landing
    // in `values`) silently makes every cell 0.
    const warnings = []
    if (labels && labels.length === values.length) {
      const pnames = entry.params.map((p) => p.name)
      const unique = new Set(labels).size === labels.length
      const order = unique ? bindLabelsToParams(labels, pnames) : null
      if (order) {
        const ordered = []
        for (let k = 0; k < entry.params.length; k++) {
          const p = entry.params[k]
          if (order.has(p.name)) ordered.push(values[order.get(p.name)])
          else if (p.def !== undefined) ordered.push(p.def)
          else throw new RecursionInputError('UNDERSTAND', `The test case does not give a value for ${p.name}.`)
        }
        values = ordered
      } else if (labels.some((l, k) => l !== pnames[k])) {
        warnings.push(
          `The test case names (${labels.join(', ')}) do not match the function inputs (${pnames.join(', ')}), ` +
            `so the values were bound by position: ${pnames.map((n, k) => `${n} = ${formatValue(values[k])}`).join(', ')}. ` +
            `If that is not what you meant, rename the test case values to match the function's parameter names.`
        )
      }
    }

    const fnMap = new Map(fns.map((f) => [f.name, f]))
    const interp = new Interpreter(fnMap, null, family, { mode: 'dp', consts: toks.defines })
    interp.entryFn = entry
    const result = interp.callFunction(entry.name, values)

    const tables = interp.tableList.filter((t) => t.writes > 0)
    if (tables.length === 0) throw new RecursionInputError('NO_DP')
    const primary = tables.reduce((a, b) => (b.writes > a.writes ? b : a))
    const cells = primary.dims.reduce((a, b) => a * b, 1)
    if (cells > LIMITS.MAX_CELLS) throw new RecursionInputError('TOO_BIG')

    const events = interp.dpEvents.filter((ev) => ev.table === primary.id)
    const fi = interp.finalInfo
    return {
      ok: true,
      trace: {
        kind: 'dp',
        functionName: entry.name,
        input: values.map(formatValue).join(', '),
        inputValues: values,
        table: { id: primary.id, name: primary.name, dims: primary.dims, initial: primary.initial, init: primary.init },
        events,
        final: {
          hasValue: result !== undefined,
          valueText: result !== undefined ? formatValue(result) : '',
          formula: fi ? fi.formula : null,
          reads: fi ? fi.reads.filter((r) => r.tableId === primary.id) : [],
        },
        output: { chunks: interp.outputChunks },
        otherTables: tables.filter((t) => t !== primary).map((t) => t.name),
        bindings: entry.params.map((p, k) => ({ name: p.name, valueText: k < values.length ? formatValue(values[k]) : formatValue(p.def) })),
        warnings: dpWarnings(warnings, events, result),
      },
    }
  } catch (err) {
    if (err instanceof RecursionInputError) {
      if (err.code === 'TOO_MANY') return { ok: false, error: ERROR_MESSAGES.TOO_MANY_DP, code: 'TOO_MANY_DP' }
      if (err.code === 'UNSUPPORTED') return { ok: false, error: ERROR_MESSAGES.UNSUPPORTED_DP, code: 'UNSUPPORTED_DP' }
      return { ok: false, error: err.message, code: err.code }
    }
    return { ok: false, error: ERROR_MESSAGES.UNDERSTAND, code: 'UNDERSTAND' }
  }
}

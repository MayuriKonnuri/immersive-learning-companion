// Pure-logic tests for the AI Tutor backend (Phase 1). Run: npm test  (Node 18+).
// They need NO MongoDB, NO Gemini key and NO network: Gemini is replaced by test/fakeGemini.js.
// What they do NOT cover (needs a real database/Gemini): chatService, rag.processMaterial/retrieve,
// the Express routes, SSE over HTTP, GridFS. See the Phase 1 report for the local checks.
const test = require('node:test')
const assert = require('node:assert/strict')
const zlib = require('zlib')
const { start } = require('./fakeGemini')

const PORT = 4791
process.env.GEMINI_API_KEY = 'test-key'
process.env.GEMINI_BASE_URL = `http://localhost:${PORT}/`
process.env.GEMINI_CHAT_MODEL = 'chat-model'

const { GeminiService, parseJSON, MSG } = require('../services/tutor/aiService')
const { clean, chunkPages, rankChunks, ctxText, sourcesOf, cosine } = require('../services/tutor/ragCore')
const { SYSTEM, trimHist, groundedSystem, toGeminiHistory } = require('../services/tutor/chatCore')
const { extractPages } = require('../services/tutor/extract')
const { validateUpload } = require('../utils/fileTypes')

// minimal zip builder (for .docx / .pptx)
const zip = (files) => {
  const parts = []
  const cd = []
  let off = 0
  for (const [n, c] of Object.entries(files)) {
    const d = zlib.deflateRawSync(Buffer.from(c))
    const nb = Buffer.from(n)
    const h = Buffer.alloc(30)
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8)
    h.writeUInt32LE(d.length, 18); h.writeUInt32LE(c.length, 22); h.writeUInt16LE(nb.length, 26)
    parts.push(h, nb, d)
    const e = Buffer.alloc(46)
    e.writeUInt32LE(0x02014b50, 0); e.writeUInt16LE(20, 4); e.writeUInt16LE(20, 6); e.writeUInt16LE(8, 10)
    e.writeUInt32LE(d.length, 20); e.writeUInt32LE(c.length, 24); e.writeUInt16LE(nb.length, 28); e.writeUInt32LE(off, 42)
    cd.push(e, nb)
    off += 30 + nb.length + d.length
  }
  const cdb = Buffer.concat(cd)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(cd.length / 2, 10); end.writeUInt32LE(cdb.length, 12); end.writeUInt32LE(off, 16)
  return Buffer.concat([...parts, cdb, end])
}

let fake
test.before(async () => { fake = await start(PORT) })
test.after(() => fake.server.close())

test('parseJSON: plain, fenced, embedded, and invalid', () => {
  assert.deepEqual(parseJSON('["a","b"]'), ['a', 'b'])
  assert.deepEqual(parseJSON('```json\n{"x":1}\n```'), { x: 1 })
  assert.deepEqual(parseJSON('Sure! Here: [1,2,3] done'), [1, 2, 3])
  assert.throws(() => parseJSON('not json at all'), { message: 'bad' })
})

test('clean + chunkPages: sizes, overlap, tiny chunks dropped, page numbers kept', () => {
  assert.equal(clean('a\u0000b  \t c\n\n\n\nd'), 'ab c\n\nd')
  assert.equal(clean('conti-\nnue'), 'continue')
  const long = 'Recursion needs a base case. '.repeat(100) // ~2900 chars
  const chunks = chunkPages([{ page: 3, text: long }, { page: 4, text: 'short but long enough text here' }, { page: 5, text: 'tiny' }])
  assert.ok(chunks.filter((c) => c.page === 3).length >= 3)
  assert.ok(chunks.every((c) => c.text.length > 20))
  assert.ok(chunks.filter((c) => c.page === 3).every((c) => c.text.length <= 1000))
  assert.equal(chunks.filter((c) => c.page === 4).length, 1)
  assert.equal(chunks.filter((c) => c.page === 5).length, 0)
  const [a, b] = chunks
  assert.ok(a.text.slice(-50) && b.text.length > 0)
})

test('rankChunks: keyword fallback, vector ranking, relevance floor, k limit', () => {
  const pool = [
    { text: 'Deadlock happens when processes wait forever for each other', page: 1 },
    { text: 'Normalization removes redundancy in relational tables', page: 2 },
    { text: 'Unrelated cooking recipe with tomatoes', page: 3 },
  ]
  const kw = rankChunks(pool, 'what is deadlock in processes', null, 5)
  assert.equal(kw[0].page, 1)
  assert.ok(!kw.some((c) => c.page === 3)) // below the floor
  assert.deepEqual(rankChunks(pool, 'zzzz qqqq', null, 5), [])
  const withVec = [
    { text: 'alpha', page: 1, v: [1, 0] },
    { text: 'beta', page: 2, v: [0, 1] },
  ]
  assert.equal(rankChunks(withVec, 'alpha', [1, 0], 1)[0].page, 1)
  assert.equal(rankChunks(withVec, 'alpha', [1, 0], 5).length, 1) // beta cosine 0 -> filtered
  assert.equal(cosine([1, 0], [1, 0]), 1)
})

test('ctxText / sourcesOf: Page vs Slide units, grouped and sorted pages', () => {
  const cs = [
    { name: 'a.pdf', page: 3, text: 'x' },
    { name: 'a.pdf', page: 1, text: 'y' },
    { name: 'deck.pptx', page: 2, text: 'z' },
  ]
  assert.match(ctxText(cs), /\[a\.pdf — Page 3\]/)
  assert.match(ctxText(cs), /\[deck\.pptx — Slide 2\]/)
  assert.deepEqual(sourcesOf(cs), [
    { name: 'a.pdf', pages: [1, 3], unit: 'Page' },
    { name: 'deck.pptx', pages: [2], unit: 'Slide' },
  ])
})

test('chat prompts: history trimming and grounding', () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: 'm' + i }))
  const t = trimHist(many)
  assert.equal(t.length, 16)
  assert.equal(t.at(-1).text, 'm29')
  const big = [{ role: 'user', text: 'x'.repeat(10000) }, { role: 'assistant', text: 'y'.repeat(10000) }, { role: 'user', text: 'recent' }]
  assert.equal(trimHist(big).at(-1).text, 'recent')
  assert.ok(trimHist(big).length < 3)
  assert.match(groundedSystem([{ name: 'n.pdf', page: 2, text: 'excerpt' }]), /n\.pdf — Page 2/)
  assert.match(groundedSystem([]), /couldn't find this in your uploaded material/)
  assert.ok(groundedSystem([]).startsWith(SYSTEM))
  assert.deepEqual(toGeminiHistory([{ role: 'user', text: 'hi' }, { role: 'assistant', text: 'yo' }]).map((m) => m.role), ['user', 'model'])
})

test('extractPages: txt/md/csv/json, docx, pptx, unsupported', async () => {
  assert.deepEqual(await extractPages('a.txt', Buffer.from('hello')), [{ page: 1, text: 'hello' }])
  assert.equal((await extractPages('a.csv', Buffer.from('a,b\n1,2'))).length, 1)
  const docx = zip({ 'word/document.xml': '<w:document><w:p><w:r><w:t>Normalization &amp; keys.</w:t></w:r></w:p></w:document>' })
  const d = await extractPages('a.docx', docx)
  assert.equal(d.length, 1)
  assert.match(d[0].text, /Normalization & keys\./)
  const pptx = zip({
    'ppt/slides/slide2.xml': '<p:sld><a:t>UDP is connectionless</a:t></p:sld>',
    'ppt/slides/slide1.xml': '<p:sld><a:t>TCP handshake</a:t></p:sld>',
  })
  const p = await extractPages('a.pptx', pptx)
  assert.equal(p.length, 2)
  assert.match(p[0].text, /TCP handshake/) // slides sorted numerically
  await assert.rejects(extractPages('a.exe', Buffer.from('x')), { message: 'unsupported' })
  await assert.rejects(extractPages('bad.docx', Buffer.from('not a zip')), { message: 'extract' })
})

test('extractPages: image OCR goes through Gemini vision (fake)', async () => {
  const pages = await extractPages('pic.png', Buffer.from([137, 80, 78, 71, 1, 2, 3]))
  assert.match(pages[0].text, /semaphore synchronization/)
})

test('extractPages: PDF without pdf-parse installed reports a clear error (or extract error with it)', async () => {
  await assert.rejects(extractPages('x.pdf', Buffer.from('%PDF-1.4 fake')), (e) => ['nopdf', 'extract'].includes(e.message))
})

test('GeminiService: generate, json (fenced), stream, embed, embedMany batching', async () => {
  const ai = new GeminiService()
  assert.equal(await ai.generate('hi'), 'Fake answer.')
  assert.deepEqual(await ai.json('give followups'), ['Follow 1?', 'Follow 2?', 'Follow 3?'])
  const tokens = []
  const full = await ai.stream([{ role: 'user', parts: [{ text: 'q' }] }], 'sys', (t) => tokens.push(t))
  assert.deepEqual(tokens, ['Recursion is ', 'when a function calls itself.'])
  assert.equal(full, 'Recursion is when a function calls itself.')
  assert.equal((await ai.embed('recursion')).length, 768)
  const before = fake.calls.length
  const vecs = await ai.embedMany(Array.from({ length: 120 }, (_, i) => 'text number ' + i))
  assert.equal(vecs.length, 120)
  assert.equal(fake.calls.length - before, 3) // 50 + 50 + 20
})

test('GeminiService: key goes only in the x-goog-api-key header, never in the URL or body', async () => {
  const ai = new GeminiService()
  await ai.generate('hello')
  const last = fake.calls.at(-1)
  assert.equal(last.key, 'test-key')
  assert.ok(!last.url.includes('test-key'))
  assert.ok(!JSON.stringify(last.body).includes('test-key'))
})

test('GeminiService: error mapping (nokey / key / model)', async () => {
  const ai = new GeminiService()
  process.env.GEMINI_CHAT_MODEL = 'bad-key'
  await assert.rejects(ai.generate('x'), { message: 'key' })
  process.env.GEMINI_CHAT_MODEL = 'no-model'
  await assert.rejects(ai.generate('x'), { message: 'model' })
  process.env.GEMINI_CHAT_MODEL = 'chat-model'
  const saved = process.env.GEMINI_API_KEY
  delete process.env.GEMINI_API_KEY
  await assert.rejects(ai.generate('x'), { message: 'nokey' })
  process.env.GEMINI_API_KEY = saved
  assert.ok(MSG.nokey.includes('GEMINI_API_KEY'))
})

test('validateUpload: every allowed type accepts valid content and rejects mismatches', () => {
  const ok = (ext, mime, buf) => assert.equal(validateUpload(ext, mime, buf).ok, true, `${ext} should pass`)
  const bad = (ext, mime, buf, why) => assert.equal(validateUpload(ext, mime, buf).ok, false, why)
  const PDF = Buffer.from('%PDF-1.7 ...')
  const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0])
  const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 2, 3, 4]), Buffer.from('WEBPVP8 ')])
  ok('pdf', 'application/pdf', PDF)
  ok('docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ZIP)
  ok('pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ZIP)
  ok('jpg', 'image/jpeg', Buffer.from([0xff, 0xd8, 0xff, 0xe0]))
  ok('png', 'image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))
  ok('webp', 'image/webp', WEBP)
  ok('txt', 'text/plain', Buffer.from('héllo wörld — unicode'))
  ok('md', 'application/octet-stream', Buffer.from('# Title'))
  ok('csv', 'application/vnd.ms-excel', Buffer.from('a,b\n1,2'))
  ok('json', 'application/json', Buffer.from('{"a":1}'))
  assert.equal(validateUpload('png', 'image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])).mime, 'image/png')
  bad('pdf', 'image/png', PDF, 'wrong MIME')
  bad('pdf', 'application/pdf', Buffer.from('MZ not a pdf'), 'wrong signature')
  bad('webp', 'image/webp', Buffer.from('RIFFxxxxWAVE'), 'RIFF but not WEBP')
  bad('docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', PDF, 'docx must be zip')
  bad('txt', 'text/plain', Buffer.from([0x68, 0x00, 0x69]), 'NUL byte')
  bad('txt', 'text/plain', Buffer.from([0xff, 0xfe, 0xfd, 0x80]), 'invalid UTF-8')
  bad('json', 'image/png', Buffer.from('{}'), 'wrong MIME for text type')
  bad('exe', 'application/octet-stream', Buffer.from('MZ'), 'unsupported extension')
  bad('txt', 'text/plain', Buffer.alloc(0), 'empty')
})

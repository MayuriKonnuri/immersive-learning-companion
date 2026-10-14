// Pure RAG helpers (no database, no network): cleaning, chunking, scoring, prompt context.
// Kept free of Mongoose so it can be unit-tested on its own (see backend/test/tutor.test.js).
// Ported from the AI Tutor project; logic unchanged.

const clean = (t) =>
  String(t)
    .replace(/\u0000/g, '')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/-\n(?=[a-z])/g, '')
    .trim()

// pages: [{ page, text }] -> [{ page, text }] chunks of ~size characters with overlap.
function chunkPages(pages, size = 1000, overlap = 150) {
  const out = []
  for (const { page, text } of pages) {
    const s = clean(text)
    if (!s) continue
    if (s.length <= size) {
      out.push({ page, text: s })
      continue
    }
    let i = 0
    while (i < s.length) {
      let end = Math.min(i + size, s.length)
      if (end < s.length) {
        const b = Math.max(s.lastIndexOf('. ', end), s.lastIndexOf('\n', end))
        if (b > i + size * 0.6) end = b + 1
      }
      out.push({ page, text: s.slice(i, end).trim() })
      if (end >= s.length) break
      i = end - overlap
    }
  }
  return out.filter((c) => c.text.length > 20)
}

const cosine = (a, b) => {
  let d = 0
  let x = 0
  let y = 0
  for (let i = 0; i < a.length; i++) {
    d += a[i] * b[i]
    x += a[i] * a[i]
    y += b[i] * b[i]
  }
  return d / Math.sqrt(x * y || 1)
}

const words = (q) => String(q).toLowerCase().match(/[a-z0-9]{3,}/g) || []

/**
 * Ranks chunks for a query. `queryVec` may be null (keyword-only fallback).
 * Chunks need { text, v? }. Returns the best `k` chunks scoring above the relevance floor.
 */
function rankChunks(pool, query, queryVec, k = 6, minScore) {
  const w = words(query)
  const scored = pool
    .map((c) => {
      const kw = w.length ? w.filter((x) => c.text.toLowerCase().includes(x)).length / w.length : 0
      const s = queryVec && c.v && c.v.length ? cosine(queryVec, c.v) * 0.85 + kw * 0.15 : kw
      return { c, s }
    })
    .sort((a, b) => b.s - a.s)
  const min = minScore || +process.env.RAG_MIN_SCORE || (queryVec ? 0.2 : 0.15)
  return scored.filter((x) => x.s >= min).slice(0, k).map((x) => x.c)
}

const unitOf = (name) => (/\.pptx$/i.test(name) ? 'Slide' : 'Page')

const ctxText = (cs) => cs.map((c) => `[${c.name} — ${unitOf(c.name)} ${c.page}]\n${c.text}`).join('\n---\n')

const sourcesOf = (cs) => {
  const m = new Map()
  cs.forEach((c) => {
    if (!m.has(c.name)) m.set(c.name, new Set())
    m.get(c.name).add(c.page)
  })
  return [...m].map(([name, p]) => ({ name, pages: [...p].sort((a, b) => a - b), unit: unitOf(name) }))
}

module.exports = { clean, chunkPages, cosine, words, rankChunks, ctxText, sourcesOf }

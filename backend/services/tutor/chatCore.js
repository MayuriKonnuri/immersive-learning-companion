// Pure chat helpers (no database, no network): system prompt, history trimming, grounding prompt.
// Ported from the AI Tutor project; wording and limits unchanged.
const { ctxText } = require('./ragCore')

const SYSTEM = `You are a friendly, encouraging Computer Science tutor for university students. You cover DSA, algorithms, DBMS, operating systems, computer networks, OOP, computer architecture, AI/ML, theory of computation, software engineering and cybersecurity, and you also answer general questions normally.
Teach clearly: start with the core idea, then a short example, then (when useful) a tiny code sample in a fenced code block with a language tag. Use concise markdown. Be warm, never condescending. Do not generate images or diagrams.`

// Keeps the last 16 messages, and drops older ones once ~14k characters are reached.
const trimHist = (h) => {
  let n = 0
  const out = []
  for (const m of h.slice(-16).reverse()) {
    n += m.text.length
    if (n > 14000 && out.length) break
    out.unshift(m)
  }
  return out
}

// System prompt for a turn where the student attached study material.
const groundedSystem = (chunks) =>
  SYSTEM +
  (chunks.length
    ? `\n\nThe student attached study material. Below are the most relevant excerpts. When you use them, say so and cite file and page/slide like (File.pdf, p.3). Only attribute to the material what is actually in these excerpts; anything else must be clearly labelled "General knowledge".\n\n${ctxText(chunks)}`
    : `\n\nThe student attached study material but no relevant passage was found for this question. Begin with: "I couldn't find this in your uploaded material." then answer from general knowledge, labelled "General knowledge". Do not claim anything came from their documents.`)

const toGeminiHistory = (messages) =>
  messages.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] }))

module.exports = { SYSTEM, trimHist, groundedSystem, toGeminiHistory }

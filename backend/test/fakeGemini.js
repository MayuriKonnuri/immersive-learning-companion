// Local fake of the Gemini REST API, used only by the tests (no network, no key).
// The model name in the URL picks a behaviour: "bad-key" -> 401, "no-model" -> 404.
const http = require('http')

const vec = (t) => {
  const v = new Array(768).fill(0)
  for (const w of t.toLowerCase().match(/[a-z]{3,}/g) || []) {
    let h = 0
    for (const c of w) h = (h * 31 + c.charCodeAt(0)) % 768
    v[h] += 1
  }
  return v
}

function start(port) {
  const calls = []
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let body = ''
      req.on('data', (c) => (body += c))
      req.on('end', () => {
        const j = body ? JSON.parse(body) : {}
        const u = req.url
        calls.push({ url: u, key: req.headers['x-goog-api-key'], body: j })
        const send = (status, o) => {
          res.writeHead(status, { 'content-type': 'application/json' })
          res.end(JSON.stringify(o))
        }
        if (u.includes('bad-key')) return send(401, { error: 'key' })
        if (u.includes('no-model')) return send(404, { error: 'model' })
        const prompt = JSON.stringify(j.contents || '')
        if (u.includes(':batchEmbedContents'))
          return send(200, { embeddings: j.requests.map((r) => ({ values: vec(r.content.parts[0].text) })) })
        if (u.includes(':embedContent')) return send(200, { embedding: { values: vec(j.content.parts[0].text) } })
        if (u.includes(':streamGenerateContent')) {
          res.writeHead(200, { 'content-type': 'text/event-stream' })
          for (const t of ['Recursion is ', 'when a function calls itself.'])
            res.write('data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] } }] }) + '\n\n')
          return res.end()
        }
        let text = 'Fake answer.'
        if (prompt.includes('inlineData')) text = 'Text from image: semaphore synchronization.'
        if (j.generationConfig?.responseMimeType === 'application/json') text = '```json\n["Follow 1?","Follow 2?","Follow 3?"]\n```'
        send(200, { candidates: [{ content: { parts: [{ text }] } }] })
      })
    })
    server.listen(port, () => resolve({ server, calls }))
  })
}

module.exports = { start, vec }

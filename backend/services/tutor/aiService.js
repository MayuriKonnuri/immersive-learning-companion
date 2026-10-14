// AIService abstraction + Gemini implementation. All AI calls in the app go through `ai`.
// Ported from the AI Tutor project (ES module -> CommonJS, logic unchanged).
// The Gemini key is read from process.env.GEMINI_API_KEY at call time; it never leaves the server.
const MSG = {
  nokey: 'AI isn’t set up yet. Add GEMINI_API_KEY to backend/.env and restart the backend.',
  key: 'The AI key looks invalid or lacks access. Please check your settings.',
  quota: 'The AI is busy right now. Please retry in a moment.',
  model: 'The configured AI model is unavailable. Please check the model name in backend/.env.',
  net: 'Network problem. Please check your connection and retry.',
  timeout: 'The AI took too long to respond. Please try again.',
  bad: 'The AI returned something unexpected. Please retry.',
  unsupported: 'This file type isn’t supported. Try PDF, DOCX, PPTX, TXT, images, MD, CSV or JSON.',
  extract: 'We couldn’t read that file. Try another copy.',
  nopdf: 'PDF support needs the pdf-parse package. Run npm install and restart.',
  empty: 'We couldn’t find any readable text in that file.',
  index: 'We couldn’t index that file. Please retry.',
  big: 'File is too large. AI Tutor supports files up to 20 MB.',
  nodoc: 'That document is still processing or unavailable.',
  scope: 'Choose either one Company JD or your study materials — they can’t be combined in one request.',
  count: 'Choose 10 or 20 questions, or a custom whole number from 10 to 30.',
  default: 'Something went wrong. Please try again.'
};
class AIService {
  async generate() { throw Error('default'); }
  async stream() { throw Error('default'); }
  async embed() { throw Error('default'); }
  async embedMany(texts) { return Promise.all(texts.map(t => this.embed(t))); }
  async json(prompt, system) { // generate + parse + one retry on invalid output
    for (let i = 0; i < 2; i++) {
      try { return parseJSON(await this.generate(prompt, system, true)); } catch (e) { if (i || e.message !== 'bad') throw e; }
    }
  }
}
const parseJSON = t => {
  const s = String(t).replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '').trim();
  try { return JSON.parse(s); } catch {
    const m = s.match(/[\[{][\s\S]*[\]}]/); if (m) { try { return JSON.parse(m[0]); } catch {} }
    throw Error('bad');
  }
};
const code = s => (s === 429 ? 'quota' : s === 404 ? 'model' : s === 401 || s === 403 ? 'key' : s === 400 ? 'bad' : 'net');
class GeminiService extends AIService {
  get key() { return process.env.GEMINI_API_KEY; }
  get base() { return process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta/'; }
  get model() { return process.env.GEMINI_CHAT_MODEL || 'gemini-2.5-flash'; }
  get fast() { return process.env.GEMINI_FAST_MODEL || this.model; }
  get emodel() { return process.env.GEMINI_EMBED_MODEL || 'gemini-embedding-001'; }
  async call(path, body, tries = 3, timeout = 60000) {
    if (!this.key) throw Error('nokey');
    let last;
    for (let i = 0; i < tries; i++) {
      try {
        const r = await fetch(this.base + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': this.key }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
        if (r.ok) return r;
        
        const details = await r.clone().text()
        console.error('[Gemini API error]', r.status, details)
        last = Error(code(r.status))
        if (![429, 500, 502, 503, 504].includes(r.status)) throw last;
      } catch (e) {
        if (['quota', 'model', 'key', 'bad'].includes(e.message)) throw e;
        last = e.name === 'TimeoutError' ? Error('timeout') : e.message === 'net' ? e : Error('net');
      }
      if (i < tries - 1) await new Promise(r => setTimeout(r, 700 * 2 ** i));
    }
    throw last;
  }
  body(contents, system, json) {
    return { contents, ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}), generationConfig: json ? { responseMimeType: 'application/json', temperature: 0.4 } : { temperature: 0.6 } };
  }
  async generate(prompt, system, json, fast = false) {
    const contents = typeof prompt === 'string' ? [{ role: 'user', parts: [{ text: prompt }] }] : prompt;
    const d = await (await this.call(`models/${fast ? this.fast : this.model}:generateContent`, this.body(contents, system, json))).json();
    const t = d.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
    if (!t.trim()) throw Error('bad');
    return t;
  }
  async stream(contents, system, onToken) {
    const r = await this.call(`models/${this.model}:streamGenerateContent?alt=sse`, this.body(contents, system), 2, 90000);
    const dc = new TextDecoder(); let buf = '', out = '';
    try {
      for await (const ch of r.body) {
        buf += dc.decode(ch, { stream: true });
        let k;
        while ((k = buf.indexOf('\n')) >= 0) {
          const l = buf.slice(0, k).trim(); buf = buf.slice(k + 1);
          if (!l.startsWith('data:')) continue;
          try { const t = JSON.parse(l.slice(5)).candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || ''; if (t) { out += t; onToken(t); } } catch {}
        }
      }
    } catch { if (!out) throw Error('net'); }
    if (!out.trim()) throw Error('bad');
    return out;
  }
  // OCR via Gemini vision: images and scanned PDFs sent inline (base64). Returns text; pages split by form feed.
  async ocr(buf, mime) {
    if (buf.length > 14 * 1024 * 1024) throw Error('extract'); // inline request size limit after base64
    const prompt = mime === 'application/pdf'
      ? 'Transcribe all text in this document exactly as written. Start each page with a line "=== PAGE n ===". Output only the transcription.'
      : 'Transcribe all text in this image exactly as written (include text in diagrams and handwriting if legible). Output only the transcription; if there is no text, output nothing.';
    const d = await (await this.call(`models/${this.fast}:generateContent`, { contents: [{ role: 'user', parts: [{ inlineData: { mimeType: mime, data: buf.toString('base64') } }, { text: prompt }] }], generationConfig: { temperature: 0 } }, 2, 120000)).json();
    return d.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
  }
  async embed(text, task = 'RETRIEVAL_QUERY') {
    const d = await (await this.call(`models/${this.emodel}:embedContent`, { content: { parts: [{ text }] }, taskType: task, outputDimensionality: 768 }, 2, 30000)).json();
    return d.embedding.values;
  }
  async embedMany(texts) { // batched, document task
    const out = [];
    for (let i = 0; i < texts.length; i += 50) {
      const part = texts.slice(i, i + 50);
      const d = await (await this.call(`models/${this.emodel}:batchEmbedContents`, { requests: part.map(t => ({ model: 'models/' + this.emodel, content: { parts: [{ text: t }] }, taskType: 'RETRIEVAL_DOCUMENT', outputDimensionality: 768 })) }, 2, 60000)).json();
      if (!d.embeddings || d.embeddings.length !== part.length) throw Error('bad');
      out.push(...d.embeddings.map(e => e.values));
    }
    return out;
  }
}
const ai = new GeminiService()

module.exports = { MSG, AIService, GeminiService, parseJSON, ai }


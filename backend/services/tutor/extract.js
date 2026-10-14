// Document text extraction -> array of {page, text}. Pages = PDF pages / PPT slides / DOCX sections.
const { readZip } = require('./zipReader')
const { ai } = require('./aiService')
const ocrPages = async (buf, mime) => {
  const t = await ai.ocr(buf, mime);
  if (mime !== 'application/pdf') return [{ page: 1, text: t }];
  const parts = t.split(/^=== PAGE (\d+) ===\s*$/m); const out = [];
  for (let i = 1; i < parts.length; i += 2) out.push({ page: +parts[i], text: parts[i + 1] || '' });
  return out.length ? out : [{ page: 1, text: t }];
};
const MAX_BYTES = 20 * 1024 * 1024; // 20 MB inclusive
const TOO_BIG = 'File is too large. AI Tutor supports files up to 20 MB.';
const IMG = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
const EXT = ['pdf', 'docx', 'pptx', 'txt', 'md', 'csv', 'json', ...Object.keys(IMG)];
const SUPPORTED = EXT;
const unxml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
async function extractPages(name, buf) {
  const x = name.split('.').pop().toLowerCase();
  if (!EXT.includes(x)) throw Error('unsupported');
  if (['txt', 'md', 'csv', 'json'].includes(x)) return [{ page: 1, text: buf.toString('utf8') }];
  if (IMG[x]) return ocrPages(buf, IMG[x]);
  if (x === 'pdf') {
    let pdf;
    try { pdf = require('pdf-parse/lib/pdf-parse.js'); } catch { throw Error('nopdf'); }
    try {
      const pages = [];
      await pdf(buf, { pagerender: async p => { const t = (await p.getTextContent()).items.map(i => i.str).join(' '); pages.push(t); return t; } });
      const out = pages.map((t, i) => ({ page: i + 1, text: t }));
      const chars = out.reduce((n, p) => n + p.text.trim().length, 0);
      if (chars < 40 * Math.max(1, out.length)) { // scanned PDF -> OCR fallback
        const o = await ocrPages(buf, 'application/pdf'); if (o.some(p => p.text.trim())) return o;
      }
      return out;
    } catch (e) { throw Error(['nokey', 'quota', 'key', 'model', 'timeout', 'net'].includes(e.message) ? e.message : 'extract'); }
  }
  try {
    const z = readZip(buf);
    if (x === 'docx') {
      const xml = z['word/document.xml']?.().toString('utf8');
      if (!xml) throw Error('extract');
      const paras = [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map(m => unxml([...m[0].matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map(t => t[1]).join('')));
      const out = []; for (let i = 0; i < paras.length; i += 40) out.push({ page: out.length + 1, text: paras.slice(i, i + 40).join('\n') });
      return out;
    }
    const slides = Object.keys(z).filter(k => /^ppt\/slides\/slide\d+\.xml$/.test(k)).sort((a, b) => +a.match(/\d+/)[0] - +b.match(/\d+/)[0]);
    return slides.map((k, i) => ({ page: i + 1, text: unxml([...z[k]().toString('utf8').matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(t => t[1]).join(' ')) }));
  } catch (e) { throw Error(e.message === 'extract' ? 'extract' : 'extract'); }
}

module.exports = { MAX_BYTES, TOO_BIG, SUPPORTED, extractPages }

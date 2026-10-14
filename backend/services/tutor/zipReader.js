// Minimal ZIP reader (built-ins only) for DOCX/PPTX extraction.
const zlib = require('zlib')
function readZip(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw Error('extract');
  const n = buf.readUInt16LE(e + 10);
  let p = buf.readUInt32LE(e + 16);
  const out = {};
  for (let i = 0; i < n; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32);
    const lo = buf.readUInt32LE(p + 42), name = buf.slice(p + 46, p + 46 + nl).toString('utf8');
    const ln = buf.readUInt16LE(lo + 26), le = buf.readUInt16LE(lo + 28), s = lo + 30 + ln + le;
    out[name] = () => { const d = buf.slice(s, s + csize); return method === 0 ? d : zlib.inflateRawSync(d); };
    p += 46 + nl + el + cl;
  }
  return out;
}

module.exports = { readZip }

import React from 'react'

/**
 * MarkdownText
 * -------------
 * Renders the small subset of Markdown the AI Tutor answers with (paragraphs,
 * headings, bullet/numbered lists, **bold**, *italic*, `code` and ``` fenced
 * code blocks) as real React elements. No HTML string is ever injected, so a
 * model answer can never run script. Works on half-finished text while an
 * answer is still streaming (an unclosed code fence simply stays open).
 */

const INLINE = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g

function renderInline(text, keyPrefix) {
  return text.split(INLINE).map((part, i) => {
    const key = `${keyPrefix}-${i}`
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={key} className="bg-cream-200 text-espresso-900" style={{ borderRadius: '4px', padding: '1px 5px', fontSize: '12.5px' }}>
          {part.slice(1, -1)}
        </code>
      )
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={key}>{part.slice(2, -2)}</strong>
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={key}>{part.slice(1, -1)}</em>
    return part
  })
}

function parseBlocks(text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n')
  const blocks = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const fence = line.match(/^\s*```\s*([\w+#.-]*)/)
    if (fence) {
      const code = []
      i += 1
      while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++])
      i += 1 // closing fence (absent while still streaming)
      blocks.push({ type: 'code', lang: fence[1], text: code.join('\n') })
      continue
    }
    if (!line.trim()) {
      i += 1
      continue
    }
    const heading = line.match(/^(#{1,4})\s+(.*)$/)
    if (heading) {
      blocks.push({ type: 'heading', text: heading[2] })
      i += 1
      continue
    }
    if (/^\s*[-*•]\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line)
      const items = []
      while (i < lines.length && (ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*•]\s+/).test(lines[i])) {
        items.push(lines[i].replace(ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*•]\s+/, ''))
        i += 1
      }
      blocks.push({ type: ordered ? 'ol' : 'ul', items })
      continue
    }
    const para = []
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*```/.test(lines[i]) &&
      !/^(#{1,4})\s+/.test(lines[i]) &&
      !/^\s*([-*•]|\d+[.)])\s+/.test(lines[i])
    ) {
      para.push(lines[i++])
    }
    blocks.push({ type: 'p', text: para.join('\n') })
  }
  return blocks
}

export const MarkdownText = ({ text }) => {
  const blocks = parseBlocks(text)
  return (
    <>
      {blocks.map((b, i) => {
        const gap = { margin: i === 0 ? 0 : '8px 0 0' }
        if (b.type === 'code') {
          return (
            <pre
              key={i}
              className="bg-espresso-900 text-cream-100"
              style={{ ...gap, borderRadius: '10px', padding: '10px 12px', fontSize: '12.5px', lineHeight: 1.5, overflowX: 'auto', whiteSpace: 'pre' }}
            >
              <code>{b.text}</code>
            </pre>
          )
        }
        if (b.type === 'heading') {
          return (
            <p key={i} style={{ ...gap, fontWeight: 700 }}>
              {renderInline(b.text, `h${i}`)}
            </p>
          )
        }
        if (b.type === 'ul' || b.type === 'ol') {
          const List = b.type === 'ul' ? 'ul' : 'ol'
          return (
            <List key={i} style={{ ...gap, paddingLeft: '20px', listStyleType: b.type === 'ul' ? 'disc' : 'decimal' }}>
              {b.items.map((item, j) => (
                <li key={j} style={{ marginTop: j ? '2px' : 0 }}>
                  {renderInline(item, `l${i}-${j}`)}
                </li>
              ))}
            </List>
          )
        }
        return (
          <p key={i} style={{ ...gap, whiteSpace: 'pre-wrap' }}>
            {renderInline(b.text, `p${i}`)}
          </p>
        )
      })}
    </>
  )
}

export default MarkdownText

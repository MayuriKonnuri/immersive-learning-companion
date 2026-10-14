import React, { useState } from 'react'
import { COLORS, TICKS, useElementWidth, wrapLabel, formatDate } from './chartUtils'

const LEFT = 46
const RIGHT = 12
const TOP = 22
const PLOT_H = 190
const LABEL_H = 74
const MIN_SLOT = 88

const TYPE_STYLE = {
  module: { id: 'bar-grad-module', from: COLORS.magenta600, to: COLORS.magenta700, text: COLORS.magenta700, name: 'Module Quiz' },
  ai: { id: 'bar-grad-ai', from: COLORS.marigold500, to: COLORS.marigold600, text: COLORS.marigold600, name: 'AI Practice' },
}

/**
 * ScoreBarChart — one bar per completed quiz: quiz name on the x-axis, score % (0–100) on the y-axis.
 * items: [{ id, label, type: 'module'|'ai', percentage, takenAt, detail? }]  (already in display order)
 * Long names wrap and are cut with "…" on the axis; the full name is always in the tooltip.
 */
export const ScoreBarChart = ({ items, ariaLabel = 'Quiz scores' }) => {
  const [ref, width] = useElementWidth()
  const [tip, setTip] = useState(null) // { item, x, y }
  const n = items.length
  const avail = Math.max(0, width - LEFT - RIGHT)
  const slot = Math.max(MIN_SLOT, n ? avail / n : MIN_SLOT)
  const W = LEFT + RIGHT + slot * n
  const H = TOP + PLOT_H + LABEL_H
  const y = (pct) => TOP + PLOT_H * (1 - pct / 100)
  const barW = Math.min(46, slot * 0.5)
  const types = [...new Set(items.map((i) => i.type))]

  return (
    <div>
      <div ref={ref} style={{ position: 'relative', overflowX: 'auto' }}>
        {width > 0 && (
          <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} style={{ display: 'block', maxWidth: 'none' }}>
            <defs>
              {Object.values(TYPE_STYLE).map((t) => (
                <linearGradient key={t.id} id={t.id} x1="0" y1="1" x2="0" y2="0">
                  <stop offset="0%" stopColor={t.to} />
                  <stop offset="100%" stopColor={t.from} />
                </linearGradient>
              ))}
            </defs>
            {TICKS.map((t) => (
              <g key={t}>
                <line x1={LEFT} x2={W - RIGHT} y1={y(t)} y2={y(t)} stroke={t === 0 ? COLORS.cream400 : COLORS.cream300} strokeWidth={t === 0 ? 1.5 : 1} strokeDasharray={t === 0 ? undefined : '3 4'} />
                <text x={LEFT - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill={COLORS.espresso500}>{t}%</text>
              </g>
            ))}
            <text transform={`translate(12 ${TOP + PLOT_H / 2}) rotate(-90)`} textAnchor="middle" fontSize="10.5" fill={COLORS.espresso500}>Score</text>
            {items.map((it, i) => {
              const cx = LEFT + slot * i + slot / 2
              const st = TYPE_STYLE[it.type] || TYPE_STYLE.ai
              const h = Math.max(0, PLOT_H * (it.percentage / 100))
              const lines = wrapLabel(it.label, Math.max(10, Math.floor(slot / 6.4)), 2)
              const show = (e) => {
                const rect = e.currentTarget.ownerSVGElement.getBoundingClientRect()
                setTip({ item: it, x: cx, y: y(it.percentage), svgLeft: rect.left })
              }
              return (
                <g
                  key={it.id}
                  tabIndex={0}
                  role="img"
                  aria-label={`${it.label}, ${st.name}, ${it.percentage}%${it.takenAt ? ', ' + formatDate(it.takenAt) : ''}`}
                  onMouseEnter={show}
                  onFocus={show}
                  onMouseLeave={() => setTip(null)}
                  onBlur={() => setTip(null)}
                  style={{ outline: 'none', cursor: 'default' }}
                >
                  <rect x={cx - slot / 2} y={TOP} width={slot} height={PLOT_H + LABEL_H} fill="transparent" />
                  {it.percentage === 0 ? (
                    // a real 0% is drawn as a visible marker on the baseline, not as an absent bar
                    <rect x={cx - barW / 2} y={y(0) - 3} width={barW} height={3} rx={1.5} fill={st.from} />
                  ) : (
                    <rect x={cx - barW / 2} y={y(it.percentage)} width={barW} height={h} rx={6} fill={`url(#${st.id})`} />
                  )}
                  <text x={cx} y={y(it.percentage) - 6} textAnchor="middle" fontSize="11.5" fontWeight="700" fill={COLORS.espresso900}>{it.percentage}%</text>
                  <text textAnchor="middle" fontSize="11.5" fill={COLORS.espresso900}>
                    {lines.map((l, k) => <tspan key={k} x={cx} y={TOP + PLOT_H + 18 + k * 13}>{l}</tspan>)}
                  </text>
                  <text x={cx} y={TOP + PLOT_H + 18 + lines.length * 13 + 2} textAnchor="middle" fontSize="10" fontWeight="600" fill={st.text}>{st.name}</text>
                  {it.takenAt && <text x={cx} y={TOP + PLOT_H + 18 + lines.length * 13 + 15} textAnchor="middle" fontSize="10" fill={COLORS.espresso500}>{formatDate(it.takenAt)}</text>}
                </g>
              )
            })}
          </svg>
        )}
        {tip && (
          <div
            role="tooltip"
            className="bg-espresso-900 text-white"
            style={{
              position: 'absolute', left: Math.min(Math.max(tip.x, 90), Math.max(90, W - 90)), top: tip.y < 120 ? tip.y + 18 : tip.y - 12, transform: tip.y < 120 ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
              borderRadius: '10px', padding: '8px 11px', fontSize: '11.5px', lineHeight: 1.45, pointerEvents: 'none', width: 'max-content', maxWidth: '230px', zIndex: 5,
            }}
          >
            <div style={{ fontWeight: 700, overflowWrap: 'anywhere' }}>{tip.item.label}</div>
            <div style={{ opacity: 0.85 }}>{(TYPE_STYLE[tip.item.type] || TYPE_STYLE.ai).name}{tip.item.adaptive ? ' · adaptive round' : ''}</div>
            <div>{tip.item.percentage}%{tip.item.correct !== null && tip.item.total ? ` · ${tip.item.correct} of ${tip.item.total} correct` : ''}</div>
            {tip.item.takenAt && <div style={{ opacity: 0.85 }}>{new Date(tip.item.takenAt).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</div>}
          </div>
        )}
      </div>
      <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', marginTop: '10px' }} aria-label="Legend">
        {types.map((t) => (
          <span key={t} className="text-[11.5px] text-espresso-600" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <span aria-hidden="true" style={{ width: '10px', height: '10px', borderRadius: '3px', background: `linear-gradient(${TYPE_STYLE[t].from}, ${TYPE_STYLE[t].to})` }} />
            {TYPE_STYLE[t].name}
          </span>
        ))}
      </div>
    </div>
  )
}

export default ScoreBarChart

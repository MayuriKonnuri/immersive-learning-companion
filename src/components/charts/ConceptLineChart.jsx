import React, { useState } from 'react'
import { COLORS, TICKS, useElementWidth, truncate } from './chartUtils'

const LEFT = 46
const RIGHT = 16
const TOP = 24
const PLOT_H = 180
const LABEL_H = 96
const MIN_SLOT = 72

/**
 * ConceptLineChart — concept names on the x-axis, mastery % (0–100) on the y-axis, joined by a line.
 * Concepts are categories, not dates: the line is only a visual guide and does NOT mean progress over time.
 * points: [{ key, label, topic, value, enough (bool), questions }]  — only concepts with a real mastery value.
 * A hollow point means "not enough answered questions yet" (an early reading, not a verdict).
 */
export const ConceptLineChart = ({ points, minQuestions = 6, ariaLabel = 'Concept mastery' }) => {
  const [ref, width] = useElementWidth()
  const [tip, setTip] = useState(null)
  const n = points.length
  const avail = Math.max(0, width - LEFT - RIGHT)
  const slot = Math.max(MIN_SLOT, n ? avail / n : MIN_SLOT)
  const W = LEFT + RIGHT + slot * n
  const H = TOP + PLOT_H + LABEL_H
  const y = (v) => TOP + PLOT_H * (1 - v / 100)
  const x = (i) => LEFT + slot * i + slot / 2
  const showValues = n <= 10

  return (
    <div>
      <div ref={ref} style={{ position: 'relative', overflowX: 'auto' }}>
        {width > 0 && (
          <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} style={{ display: 'block', maxWidth: 'none' }}>
            {TICKS.map((t) => (
              <g key={t}>
                <line x1={LEFT} x2={W - RIGHT} y1={y(t)} y2={y(t)} stroke={t === 0 ? COLORS.cream400 : COLORS.cream300} strokeWidth={t === 0 ? 1.5 : 1} strokeDasharray={t === 0 ? undefined : '3 4'} />
                <text x={LEFT - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill={COLORS.espresso500}>{t}%</text>
              </g>
            ))}
            <text transform={`translate(12 ${TOP + PLOT_H / 2}) rotate(-90)`} textAnchor="middle" fontSize="10.5" fill={COLORS.espresso500}>Mastery</text>
            {points.slice(1).map((p, i) => {
              const a = points[i]
              const solid = a.enough && p.enough
              return <line key={p.key} x1={x(i)} y1={y(a.value)} x2={x(i + 1)} y2={y(p.value)} stroke={COLORS.magenta600} strokeWidth={solid ? 2.5 : 1.75} strokeDasharray={solid ? undefined : '5 4'} strokeOpacity={solid ? 1 : 0.6} strokeLinecap="round" />
            })}
            {points.map((p, i) => {
              const show = () => setTip({ p, x: x(i), y: y(p.value) })
              return (
                <g
                  key={p.key}
                  tabIndex={0}
                  role="img"
                  aria-label={`${p.label}, ${p.topic}, mastery ${p.value}%${p.attempts ? `, average of ${p.attempts} quiz${p.attempts === 1 ? '' : 'zes'}` : ''}, ${p.questions} questions answered${p.enough ? '' : ', not enough evidence yet'}`}
                  onMouseEnter={show}
                  onFocus={show}
                  onMouseLeave={() => setTip(null)}
                  onBlur={() => setTip(null)}
                  style={{ outline: 'none' }}
                >
                  <rect x={x(i) - slot / 2} y={TOP - 10} width={slot} height={PLOT_H + LABEL_H + 10} fill="transparent" />
                  <circle cx={x(i)} cy={y(p.value)} r={p.enough ? 6 : 5.5} fill={p.enough ? COLORS.magenta600 : '#FFFFFF'} stroke={p.enough ? '#FFFFFF' : COLORS.magenta600} strokeWidth={p.enough ? 2 : 2.25} />
                  {showValues && <text x={x(i)} y={y(p.value) - 12} textAnchor="middle" fontSize="11.5" fontWeight="700" fill={COLORS.espresso900}>{p.value}%</text>}
                  <text transform={`translate(${x(i) + 4} ${TOP + PLOT_H + 14}) rotate(-35)`} textAnchor="end" fontSize="11.5" fill={COLORS.espresso900}>{truncate(p.label, 22)}</text>
                </g>
              )
            })}
          </svg>
        )}
        {tip && (
          <div
            role="tooltip"
            className="bg-espresso-900 text-white"
            style={{ position: 'absolute', left: Math.min(Math.max(tip.x, 90), Math.max(90, W - 90)), top: tip.y < 120 ? tip.y + 18 : tip.y - 14, transform: tip.y < 120 ? 'translate(-50%, 0)' : 'translate(-50%, -100%)', borderRadius: '10px', padding: '8px 11px', fontSize: '11.5px', lineHeight: 1.45, pointerEvents: 'none', width: 'max-content', maxWidth: '230px', zIndex: 5 }}
          >
            <div style={{ fontWeight: 700, overflowWrap: 'anywhere' }}>{tip.p.label}</div>
            <div style={{ opacity: 0.85 }}>{tip.p.topic}</div>
            <div>Mastery {tip.p.value}%{tip.p.attempts ? ` (average of ${tip.p.attempts} quiz${tip.p.attempts === 1 ? '' : 'zes'})` : ''}</div>
            <div>{tip.p.questions} question{tip.p.questions === 1 ? '' : 's'} answered</div>
            {!tip.p.enough && <div style={{ opacity: 0.85 }}>Not enough evidence yet (needs {minQuestions}+)</div>}
          </div>
        )}
      </div>
      <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', marginTop: '10px' }} aria-label="Legend">
        <span className="text-[11.5px] text-espresso-600" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <svg width="12" height="12" aria-hidden="true"><circle cx="6" cy="6" r="5" fill={COLORS.magenta600} /></svg> Enough evidence ({minQuestions}+ questions)
        </span>
        <span className="text-[11.5px] text-espresso-600" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <svg width="12" height="12" aria-hidden="true"><circle cx="6" cy="6" r="4.5" fill="#fff" stroke={COLORS.magenta600} strokeWidth="2" /></svg> Early reading — not enough evidence yet
        </span>
      </div>
      <p className="text-[11px] text-espresso-400" style={{ marginTop: '6px' }}>Concepts are categories, so the line only joins them to make the chart easier to read — it does not show change over time.</p>
    </div>
  )
}

export default ConceptLineChart

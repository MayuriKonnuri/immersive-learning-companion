import React from 'react'
import { COLORS, TICKS } from './chartUtils'

const GRID = `linear-gradient(to right, transparent calc(25% - 1px), ${COLORS.cream300} calc(25% - 1px), ${COLORS.cream300} 25%, transparent 25%, transparent calc(50% - 1px), ${COLORS.cream300} calc(50% - 1px), ${COLORS.cream300} 50%, transparent 50%, transparent calc(75% - 1px), ${COLORS.cream300} calc(75% - 1px), ${COLORS.cream300} 75%, transparent 75%)`

/**
 * HorizontalBarChart — one row per subject/module: name + score on top, a 0–100% bar underneath.
 * groups: [{ id, title, rows: [{ id, label, value (0–100), caption, onAction?, actionLabel? }] }]
 * Names wrap instead of overlapping, so it stays readable at phone width.
 */
export const HorizontalBarChart = ({ groups, ariaLabel = 'Scores by module' }) => (
  <div role="list" aria-label={ariaLabel}>
    {groups.map((g) => (
      <div key={g.id} role="group" aria-label={g.title} style={{ marginBottom: '16px' }}>
        <div className="text-[12px] font-semibold text-espresso-500" style={{ marginBottom: '8px' }}>{g.title}</div>
        {g.rows.map((r) => (
          <div key={r.id} role="listitem" style={{ marginBottom: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '10px' }}>
              <span className="text-[13px] font-medium text-espresso-900" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{r.label}</span>
              <span className="text-[13px] font-bold text-espresso-900" style={{ flexShrink: 0 }}>{r.value}%</span>
            </div>
            <div
              title={`${r.label}: ${r.value}%`}
              role="img"
              aria-label={`${r.label}: ${r.value}%`}
              style={{ position: 'relative', height: '14px', borderRadius: '7px', margin: '5px 0 3px', backgroundColor: '#FAF7F0', backgroundImage: GRID, border: `1px solid ${COLORS.cream300}`, overflow: 'hidden' }}
            >
              {r.value === 0 ? (
                <span style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '4px', background: COLORS.magenta600 }} />
              ) : (
                <div className="bg-gradient-to-r from-marigold-500 to-magenta-600" style={{ height: '100%', width: `${r.value}%`, borderRadius: '7px' }} />
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <span className="text-[11px] text-espresso-500">{r.caption}</span>
              {r.onAction && (
                <button type="button" onClick={r.onAction} className="text-[11.5px] font-medium rounded-full border border-marigold-200 bg-marigold-50 text-marigold-800 hover:bg-marigold-100" style={{ padding: '2px 10px', flexShrink: 0 }}>
                  {r.actionLabel || 'Practice'}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    ))}
    <div aria-hidden="true" style={{ position: 'relative', height: '16px', marginTop: '-4px' }}>
      {TICKS.map((t) => (
        <span key={t} className="text-[10.5px] text-espresso-500" style={{ position: 'absolute', left: `${t}%`, transform: t === 0 ? 'none' : t === 100 ? 'translateX(-100%)' : 'translateX(-50%)' }}>{t}%</span>
      ))}
    </div>
  </div>
)

export default HorizontalBarChart

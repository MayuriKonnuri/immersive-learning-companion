import React, { useState } from 'react'

// One colour per module (project magenta / marigold / orange family) so each
// ring segment can be matched to its legend row.
const SEGMENT_COLORS = [
  '#A21CAF', '#F59E0B', '#701A75', '#EA580C', '#D946EF',
  '#B45309', '#9333EA', '#FBBF24', '#C026D3', '#F97316',
]
const TRACK_COLOR = '#F3EBDD'

const SIZE = 220
const CENTER = SIZE / 2
const RADIUS = 84
const STROKE = 22
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

/**
 * ModuleProgressDonut
 * --------------------
 * One ring segment per module (equal arc each). The coloured part of a segment
 * is that module's real stored percentage; the pale remainder is what is left.
 * The centre shows the average of the listed modules, or the hovered module.
 * Names are NOT drawn on the ring — they live in the legend, so many modules
 * never crowd the chart. Plain SVG: no chart library needed.
 *
 * props: modules = [{ moduleId, title, percentage }], average = number
 */
export const ModuleProgressDonut = ({ modules, average }) => {
  const [activeId, setActiveId] = useState(null)
  const count = modules.length
  const active = modules.find((m) => m.moduleId === activeId) || null

  const gap = count > 1 ? 5 : 0
  const segmentLength = CIRCUMFERENCE / Math.max(count, 1) - gap

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: '28px' }}>
      <div style={{ position: 'relative', width: `${SIZE}px`, height: `${SIZE}px`, flexShrink: 0 }}>
        <svg
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          width={SIZE}
          height={SIZE}
          role="img"
          aria-label={`Module progress: ${average}% on average across ${count} modules`}
        >
          {modules.map((module, index) => {
            const rotation = -90 + (360 / count) * index
            const fillLength = (segmentLength * module.percentage) / 100
            const color = SEGMENT_COLORS[index % SEGMENT_COLORS.length]
            const dimmed = active && active.moduleId !== module.moduleId
            return (
              <g
                key={module.moduleId}
                transform={`rotate(${rotation} ${CENTER} ${CENTER})`}
                opacity={dimmed ? 0.35 : 1}
                onMouseEnter={() => setActiveId(module.moduleId)}
                onMouseLeave={() => setActiveId(null)}
                style={{ transition: 'opacity 150ms ease' }}
              >
                <title>{`${module.title}: ${module.percentage}%`}</title>
                <circle
                  cx={CENTER}
                  cy={CENTER}
                  r={RADIUS}
                  fill="none"
                  stroke={TRACK_COLOR}
                  strokeWidth={STROKE}
                  strokeDasharray={`${segmentLength} ${CIRCUMFERENCE - segmentLength}`}
                />
                {fillLength > 0 && (
                  <circle
                    cx={CENTER}
                    cy={CENTER}
                    r={RADIUS}
                    fill="none"
                    stroke={color}
                    strokeWidth={STROKE}
                    strokeDasharray={`${fillLength} ${CIRCUMFERENCE - fillLength}`}
                  />
                )}
              </g>
            )
          })}
        </svg>

        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            padding: '0 48px',
            pointerEvents: 'none',
          }}
        >
          <div className="font-bold text-espresso-900" style={{ fontSize: '30px', lineHeight: 1.1 }}>
            {active ? active.percentage : average}%
          </div>
          <div className="text-[11.5px] text-espresso-500" style={{ marginTop: '2px', lineHeight: 1.3 }}>
            {active ? active.title : 'Progress'}
          </div>
        </div>
      </div>

      {/* Legend */}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, flex: '1 1 240px', minWidth: '220px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
        {modules.map((module, index) => (
          <li
            key={module.moduleId}
            onMouseEnter={() => setActiveId(module.moduleId)}
            onMouseLeave={() => setActiveId(null)}
            className={active?.moduleId === module.moduleId ? 'bg-cream-100' : ''}
            style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '5px 8px', borderRadius: '10px' }}
          >
            <span
              aria-hidden="true"
              style={{ width: '10px', height: '10px', borderRadius: '3px', flexShrink: 0, backgroundColor: SEGMENT_COLORS[index % SEGMENT_COLORS.length] }}
            />
            <span className="text-[12.5px] text-espresso-900" style={{ flex: 1 }}>
              {module.title}
            </span>
            <span className="text-[12px] font-semibold text-espresso-500">{module.percentage}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default ModuleProgressDonut

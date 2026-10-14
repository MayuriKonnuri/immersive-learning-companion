import React from 'react'

/**
 * SubjectTabs
 * ------------
 * Pure navigation, normal document flow only — no absolute positioning,
 * no negative offsets. Renders subject names only, nothing else. Clicking
 * a tab swaps which subject's modules are shown below; it never navigates
 * to a different screen.
 */
export const SubjectTabs = ({ subjects, activeId, onSelect }) => {
  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '12px',
        width: '100%',
        marginBottom: '24px',
        boxSizing: 'border-box',
      }}
    >
      {subjects.map((subject, index) => {
        const isActive = subject.id === activeId
        const inactiveClass = index % 2 === 0
          ? 'text-magenta-800 bg-magenta-50 border-magenta-200 hover:text-[#1C1917] hover:border-[#F0ABFC] hover:shadow-[0_0_0_1px_rgba(217,70,239,0.2),0_4px_14px_-4px_rgba(217,70,239,0.25)]'
          : 'text-marigold-900 bg-marigold-50 border-marigold-200 hover:text-[#1C1917] hover:border-[#F0ABFC] hover:shadow-[0_0_0_1px_rgba(217,70,239,0.2),0_4px_14px_-4px_rgba(217,70,239,0.25)]'
        return (
          <button
            key={subject.id}
            onClick={() => onSelect(subject.id)}
            className={`font-semibold transition-all duration-200 ease-out ${
              isActive
                ? 'text-[#A21CAF] bg-[#FAE8FF] border-[#F0ABFC] shadow-[0_0_0_1px_rgba(217,70,239,0.35),0_0_18px_rgba(217,70,239,0.35)]'
                : inactiveClass
            }`}
            style={{
              padding: '8px 16px',
              minHeight: '44px',
              borderRadius: '20px',
              borderWidth: '1px',
              borderStyle: 'solid',
              fontSize: '14px',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
              boxSizing: 'border-box',
            }}
          >
            {subject.title}
          </button>
        )
      })}
    </div>
  )
}

export default SubjectTabs

import React from 'react'

/**
 * FieldError
 * -----------
 * Always renders (even with no message) at a fixed height, so a
 * validation error appearing/disappearing never shifts the layout below
 * it — inputs, buttons, and the card itself stay put.
 */
export const FieldError = ({ message }) => (
  <div style={{ minHeight: '16px', marginTop: '6px' }}>
    {message && (
      <span style={{ fontSize: '11.5px', color: '#FCA5A5', lineHeight: 1.4 }}>{message}</span>
    )}
  </div>
)

export default FieldError

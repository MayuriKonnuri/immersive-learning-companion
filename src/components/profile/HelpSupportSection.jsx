import React, { useCallback, useEffect, useState } from 'react'
import { LifeBuoy, Send, Inbox, RotateCw } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { CATEGORY_OPTIONS, getReportableModules, submitTicket, getMyTickets } from '../../services/supportService'

const fieldStyle = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '10px 14px',
  borderRadius: '12px',
  fontSize: '13.5px',
  border: '1px solid #E7D5B4',
  backgroundColor: '#FFFFFF',
}
const errorFieldStyle = { borderColor: '#F3A6A6' }
const labelStyle = { display: 'block', marginBottom: '6px' }
const errorTextStyle = { color: '#C11750', fontSize: '11.5px', margin: '6px 0 0' }

const GENERIC_ERROR = 'Something went wrong. Please try again.'
const MODULE_OPTIONS = getReportableModules()

const STATUS_STYLES = {
  Open: { bg: '#FEF3C7', text: '#92400E' },
  'In Progress': { bg: '#DBEAFE', text: '#1E40AF' },
  Resolved: { bg: '#DCFCE7', text: '#166534' },
}

const StatusBadge = ({ status }) => {
  const style = STATUS_STYLES[status] || { bg: '#F1F0EE', text: '#57534E' }
  return (
    <span
      className="font-semibold"
      style={{
        display: 'inline-block',
        padding: '3px 10px',
        borderRadius: '999px',
        fontSize: '10.5px',
        backgroundColor: style.bg,
        color: style.text,
      }}
    >
      {status}
    </span>
  )
}

/**
 * HelpSupportSection
 * ---------------------
 * Kept fully separate from Security per spec. Report a Problem posts a
 * new ticket via supportService.submitTicket(); My Tickets reads the
 * student's own tickets via supportService.getMyTickets(). Neither is
 * backed by a real backend yet (see supportService.js's doc comment),
 * so a failure here is expected until that backend exists — it's
 * surfaced as a plain, friendly message rather than faked as success.
 */
export const HelpSupportSection = () => {
  const { user } = useAuth()

  const [category, setCategory] = useState('')
  const [moduleName, setModuleName] = useState('')
  const [description, setDescription] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [formSuccess, setFormSuccess] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const [tickets, setTickets] = useState([])
  const [ticketsLoading, setTicketsLoading] = useState(true)
  const [ticketsError, setTicketsError] = useState('')

  // `silent` refreshes (auto-update) don't flash the "Loading…" state.
  const loadTickets = useCallback(async (silent = false) => {
    if (!user) return
    if (!silent) setTicketsLoading(true)
    setTicketsError('')
    try {
      const result = await getMyTickets(user.id)
      setTickets(result)
    } catch (err) {
      // Expected until the support backend exists — a quiet, neutral
      // state rather than an alarming error, since "not connected yet"
      // isn't the student's problem to fix.
      setTicketsError(err instanceof Error ? err.message : GENERIC_ERROR)
    } finally {
      setTicketsLoading(false)
    }
  }, [user])

  useEffect(() => {
    loadTickets()
  }, [loadTickets])

  // Pick up a reply/status change made by support: refresh quietly when the
  // student returns to this tab, and every 30 seconds while it is open.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') loadTickets(true)
    }
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    const timer = window.setInterval(refresh, 30000)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
      window.clearInterval(timer)
    }
  }, [loadTickets])

  const handleSubmitTicket = async (e) => {
    e.preventDefault()
    setFormError('')
    setFormSuccess('')

    const nextErrors = {}
    if (!category) nextErrors.category = 'Please select a category.'
    if (!moduleName) nextErrors.module = 'Please select a module.'
    if (!description.trim()) nextErrors.description = 'Please describe the problem.'
    setFieldErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setIsSubmitting(true)
    try {
      const ticket = await submitTicket({
        category,
        module: moduleName,
        description: description.trim(),
      })
      const ticketId = ticket?.ticketId ? `#${ticket.ticketId}` : ''
      setFormSuccess(`Your support ticket has been submitted successfully.${ticketId ? ` Ticket ID: ${ticketId}` : ''}`)
      setCategory('')
      setModuleName('')
      setDescription('')
      loadTickets(true)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : GENERIC_ERROR)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="bg-magenta-50 rounded-2xl border border-magenta-200 shadow-soft" style={{ padding: '24px', marginBottom: '20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '18px' }}>
        <div className="bg-magenta-50 rounded-xl flex items-center justify-center text-magenta-700 flex-shrink-0" style={{ width: '34px', height: '34px' }}>
          <LifeBuoy size={16} />
        </div>
        <h2 className="font-bold text-espresso-900" style={{ fontSize: '15.5px' }}>
          Help &amp; Support
        </h2>
      </div>

      <form onSubmit={handleSubmitTicket} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <p className="text-xs font-semibold text-espresso-600" style={{ margin: 0, letterSpacing: '0.02em', textTransform: 'uppercase' }}>
          Report a Problem
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '12px' }}>
          <div>
            <label className="text-xs font-medium text-espresso-500" style={labelStyle}>
              Category
            </label>
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value)
                if (fieldErrors.category) setFieldErrors((fe) => ({ ...fe, category: '' }))
              }}
              className="focus:outline-none focus:border-magenta-400 focus:ring-2 focus:ring-magenta-100"
              style={fieldErrors.category ? { ...fieldStyle, ...errorFieldStyle } : fieldStyle}
            >
              <option value="">Select a category</option>
              {CATEGORY_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
            {fieldErrors.category && <p style={errorTextStyle}>{fieldErrors.category}</p>}
          </div>

          <div>
            <label className="text-xs font-medium text-espresso-500" style={labelStyle}>
              Module
            </label>
            <select
              value={moduleName}
              onChange={(e) => {
                setModuleName(e.target.value)
                if (fieldErrors.module) setFieldErrors((fe) => ({ ...fe, module: '' }))
              }}
              className="focus:outline-none focus:border-magenta-400 focus:ring-2 focus:ring-magenta-100"
              style={fieldErrors.module ? { ...fieldStyle, ...errorFieldStyle } : fieldStyle}
            >
              <option value="">Select a module</option>
              {MODULE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
            {fieldErrors.module && <p style={errorTextStyle}>{fieldErrors.module}</p>}
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-espresso-500" style={labelStyle}>
            Description
          </label>
          <textarea
            value={description}
            onChange={(e) => {
              setDescription(e.target.value)
              if (fieldErrors.description) setFieldErrors((fe) => ({ ...fe, description: '' }))
            }}
            rows={4}
            placeholder="Tell us what happened…"
            className="focus:outline-none focus:border-magenta-400 focus:ring-2 focus:ring-magenta-100"
            style={{ ...(fieldErrors.description ? { ...fieldStyle, ...errorFieldStyle } : fieldStyle), resize: 'vertical', fontFamily: 'inherit' }}
          />
          {fieldErrors.description && <p style={errorTextStyle}>{fieldErrors.description}</p>}
        </div>

        {formError && <p style={{ ...errorTextStyle, fontSize: '12px' }}>{formError}</p>}
        {formSuccess && <p style={{ color: '#15803D', fontSize: '12px', margin: '6px 0 0' }}>{formSuccess}</p>}

        <div>
          <button
            type="submit"
            disabled={isSubmitting}
            className="flex items-center gap-1.5 bg-gradient-to-r from-marigold-500 to-magenta-600 text-white font-semibold rounded-2xl disabled:opacity-60"
            style={{ padding: '9px 18px', fontSize: '13px', width: 'fit-content' }}
          >
            <Send size={14} /> {isSubmitting ? 'Submitting…' : 'Submit Ticket'}
          </button>
        </div>
      </form>

      <div style={{ marginTop: '20px', paddingTop: '18px', borderTop: '1px solid #F2E9D8' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
            <Inbox size={14} className="text-espresso-500" />
            <span className="text-xs font-semibold text-espresso-600" style={{ letterSpacing: '0.02em', textTransform: 'uppercase' }}>
              My Tickets
            </span>
          </div>
          <button
            type="button"
            onClick={() => loadTickets()}
            disabled={ticketsLoading}
            className="flex items-center gap-1 text-espresso-500 hover:text-espresso-700 transition-colors duration-150 disabled:opacity-50"
            style={{ background: 'none', border: 'none', padding: 0, fontSize: '11.5px', cursor: 'pointer' }}
          >
            <RotateCw size={12} className={ticketsLoading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>

        {ticketsLoading && <p className="text-[12.5px] text-espresso-500" style={{ margin: 0 }}>Loading your tickets…</p>}

        {!ticketsLoading && ticketsError && (
          <p className="text-[12.5px] text-espresso-500" style={{ margin: 0, lineHeight: 1.5 }}>
            Your submitted tickets will appear here once you're connected to the support system.
          </p>
        )}

        {!ticketsLoading && !ticketsError && tickets.length === 0 && (
          <p className="text-[12.5px] text-espresso-500" style={{ margin: 0 }}>
            You haven't submitted any tickets yet.
          </p>
        )}

        {!ticketsLoading && !ticketsError && tickets.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {tickets.map((ticket) => (
              <div key={ticket.ticketId} className="bg-cream-50 border border-cream-300 rounded-xl" style={{ padding: '12px 14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '4px' }}>
                  <span className="font-semibold text-espresso-900" style={{ fontSize: '12.5px' }}>
                    Ticket #{ticket.ticketId}
                  </span>
                  <StatusBadge status={ticket.status} />
                </div>
                <div className="text-[11.5px] text-espresso-500" style={{ marginBottom: '6px' }}>
                  {ticket.category} · {ticket.module}
                  {ticket.createdAt ? ` · ${new Date(ticket.createdAt).toLocaleDateString()}` : ''}
                </div>
                <p className="text-[12.5px] text-espresso-700" style={{ margin: 0, lineHeight: 1.5 }}>
                  {ticket.description}
                </p>
                {ticket.adminResponse && (
                  <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px dashed #E7D5B4' }}>
                    <div className="text-[10.5px] font-semibold text-magenta-700" style={{ marginBottom: '2px', letterSpacing: '0.02em', textTransform: 'uppercase' }}>
                      Support response{ticket.updatedAt ? ` · ${new Date(ticket.updatedAt).toLocaleDateString()}` : ''}
                    </div>
                    <p className="text-[12.5px] text-espresso-700" style={{ margin: 0, lineHeight: 1.5 }}>
                      {ticket.adminResponse}
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default HelpSupportSection

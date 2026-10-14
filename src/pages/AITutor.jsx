import React, { useState, useRef, useEffect, useCallback } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Sparkles, Send, Paperclip, History, Plus, Search, Pencil, Trash2, RefreshCw, X, FileText, Check } from 'lucide-react'
import PageHeader from '../components/layout/PageHeader'
import MarkdownText from '../components/tutor/MarkdownText'
import * as tutorService from '../services/tutorService'
import * as materialsService from '../services/materialsService'

const SUGGESTED_PROMPTS = [
  'Explain how a hybrid network topology works',
  'What is the difference between a stack and a queue?',
  'Quiz me on what I just uploaded',
]

/**
 * AR Lab modules (e.g. StackViewer's "Ask AI Tutor" button) can link here
 * via `navigate('/ai-tutor', { state: { context: { subject, topic } } })`.
 * When that state is present we personalize the welcome message and lead
 * with a topic-specific suggested prompt.
 */
function getWelcomeText(context) {
  if (context?.topic) {
    return `Hi! I see you came from the ${context.topic} module${
      context.subject ? ` in ${context.subject}` : ''
    }. Ask me anything about it, your materials, or any other AR Lab concept.`
  }
  return "Hi! I'm your AI Tutor. Ask me anything about your uploaded materials or the AR Lab modules."
}

// Student-friendly wording for a material's indexing state (the backend sends short codes).
const FAILED_REASON = {
  empty: "No readable text was found in this file",
  extract: "This file couldn't be read",
  unsupported: "This file type can't be used by the tutor",
}
function materialState(material) {
  switch (material.processingStatus) {
    case 'processed':
      return { ready: true, label: '' }
    case 'processing':
      return { ready: false, label: 'Still processing…' }
    case 'failed':
      return { ready: false, label: FAILED_REASON[material.processingError] || "Couldn't be prepared for the tutor" }
    default:
      return { ready: false, label: 'Not prepared for the tutor yet' }
  }
}

const formatWhen = (iso) => {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const sameDay = d.toDateString() === new Date().toDateString()
  return sameDay ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

const sourceLabel = (s) => {
  const pages = Array.isArray(s.pages) ? s.pages : []
  const unit = s.unit || 'Page'
  return pages.length ? `${s.name} — ${unit}${pages.length > 1 ? 's' : ''} ${pages.join(', ')}` : s.name
}

const smallBtn = 'text-[12px] font-medium rounded-full border transition-colors duration-150 inline-flex items-center'

export const AITutor = () => {
  const location = useLocation()
  const context = location.state?.context ?? null

  const [conv, setConv] = useState(null) // { id, title } once the conversation exists on the server
  const [messages, setMessages] = useState([]) // [{ id, role, text, sources, followups, streaming? }]
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null) // { text, canRetry }
  const [loadingConv, setLoadingConv] = useState(false)

  // History panel
  const [historyOpen, setHistoryOpen] = useState(false)
  const [convs, setConvs] = useState([])
  const [historyQuery, setHistoryQuery] = useState('')
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState(null)
  const [renamingId, setRenamingId] = useState(null)
  const [renameValue, setRenameValue] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)

  // Materials (existing My Materials, read through the existing materials API)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [materials, setMaterials] = useState([])
  const [materialsError, setMaterialsError] = useState(null)
  const [materialsLoading, setMaterialsLoading] = useState(false)
  // Opened from a Company JD ("Ask AI Tutor" in My Materials): that one job description starts selected as the context.
  const [selectedIds, setSelectedIds] = useState(() => (location.state?.jd?.id ? [location.state.jd.id] : []))

  const scrollRef = useRef(null)
  const nearBottomRef = useRef(true)
  const convRef = useRef(null)
  const queryRef = useRef('')
  const runRef = useRef(0) // bumped to ignore events from a stream the student has left
  const abortRef = useRef(null)
  const retryRef = useRef(null) // what "Try again" should do after a failure

  convRef.current = conv
  queryRef.current = historyQuery

  const suggestedPrompts = context?.topic
    ? [`Explain ${context.topic} in simple terms`, ...SUGGESTED_PROMPTS]
    : SUGGESTED_PROMPTS

  // ---- scrolling -------------------------------------------------------------
  useEffect(() => {
    const el = scrollRef.current
    if (!el || !nearBottomRef.current) return
    el.scrollTo({ top: el.scrollHeight, behavior: busy ? 'auto' : 'smooth' })
  }, [messages, busy, loadingConv])

  const onScroll = () => {
    const el = scrollRef.current
    if (el) nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 160
  }

  // Leaving the page stops listening to a running answer (the backend still saves it).
  useEffect(
    () => () => {
      runRef.current += 1
      abortRef.current?.abort()
    },
    []
  )

  // ---- conversation list -----------------------------------------------------
  const loadConversations = useCallback(async (q) => {
    setHistoryLoading(true)
    setHistoryError(null)
    try {
      const list = await tutorService.listConversations(q ?? queryRef.current)
      setConvs(list)
    } catch (err) {
      setHistoryError(tutorService.friendlyTutorError(err))
    } finally {
      setHistoryLoading(false)
    }
  }, [])

  // Quiet refresh after a turn finishes (keeps order/titles current without flashing a spinner).
  const refreshConversations = useCallback(async () => {
    try {
      setConvs(await tutorService.listConversations(queryRef.current))
    } catch {
      /* the list just stays as it was */
    }
  }, [])

  useEffect(() => {
    if (!historyOpen) return undefined
    const timer = setTimeout(() => loadConversations(historyQuery), historyQuery ? 250 : 0)
    return () => clearTimeout(timer)
  }, [historyOpen, historyQuery, loadConversations])

  // ---- materials -------------------------------------------------------------
  const loadMaterials = useCallback(async (quiet = false) => {
    if (!quiet) setMaterialsLoading(true)
    try {
      const list = await materialsService.listMaterials()
      setMaterials(list)
      setMaterialsError(null)
      // Forget selections that were deleted or are no longer usable.
      setSelectedIds((prev) => prev.filter((id) => list.some((m) => m.id === id && m.processingStatus === 'processed')))
    } catch (err) {
      if (!quiet) setMaterialsError("We couldn't load your materials. Please try again.")
    } finally {
      if (!quiet) setMaterialsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadMaterials()
  }, [loadMaterials])

  useEffect(() => {
    if (pickerOpen) loadMaterials(true)
  }, [pickerOpen, loadMaterials])

  // While a file is still being indexed, check back until it is ready.
  const anyProcessing = materials.some((m) => m.processingStatus === 'processing')
  useEffect(() => {
    if (!anyProcessing) return undefined
    const timer = setInterval(() => loadMaterials(true), 4000)
    return () => clearInterval(timer)
  }, [anyProcessing, loadMaterials])

  // One Company JD at a time, and never mixed with study materials (the backend enforces the same rule).
  const isJdId = (id) => materials.find((m) => m.id === id)?.category === 'company_jd'
  const materialLabel = (m) => (m.category === 'company_jd' ? `${m.company} · ${m.role}` : m.originalName)
  const toggleMaterial = (id) =>
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id)
      if (isJdId(id)) return [id]
      const study = prev.filter((x) => !isJdId(x))
      return study.length >= 20 ? study : [...study, id]
    })

  // ---- sending ---------------------------------------------------------------
  const send = async (text, { regen = false } = {}) => {
    const trimmed = (text || '').trim()
    if (busy || loadingConv || (!regen && !trimmed)) return

    const runId = ++runRef.current
    const controller = new AbortController()
    abortRef.current = controller
    const live = () => runRef.current === runId

    const userId = `u_${Date.now()}`
    const answerId = `a_${Date.now()}`
    let streamStarted = false // the backend has saved the question once its first event arrives
    const docIds = selectedIds.filter((id) => materials.some((m) => m.id === id && m.processingStatus === 'processed'))

    setError(null)
    setBusy(true)
    nearBottomRef.current = true
    setMessages((prev) => {
      let next = prev
      if (regen) {
        if (next.length && next[next.length - 1].role === 'assistant') next = next.slice(0, -1)
      } else {
        next = [...next, { id: userId, role: 'user', text: trimmed }]
      }
      return [...next, { id: answerId, role: 'assistant', text: '', sources: [], followups: [], streaming: true }]
    })
    if (!regen) setInput('')

    const body = { convId: convRef.current?.id, docIds: docIds.length ? docIds : undefined }
    if (regen) body.regen = true
    else body.text = trimmed

    try {
      await tutorService.streamChat(
        body,
        {
          onConversation: (c) => {
            if (!live()) return
            streamStarted = true
            setConv({ id: c.id, title: c.title })
          },
          onToken: (d) => {
            if (!live()) return
            streamStarted = true
            setMessages((prev) => prev.map((m) => (m.id === answerId ? { ...m, text: m.text + d } : m)))
          },
          onDone: ({ conv: c, msg }) => {
            if (!live()) return
            if (c) setConv({ id: c.id, title: c.title })
            setMessages((prev) => prev.map((m) => (m.id === answerId ? { ...msg, streaming: false } : m)))
          },
          onFollowups: ({ followups, msgId }) => {
            if (!live()) return
            setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, followups } : m)))
          },
          onTitle: ({ title, convId }) => {
            if (!live()) return
            setConv((prev) => (prev && prev.id === convId ? { ...prev, title } : prev))
          },
        },
        controller.signal
      )
    } catch (err) {
      if (err?.name === 'AbortError' || !live()) return
      setMessages((prev) => prev.filter((m) => m.id !== answerId && !(m.id === userId && !streamStarted)))
      if (streamStarted || regen) {
        // The question is already saved — trying again regenerates the answer to it.
        retryRef.current = () => send('', { regen: true })
        setError({ text: tutorService.friendlyTutorError(err), canRetry: true })
      } else {
        // Nothing was saved: give the question back so the student can resend it.
        setInput(trimmed)
        retryRef.current = null
        setError({ text: tutorService.friendlyTutorError(err), canRetry: false })
      }
    } finally {
      if (live()) {
        setBusy(false)
        refreshConversations()
      }
    }
  }

  const regenerate = () => {
    if (!convRef.current) return
    send('', { regen: true })
  }

  // ---- history actions -------------------------------------------------------
  const stopRunningAnswer = () => {
    runRef.current += 1
    abortRef.current?.abort()
    setBusy(false)
  }

  const startNewChat = () => {
    stopRunningAnswer()
    setConv(null)
    setMessages([])
    setError(null)
    setLoadingConv(false)
    setHistoryOpen(false)
    nearBottomRef.current = true
  }

  const openConversation = async (item) => {
    stopRunningAnswer()
    const runId = runRef.current
    setError(null)
    setLoadingConv(true)
    setHistoryOpen(false)
    setConv({ id: item.id, title: item.title })
    setMessages([])
    try {
      const list = await tutorService.getConversation(item.id)
      if (runRef.current !== runId) return
      setMessages(list.map((m) => ({ id: m.id, role: m.role, text: m.text, sources: m.sources || [], followups: m.followups || [] })))
      nearBottomRef.current = true
    } catch (err) {
      if (runRef.current !== runId) return
      setConv(null)
      setError({ text: "We couldn't open that conversation. Please try again.", canRetry: false })
    } finally {
      if (runRef.current === runId) setLoadingConv(false)
    }
  }

  const commitRename = async (id) => {
    const title = renameValue.trim()
    setRenamingId(null)
    if (!title) return
    try {
      const updated = await tutorService.renameConversation(id, title)
      setConvs((prev) => prev.map((c) => (c.id === id ? { ...c, title: updated?.title || title } : c)))
      setConv((prev) => (prev && prev.id === id ? { ...prev, title: updated?.title || title } : prev))
    } catch (err) {
      setHistoryError(tutorService.friendlyTutorError(err))
    }
  }

  const confirmDelete = async (id) => {
    setConfirmDeleteId(null)
    try {
      await tutorService.deleteConversation(id)
      setConvs((prev) => prev.filter((c) => c.id !== id))
      if (convRef.current?.id === id) startNewChat()
      setHistoryOpen(true)
    } catch (err) {
      setHistoryError(tutorService.friendlyTutorError(err))
    }
  }

  // ---- render ----------------------------------------------------------------
  const lastIndex = messages.length - 1
  const lastMessage = messages[lastIndex]
  const showThinking = busy && lastMessage?.streaming && !lastMessage.text
  const selectedMaterials = selectedIds.map((id) => materials.find((m) => m.id === id)).filter(Boolean)

  const headerButton =
    'bg-white/15 border border-white/25 text-white text-[12.5px] font-medium rounded-xl hover:bg-white/25 transition-colors duration-150 inline-flex items-center'

  return (
    <div style={{ width: '100%', height: '100%', padding: '24px', boxSizing: 'border-box', display: 'flex', justifyContent: 'center', backgroundColor: '#FAF7F0' }}>
      <div style={{ width: '100%', maxWidth: '760px', display: 'flex', flexDirection: 'column', height: '100%' }}>
        <PageHeader
          icon={Sparkles}
          title="AI Tutor"
          subtitle="Ask questions about your materials or any concept in the AR Lab."
          right={
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setHistoryOpen((open) => !open)}
                aria-expanded={historyOpen}
                className={headerButton}
                style={{ padding: '7px 12px', gap: '6px' }}
              >
                <History size={14} /> History
              </button>
              <button type="button" onClick={startNewChat} className={headerButton} style={{ padding: '7px 12px', gap: '6px' }}>
                <Plus size={14} /> New chat
              </button>
            </div>
          }
        />

        {historyOpen && (
          <div
            className="bg-white border border-cream-300 rounded-2xl shadow-soft"
            style={{ marginBottom: '12px', padding: '12px', maxHeight: '260px', display: 'flex', flexDirection: 'column', gap: '8px' }}
          >
            <div style={{ position: 'relative' }}>
              <Search size={14} className="text-espresso-500" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
              <input
                type="text"
                value={historyQuery}
                onChange={(e) => setHistoryQuery(e.target.value)}
                placeholder="Search conversations"
                aria-label="Search conversations"
                className="w-full bg-cream-50 border border-cream-300 rounded-xl text-[13px] text-espresso-900 outline-none focus:border-marigold-500"
                style={{ padding: '8px 12px 8px 32px', boxSizing: 'border-box' }}
              />
            </div>
            <div style={{ overflowY: 'auto', minHeight: 0 }}>
              {historyError && (
                <p className="text-red-700 text-[12.5px]" style={{ padding: '6px 4px' }}>
                  {historyError}
                </p>
              )}
              {historyLoading && convs.length === 0 && (
                <p className="text-espresso-500 text-[12.5px]" style={{ padding: '6px 4px' }}>
                  Loading conversations…
                </p>
              )}
              {!historyLoading && !historyError && convs.length === 0 && (
                <p className="text-espresso-500 text-[12.5px]" style={{ padding: '6px 4px' }}>
                  {historyQuery.trim() ? 'No matching conversations.' : 'No conversations yet. Ask your first question below.'}
                </p>
              )}
              {convs.map((c) => {
                const active = conv?.id === c.id
                return (
                  <div
                    key={c.id}
                    className={active ? 'bg-marigold-50 border border-marigold-200' : 'border border-transparent hover:bg-cream-100'}
                    style={{ display: 'flex', alignItems: 'center', gap: '8px', borderRadius: '10px', padding: '6px 8px' }}
                  >
                    {renamingId === c.id ? (
                      <>
                        <input
                          autoFocus
                          value={renameValue}
                          maxLength={80}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename(c.id)
                            if (e.key === 'Escape') setRenamingId(null)
                          }}
                          aria-label="Conversation title"
                          className="flex-1 bg-white border border-cream-300 rounded-lg text-[13px] text-espresso-900 outline-none focus:border-marigold-500"
                          style={{ padding: '5px 8px', minWidth: 0 }}
                        />
                        <button type="button" aria-label="Save title" onClick={() => commitRename(c.id)} className="text-marigold-700" style={{ padding: '4px' }}>
                          <Check size={15} />
                        </button>
                        <button type="button" aria-label="Cancel rename" onClick={() => setRenamingId(null)} className="text-espresso-500" style={{ padding: '4px' }}>
                          <X size={15} />
                        </button>
                      </>
                    ) : confirmDeleteId === c.id ? (
                      <>
                        <span className="flex-1 text-[12.5px] text-espresso-900">Delete this conversation?</span>
                        <button type="button" onClick={() => confirmDelete(c.id)} className="text-[12px] font-semibold text-red-700" style={{ padding: '4px 8px' }}>
                          Delete
                        </button>
                        <button type="button" onClick={() => setConfirmDeleteId(null)} className="text-[12px] text-espresso-600" style={{ padding: '4px 8px' }}>
                          Cancel
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => openConversation(c)}
                          className="flex-1 text-left"
                          style={{ minWidth: 0, background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                        >
                          <div className="text-[13px] font-medium text-espresso-900" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {c.title}
                          </div>
                          <div className="text-[11px] text-espresso-500">{formatWhen(c.updatedAt)}</div>
                        </button>
                        <button
                          type="button"
                          aria-label="Rename conversation"
                          onClick={() => {
                            setRenamingId(c.id)
                            setRenameValue(c.title)
                          }}
                          className="text-espresso-500 hover:text-espresso-900"
                          style={{ padding: '4px' }}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          aria-label="Delete conversation"
                          onClick={() => setConfirmDeleteId(c.id)}
                          className="text-espresso-500 hover:text-red-700"
                          style={{ padding: '4px' }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        <div
          ref={scrollRef}
          onScroll={onScroll}
          className="bg-marigold-50 rounded-2xl border-2 border-magenta-200 shadow-soft"
          style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '18px', boxSizing: 'border-box' }}
        >
          {loadingConv && (
            <p className="text-espresso-500 text-[13px]" style={{ textAlign: 'center', padding: '12px' }}>
              Loading conversation…
            </p>
          )}

          {!loadingConv && messages.length === 0 && (
            <div style={{ display: 'flex', justifyContent: 'flex-start', marginBottom: '12px' }}>
              <div
                className="bg-magenta-50 text-espresso-900 border border-magenta-100"
                style={{ maxWidth: '80%', borderRadius: '16px', padding: '10px 14px', fontSize: '13.5px', lineHeight: 1.5 }}
              >
                {getWelcomeText(context)}
              </div>
            </div>
          )}

          {messages.map((m, i) => {
            if (m.streaming && !m.text) return null // the "Thinking…" bubble below stands in until text arrives
            const isUser = m.role === 'user'
            const isLastAnswer = i === lastIndex && !isUser && !m.streaming && !busy
            return (
              <div key={m.id} style={{ display: 'flex', flexDirection: 'column', alignItems: isUser ? 'flex-end' : 'flex-start', marginBottom: '12px' }}>
                <div
                  className={
                    isUser
                      ? 'bg-gradient-to-r from-marigold-500 to-magenta-600 text-white'
                      : 'bg-magenta-50 text-espresso-900 border border-magenta-100'
                  }
                  style={{ maxWidth: '80%', borderRadius: '16px', padding: '10px 14px', fontSize: '13.5px', lineHeight: 1.5, overflowWrap: 'anywhere' }}
                >
                  {isUser ? <span style={{ whiteSpace: 'pre-wrap' }}>{m.text}</span> : <MarkdownText text={m.text} />}
                </div>

                {!isUser && !m.streaming && m.sources?.length > 0 && (
                  <div
                    className="bg-white border border-cream-300 text-espresso-600"
                    style={{ maxWidth: '80%', marginTop: '6px', borderRadius: '12px', padding: '6px 10px', fontSize: '12px', lineHeight: 1.5 }}
                  >
                    <span className="font-semibold text-espresso-900">From your materials</span>
                    {m.sources.map((s) => (
                      <div key={`${s.name}-${(s.pages || []).join('-')}`} style={{ display: 'flex', gap: '6px', alignItems: 'flex-start', marginTop: '2px' }}>
                        <FileText size={12} className="text-marigold-600" style={{ marginTop: '3px', flexShrink: 0 }} />
                        <span style={{ overflowWrap: 'anywhere' }}>{sourceLabel(s)}</span>
                      </div>
                    ))}
                  </div>
                )}

                {isLastAnswer && (
                  <button
                    type="button"
                    onClick={regenerate}
                    className={`${smallBtn} text-espresso-600 border-cream-300 bg-white hover:bg-cream-100`}
                    style={{ marginTop: '6px', padding: '4px 10px', gap: '5px' }}
                  >
                    <RefreshCw size={11} /> Regenerate
                  </button>
                )}

                {isLastAnswer && m.followups?.length > 0 && (
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px', maxWidth: '90%' }}>
                    {m.followups.map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => send(f)}
                        className="text-[12px] font-medium text-marigold-800 bg-marigold-50 border border-marigold-200 rounded-full hover:bg-marigold-100 hover:border-marigold-300 transition-colors duration-150 text-left"
                        style={{ padding: '6px 12px' }}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          })}

          {showThinking && (
            <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
              <div className="bg-cream-200 text-espresso-500" style={{ borderRadius: '16px', padding: '10px 14px', fontSize: '13px' }}>
                Thinking…
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="bg-red-50 text-red-700 border border-red-200"
              style={{ borderRadius: '12px', padding: '8px 12px', fontSize: '13px', display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}
            >
              <span>{error.text}</span>
              {error.canRetry && retryRef.current && (
                <button type="button" onClick={() => retryRef.current?.()} className="font-semibold underline">
                  Try again
                </button>
              )}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', margin: '12px 0' }}>
          {suggestedPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => send(prompt)}
              disabled={busy || loadingConv}
              className="text-[12px] font-medium text-marigold-800 bg-marigold-50 border border-marigold-200 rounded-full hover:bg-marigold-100 hover:border-marigold-300 transition-colors duration-150 disabled:opacity-50 disabled:pointer-events-none"
              style={{ padding: '6px 12px' }}
            >
              <Sparkles size={11} className="inline-block mr-1 -mt-0.5 text-marigold-600" />
              {prompt}
            </button>
          ))}
        </div>

        {pickerOpen && (
          <div className="bg-white border border-cream-300 rounded-2xl shadow-soft" style={{ marginBottom: '8px', padding: '12px', maxHeight: '220px', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
              <span className="text-[13px] font-semibold text-espresso-900">Ask about your materials</span>
              <button type="button" aria-label="Close materials" onClick={() => setPickerOpen(false)} className="text-espresso-500" style={{ padding: '2px' }}>
                <X size={15} />
              </button>
            </div>
            {materialsLoading && <p className="text-espresso-500 text-[12.5px]">Loading your materials…</p>}
            {materialsError && (
              <p className="text-red-700 text-[12.5px]">
                {materialsError}{' '}
                <button type="button" className="underline font-medium" onClick={() => loadMaterials()}>
                  Retry
                </button>
              </p>
            )}
            {!materialsLoading && !materialsError && materials.length === 0 && (
              <p className="text-espresso-500 text-[12.5px]">
                You haven't uploaded any materials yet. Add files in{' '}
                <Link to="/materials" className="underline font-medium text-marigold-800">
                  My Materials
                </Link>{' '}
                and they'll show up here.
              </p>
            )}
            {(() => {
              const row = (m) => {
                const state = materialState(m)
                const checked = selectedIds.includes(m.id)
                return (
                  <label
                    key={m.id}
                    className={state.ready ? 'hover:bg-cream-100' : ''}
                    style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 6px', minHeight: '40px', borderRadius: '8px', cursor: state.ready ? 'pointer' : 'not-allowed', opacity: state.ready ? 1 : 0.65 }}
                  >
                    <input type={m.category === 'company_jd' ? 'radio' : 'checkbox'} checked={checked} disabled={!state.ready} onChange={() => toggleMaterial(m.id)} onClick={() => checked && m.category === 'company_jd' && toggleMaterial(m.id)} />
                    <span className="text-[13px] text-espresso-900" style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {materialLabel(m)}
                    </span>
                    {!state.ready && <span className="text-[11.5px] text-espresso-500" style={{ flexShrink: 0 }}>{state.label}</span>}
                  </label>
                )
              }
              const study = materials.filter((m) => m.category !== 'company_jd')
              const jds = materials.filter((m) => m.category === 'company_jd')
              return (
                <>
                  {study.map(row)}
                  {jds.length > 0 && (
                    <>
                      <div className="text-[11.5px] font-semibold uppercase tracking-wide text-espresso-500" style={{ margin: '8px 6px 2px' }}>Company JDs (one at a time)</div>
                      {jds.map(row)}
                    </>
                  )}
                </>
              )
            })()}
          </div>
        )}

        {selectedMaterials.length > 0 && (
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '8px', alignItems: 'center' }}>
            <span className="text-[12px] text-espresso-600">Answering from:</span>
            {selectedMaterials.map((m) => (
              <span
                key={m.id}
                className="bg-marigold-50 border border-marigold-200 text-marigold-800 rounded-full text-[12px]"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '3px 6px 3px 10px', maxWidth: '100%' }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '220px' }}>{materialLabel(m)}</span>
                <button type="button" aria-label={`Remove ${materialLabel(m)}`} onClick={() => toggleMaterial(m.id)} style={{ display: 'flex' }}>
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault()
            send(input)
          }}
          style={{ display: 'flex', gap: '8px' }}
        >
          <button
            type="button"
            onClick={() => setPickerOpen((open) => !open)}
            aria-label="Choose materials to ask about"
            aria-expanded={pickerOpen}
            className={`${pickerOpen || selectedIds.length ? 'bg-marigold-100 border-marigold-300 text-marigold-800' : 'bg-white border-cream-300 text-espresso-600'} border rounded-2xl flex items-center justify-center flex-shrink-0 hover:bg-marigold-50`}
            style={{ width: '46px', height: '46px' }}
          >
            <Paperclip size={18} />
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask your tutor anything…"
            className="flex-1 bg-white border border-cream-300 rounded-2xl text-[14px] text-espresso-900 outline-none focus:border-marigold-500 transition-colors duration-150"
            style={{ padding: '12px 16px', boxSizing: 'border-box' }}
          />
          <button
            type="submit"
            disabled={!input.trim() || busy || loadingConv}
            aria-label="Send message"
            className="bg-gradient-to-r from-marigold-500 to-magenta-600 text-white rounded-2xl flex items-center justify-center disabled:opacity-50 disabled:pointer-events-none flex-shrink-0"
            style={{ width: '46px', height: '46px' }}
          >
            <Send size={18} />
          </button>
        </form>
      </div>
    </div>
  )
}

export default AITutor

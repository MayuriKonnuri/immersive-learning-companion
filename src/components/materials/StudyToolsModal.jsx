import React, { useCallback, useEffect, useRef, useState } from 'react'
import { X, Sparkles, RefreshCw, Copy, Download, Pencil, Trash2, Check, ArrowLeft, FileText } from 'lucide-react'
import MarkdownText from '../tutor/MarkdownText'
import * as studyService from '../../services/studyService'

const TOOL_EMOJI = { summary: '✨', trick: '🧠', revision: '⚡', notes: '📝', exam: '🎯', jd_skills: '📋', jd_plan: '🗓️' }

const sourceLabel = (s) => {
  const pages = Array.isArray(s.pages) ? s.pages : []
  const unit = s.unit || 'Page'
  return pages.length ? `${s.name} (${unit}${pages.length > 1 ? 's' : ''} ${pages.join(', ')})` : s.name
}

/**
 * StudyToolsModal
 * ----------------
 * The "Study" action on a My Materials card. Same overlay + centered-panel pattern as
 * MaterialPreviewModal. Builds Summary / Short Trick / Quick Revision / Structured Notes /
 * Exam-Focused Points from THIS material (via the AI Tutor's RAG index) and keeps the saved
 * resources for this material in a list underneath.
 *
 * Company JDs reuse the same modal: scope="jd" adds the placement tools (Skills & Eligibility, Preparation Plan),
 * `initialTool` preselects one, and `autoRun` creates (or re-opens the saved) resource straight away.
 */
export const StudyToolsModal = ({ material, onClose, scope, initialTool, autoRun = false }) => {
  const isJd = scope === 'jd'
  const [tools, setTools] = useState([])
  const [tool, setTool] = useState(initialTool || (isJd ? 'jd_skills' : 'summary'))
  const [topic, setTopic] = useState('')
  const [saved, setSaved] = useState([])
  const [listLoading, setListLoading] = useState(true)
  const [open, setOpen] = useState(null) // the artifact being read
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [renaming, setRenaming] = useState(false)
  const [renameValue, setRenameValue] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [copied, setCopied] = useState(false)
  const aliveRef = useRef(true)

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const loadSaved = useCallback(async () => {
    try {
      const list = await studyService.listArtifacts(material.id)
      if (aliveRef.current) setSaved(list)
    } catch (err) {
      if (aliveRef.current) setError(studyService.friendlyTutorError(err))
    } finally {
      if (aliveRef.current) setListLoading(false)
    }
  }, [material.id])

  useEffect(() => {
    studyService
      .listTools(scope)
      .then((list) => aliveRef.current && setTools(list))
      .catch((err) => aliveRef.current && setError(studyService.friendlyTutorError(err)))
    loadSaved()
  }, [loadSaved])

  const create = async ({ regen = false, forTool = tool, forTopic = topic } = {}) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const artifact = await studyService.generate({ tool: forTool, topic: forTopic, docIds: [material.id], regen })
      if (!aliveRef.current) return
      setOpen(artifact)
      setRenaming(false)
      loadSaved()
    } catch (err) {
      if (aliveRef.current) setError(studyService.friendlyTutorError(err))
    } finally {
      if (aliveRef.current) setBusy(false)
    }
  }

  // One-shot: opened from a JD action button -> build (or re-open the saved) resource immediately.
  const autoRan = useRef(false)
  useEffect(() => {
    if (!autoRun || autoRan.current) return
    autoRan.current = true
    create({ forTool: initialTool || tool })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const commitRename = async () => {
    const title = renameValue.trim()
    setRenaming(false)
    if (!title || !open || title === open.title) return
    try {
      const updated = await studyService.renameArtifact(open.id, title)
      setOpen((cur) => (cur ? { ...cur, title: updated.title } : cur))
      loadSaved()
    } catch (err) {
      setError(studyService.friendlyTutorError(err))
    }
  }

  const remove = async (id) => {
    setConfirmDeleteId(null)
    try {
      await studyService.deleteArtifact(id)
      if (open?.id === id) setOpen(null)
      loadSaved()
    } catch (err) {
      setError(studyService.friendlyTutorError(err))
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(open.content)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setError("Couldn't copy to the clipboard.")
    }
  }

  const download = () => {
    const link = document.createElement('a')
    const url = URL.createObjectURL(new Blob([open.content], { type: 'text/markdown' }))
    link.href = url
    link.download = `${open.title.replace(/[^\w]+/g, '_')}.md`
    link.click()
    URL.revokeObjectURL(url)
  }

  const actionBtn = 'text-[12px] font-medium rounded-full border border-cream-300 bg-white text-espresso-600 hover:bg-cream-100 transition-colors duration-150 inline-flex items-center disabled:opacity-50 disabled:pointer-events-none'

  return (
    <>
      <div onClick={onClose} aria-hidden="true" className="fixed inset-0 bg-black/50" style={{ zIndex: 50 }} />
      <div
        className="fixed inset-0 flex items-center justify-center"
        style={{ zIndex: 60, padding: '20px', boxSizing: 'border-box', pointerEvents: 'none' }}
        role="dialog"
        aria-modal="true"
        aria-label={`${isJd ? 'Placement preparation' : 'Study tools'} for ${material.name}`}
      >
        <div
          className="bg-cream-50 rounded-2xl shadow-card-hover border border-cream-300 flex flex-col"
          style={{ width: '100%', maxWidth: '680px', maxHeight: '88vh', pointerEvents: 'auto', overflow: 'hidden' }}
        >
          <div className="flex items-center gap-3 border-b border-cream-300" style={{ padding: '14px 18px' }}>
            <div className="bg-gradient-to-br from-marigold-400 to-magenta-600 rounded-xl flex items-center justify-center text-white flex-shrink-0" style={{ width: '34px', height: '34px' }}>
              <Sparkles size={16} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="font-bold text-[14px] text-espresso-900">{isJd ? 'Placement preparation' : 'Study tools'}</div>
              <div className="text-[12px] text-espresso-500 truncate">{isJd && material.company ? `${material.company} · ${material.role}` : material.name}</div>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="text-espresso-500 hover:text-espresso-900" style={{ padding: '4px' }}>
              <X size={18} />
            </button>
          </div>

          <div style={{ overflowY: 'auto', padding: '16px 18px' }}>
            {error && (
              <div role="alert" className="bg-red-50 text-red-700 border border-red-200 text-[12.5px]" style={{ borderRadius: '12px', padding: '8px 12px', marginBottom: '12px' }}>
                {error}
              </div>
            )}

            {open ? (
              <div>
                <button type="button" onClick={() => setOpen(null)} className="flex items-center gap-1.5 text-[12.5px] font-medium text-espresso-500 hover:text-espresso-900" style={{ marginBottom: '10px' }}>
                  <ArrowLeft size={14} /> Back to {isJd ? 'placement tools' : 'study tools'}
                </button>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                  {renaming ? (
                    <>
                      <input
                        autoFocus
                        value={renameValue}
                        maxLength={90}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitRename()
                          if (e.key === 'Escape') setRenaming(false)
                        }}
                        aria-label="Resource title"
                        className="flex-1 bg-white border border-cream-300 rounded-lg text-[14px] text-espresso-900 outline-none focus:border-marigold-500"
                        style={{ padding: '6px 10px', minWidth: 0 }}
                      />
                      <button type="button" aria-label="Save title" onClick={commitRename} className="text-marigold-700"><Check size={16} /></button>
                    </>
                  ) : (
                    <>
                      <h3 className="font-bold text-espresso-900" style={{ fontSize: '15px', flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{open.title}</h3>
                      <button
                        type="button"
                        aria-label="Rename resource"
                        onClick={() => {
                          setRenameValue(open.title)
                          setRenaming(true)
                        }}
                        className="text-espresso-500 hover:text-espresso-900"
                      >
                        <Pencil size={14} />
                      </button>
                    </>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '12px' }}>
                  <button type="button" onClick={copy} className={actionBtn} style={{ padding: '4px 10px', gap: '5px' }}>
                    <Copy size={12} /> {copied ? 'Copied' : 'Copy'}
                  </button>
                  <button type="button" onClick={download} className={actionBtn} style={{ padding: '4px 10px', gap: '5px' }}>
                    <Download size={12} /> Download
                  </button>
                  <button type="button" onClick={() => create({ regen: true, forTool: open.tool, forTopic: open.topic })} disabled={busy} className={actionBtn} style={{ padding: '4px 10px', gap: '5px' }}>
                    <RefreshCw size={12} className={busy ? 'animate-spin' : ''} /> {busy ? 'Regenerating…' : 'Regenerate'}
                  </button>
                </div>

                <div className="bg-white border border-cream-300 text-espresso-900 text-[13.5px]" style={{ borderRadius: '14px', padding: '14px 16px', lineHeight: 1.55, overflowWrap: 'anywhere' }}>
                  <MarkdownText text={open.content} />
                </div>

                {open.sources?.length > 0 && (
                  <div className="text-[12px] text-espresso-600" style={{ marginTop: '10px', display: 'flex', gap: '6px', alignItems: 'flex-start' }}>
                    <FileText size={13} className="text-marigold-600" style={{ marginTop: '2px', flexShrink: 0 }} />
                    <span>Based on: {open.sources.map(sourceLabel).join('; ')}</span>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="text-[12.5px] font-semibold text-espresso-900" style={{ marginBottom: '8px' }}>What do you want to create?</div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
                  {tools.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTool(t.id)}
                      aria-pressed={tool === t.id}
                      className={`text-[12.5px] font-medium rounded-full border transition-colors duration-150 ${
                        tool === t.id ? 'bg-marigold-100 border-marigold-400 text-marigold-900' : 'bg-white border-cream-300 text-espresso-600 hover:bg-cream-100'
                      }`}
                      style={{ padding: '6px 12px' }}
                    >
                      {TOOL_EMOJI[t.id] || '•'} {t.label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={topic}
                  maxLength={120}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder={isJd ? 'Focus on a skill (optional), e.g. SQL' : 'Focus on a topic (optional), e.g. Chapter 3'}
                  aria-label="Topic (optional)"
                  className="w-full bg-white border border-cream-300 rounded-xl text-[13px] text-espresso-900 outline-none focus:border-marigold-500"
                  style={{ padding: '9px 12px', boxSizing: 'border-box', marginBottom: '12px' }}
                />
                <button
                  type="button"
                  onClick={() => create()}
                  disabled={busy || tools.length === 0}
                  className="bg-gradient-to-r from-marigold-500 to-magenta-600 text-white font-semibold rounded-2xl disabled:opacity-60 disabled:pointer-events-none"
                  style={{ padding: '9px 18px', fontSize: '13px' }}
                >
                  {busy ? 'Creating…' : `Create ${tools.find((t) => t.id === tool)?.label || ''}`}
                </button>

                <div className="text-[12.5px] font-semibold text-espresso-900" style={{ margin: '22px 0 8px' }}>Saved for this material</div>
                {listLoading ? (
                  <p className="text-[12.5px] text-espresso-500">Loading…</p>
                ) : saved.length === 0 ? (
                  <p className="text-[12.5px] text-espresso-500">Resources you create are saved here.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {saved.map((a) => (
                      <div key={a.id} className="bg-white border border-cream-300" style={{ display: 'flex', alignItems: 'center', gap: '8px', borderRadius: '12px', padding: '8px 12px' }}>
                        {confirmDeleteId === a.id ? (
                          <>
                            <span className="flex-1 text-[12.5px] text-espresso-900">Delete this resource?</span>
                            <button type="button" onClick={() => remove(a.id)} className="text-[12px] font-semibold text-red-700">Delete</button>
                            <button type="button" onClick={() => setConfirmDeleteId(null)} className="text-[12px] text-espresso-600">Cancel</button>
                          </>
                        ) : (
                          <>
                            <button type="button" onClick={() => setOpen(a)} className="flex-1 text-left" style={{ minWidth: 0, background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
                              <div className="text-[13px] font-medium text-espresso-900 truncate">{TOOL_EMOJI[a.tool] || ''} {a.title}</div>
                              <div className="text-[11px] text-espresso-500">{new Date(a.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</div>
                            </button>
                            <button type="button" aria-label={`Delete ${a.title}`} onClick={() => setConfirmDeleteId(a.id)} className="text-espresso-400 hover:text-red-700">
                              <Trash2 size={14} />
                            </button>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </>
  )
}

export default StudyToolsModal

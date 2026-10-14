import React, { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Upload, Briefcase, Search, Sparkles, ClipboardList, CalendarDays, MessageCircle, ListChecks, Eye, Trash2, Pencil, RefreshCw, AlertCircle, X } from 'lucide-react'
import { describeMaterialStatus } from '../../utils/materialStatus'
import { ALLOWED_FILE_EXTENSIONS } from '../../utils/fileValidation'
import { useIsMobile } from '../../hooks/useMediaQuery'
import { newestFirst } from '../../utils/recency'

const MAX_LABEL = 120
const field = 'w-full bg-white border border-cream-300 rounded-xl text-[13.5px] text-espresso-900 outline-none focus:border-marigold-500'
const primaryBtn = 'bg-gradient-to-r from-marigold-500 to-magenta-600 text-white font-semibold rounded-2xl disabled:opacity-60 disabled:pointer-events-none'
const pillBtn = 'inline-flex items-center gap-1.5 rounded-full font-semibold transition-colors duration-150 disabled:opacity-50 disabled:pointer-events-none'

/**
 * CompanyJdPanel
 * ---------------
 * The "Company JDs" category of My Materials. It does NOT have its own upload system: a job description is an
 * ordinary material (same GridFS file, same extraction + AI indexing, same processing status) that is filed with a
 * company name and a role. Everything here goes through MaterialsContext, which uses the existing materials API.
 *
 * Selecting a JD reveals the placement-preparation actions. Each one reuses an existing AI feature with that single
 * document as its context: Study Tools (skills & eligibility, preparation plan, revision), AI Practice, AI Tutor.
 */
export const CompanyJdPanel = ({ jds, studyMaterials, isUploading, addFiles, updateDetails, removeMaterial, retryIndexing, onOpen, onStudy }) => {
  const navigate = useNavigate()
  const isMobile = useIsMobile()
  const [showAll, setShowAll] = useState(false) // independent of the Study Materials list
  const inputRef = useRef(null)
  const [company, setCompany] = useState('')
  const [role, setRole] = useState('')
  const [file, setFile] = useState(null)
  const [formError, setFormError] = useState(null)
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [editing, setEditing] = useState(null) // { id, company, role, fromStudy }
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const sorted = newestFirst(jds)
    if (!q) return sorted
    return sorted.filter((m) => `${m.company} ${m.role} ${m.name}`.toLowerCase().includes(q))
  }, [jds, query])

  // Mobile preview: only the newest JD until "View all". Searching or having a JD selected always searches/keeps the full collection.
  const searching = query.trim().length > 0
  const collapsed = isMobile && !showAll && !searching
  const visible = collapsed ? filtered.slice(0, 1) : filtered

  const selected = jds.find((m) => m.id === selectedId) || null
  const selectedStatus = selected ? describeMaterialStatus(selected) : null

  const upload = async (e) => {
    e.preventDefault()
    if (isUploading) return
    if (!company.trim() || !role.trim()) return setFormError('Enter the company name and the job role.')
    if (!file) return setFormError('Choose the job description file.')
    setFormError(null)
    const ok = await addFiles([file], { category: 'company_jd', company: company.trim(), role: role.trim() })
    if (ok) {
      setCompany('')
      setRole('')
      setFile(null)
    }
  }

  const saveEdit = async () => {
    if (!editing) return
    if (!editing.company.trim() || !editing.role.trim()) return setFormError('Enter the company name and the job role.')
    setFormError(null)
    const ok = await updateDetails(editing.id, { category: 'company_jd', company: editing.company.trim(), role: editing.role.trim() })
    if (ok) {
      setSelectedId(editing.id)
      setEditing(null)
    }
  }

  const remove = async (id) => {
    setConfirmDeleteId(null)
    const ok = await removeMaterial(id)
    if (ok && selectedId === id) setSelectedId(null)
  }

  const jdInfo = (m) => ({ id: m.id, company: m.company, role: m.role, name: m.name })

  return (
    <div>
      {/* Add a job description */}
      <form onSubmit={upload} className="bg-magenta-50 rounded-2xl border border-magenta-200" style={{ padding: '18px', marginBottom: '18px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
          <Briefcase size={16} className="text-magenta-700" />
          <h3 className="font-bold text-espresso-900" style={{ fontSize: '15px' }}>Add a job description</h3>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px', marginBottom: '10px' }}>
          <input className={field} style={{ padding: '10px 12px', minHeight: '44px', boxSizing: 'border-box' }} value={company} maxLength={MAX_LABEL} onChange={(e) => setCompany(e.target.value)} placeholder="Company name, e.g. Infosys" aria-label="Company name" />
          <input className={field} style={{ padding: '10px 12px', minHeight: '44px', boxSizing: 'border-box' }} value={role} maxLength={MAX_LABEL} onChange={(e) => setRole(e.target.value)} placeholder="Job role, e.g. Systems Engineer" aria-label="Job role" />
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <input ref={inputRef} type="file" accept={ALLOWED_FILE_EXTENSIONS.map((ext) => `.${ext}`).join(',')} className="hidden" onChange={(e) => { setFile(e.target.files?.[0] || null); e.target.value = '' }} />
          <button type="button" onClick={() => inputRef.current?.click()} className={`${pillBtn} bg-white border border-cream-300 text-espresso-700 hover:bg-cream-100`} style={{ padding: '10px 14px', fontSize: '12.5px', minHeight: '44px' }}>
            <Upload size={14} /> {file ? 'Change file' : 'Choose file'}
          </button>
          <span className="text-[12px] text-espresso-600" style={{ flex: '1 1 140px', minWidth: 0, overflowWrap: 'anywhere' }}>{file ? file.name : 'PDF, DOCX or image of the job description'}</span>
          <button type="submit" disabled={isUploading} className={primaryBtn} style={{ padding: '10px 20px', fontSize: '13px', minHeight: '44px' }}>{isUploading ? 'Uploading…' : 'Add JD'}</button>
        </div>
        {formError && <p role="alert" className="text-[12.5px] font-medium text-magenta-800" style={{ marginTop: '10px' }}>{formError}</p>}
      </form>

      {/* Search */}
      {jds.length > 0 && (
        <div style={{ position: 'relative', marginBottom: '14px' }}>
          <Search size={15} className="text-espresso-400" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
          <input className={field} style={{ padding: '10px 12px 10px 34px', minHeight: '44px', boxSizing: 'border-box' }} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by company or role" aria-label="Search job descriptions by company or role" />
        </div>
      )}

      {/* Saved JDs */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {jds.length === 0 && <p className="text-sm text-espresso-500" style={{ textAlign: 'center', padding: '20px 0' }}>No job descriptions saved yet. Add one above to start preparing for that company.</p>}
        {jds.length > 0 && filtered.length === 0 && <p className="text-sm text-espresso-500" style={{ textAlign: 'center', padding: '20px 0' }}>No job description matches “{query}”.</p>}
        {visible.map((m) => {
          const status = describeMaterialStatus(m)
          const isSel = m.id === selectedId
          return (
            <div key={m.id} className={`rounded-2xl border shadow-soft transition-colors duration-150 ${isSel ? 'bg-marigold-50 border-marigold-400' : 'bg-white border-cream-300 hover:border-marigold-300'}`} style={{ padding: '14px 16px', boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <button type="button" onClick={() => setSelectedId(isSel ? null : m.id)} aria-pressed={isSel} aria-label={`${isSel ? 'Deselect' : 'Select'} ${m.company} ${m.role}`} className="text-left" style={{ flex: 1, minWidth: 0, background: 'none', border: 'none', padding: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <span className="bg-gradient-to-br from-magenta-500 to-marigold-500 rounded-xl flex items-center justify-center text-white flex-shrink-0" style={{ width: '38px', height: '38px' }}><Briefcase size={17} /></span>
                  <span style={{ minWidth: 0 }}>
                    <span className="block font-bold text-[14px] text-espresso-900" style={{ overflowWrap: 'anywhere' }}>{m.company}</span>
                    <span className="block text-[12.5px] text-espresso-700" style={{ overflowWrap: 'anywhere' }}>{m.role}</span>
                    <span className="block text-[11px] text-espresso-500 truncate">{m.name} · {m.size} · Added {m.addedAt}</span>
                  </span>
                </button>
                <span className={`rounded-full font-semibold flex-shrink-0 ${status.ready ? 'bg-emerald-100 text-emerald-800' : 'bg-cream-200 text-espresso-600'}`} style={{ fontSize: '10.5px', padding: '3px 9px' }}>{status.ready ? 'Ready' : status.label}</span>
              </div>

              {isSel && (
                <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid #efe8d8' }}>
                  {!status.ready && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '10px' }}>
                      <p className="text-[12.5px] text-espresso-600" style={{ flex: '1 1 200px' }}>{status.label}. The preparation tools unlock once the file is ready.</p>
                      {status.canRetry && (
                        <button type="button" onClick={() => retryIndexing(m.id)} className={`${pillBtn} bg-cream-200 text-espresso-700 hover:bg-cream-300`} style={{ padding: '8px 14px', fontSize: '12px', minHeight: '40px' }}><RefreshCw size={13} /> Prepare for AI</button>
                      )}
                    </div>
                  )}
                  <div className="text-[11.5px] font-semibold uppercase tracking-wide text-espresso-500" style={{ marginBottom: '8px' }}>Prepare for this job</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '8px', marginBottom: '12px' }}>
                    <button type="button" disabled={!status.ready} onClick={() => onStudy(m, 'jd_skills')} className={`${pillBtn} bg-marigold-100 text-marigold-900 hover:bg-marigold-200 justify-center`} style={{ padding: '10px 12px', fontSize: '12.5px', minHeight: '44px' }}><ClipboardList size={14} /> Skills &amp; eligibility</button>
                    <button type="button" disabled={!status.ready} onClick={() => onStudy(m, 'jd_plan')} className={`${pillBtn} bg-marigold-100 text-marigold-900 hover:bg-marigold-200 justify-center`} style={{ padding: '10px 12px', fontSize: '12.5px', minHeight: '44px' }}><CalendarDays size={14} /> Preparation plan</button>
                    <button type="button" disabled={!status.ready} onClick={() => onStudy(m, 'revision')} className={`${pillBtn} bg-marigold-100 text-marigold-900 hover:bg-marigold-200 justify-center`} style={{ padding: '10px 12px', fontSize: '12.5px', minHeight: '44px' }}><Sparkles size={14} /> Revision material</button>
                    <button type="button" disabled={!status.ready} onClick={() => navigate('/quizzes', { state: { practice: { jd: jdInfo(m) } } })} className={`${pillBtn} bg-magenta-100 text-magenta-800 hover:bg-magenta-200 justify-center`} style={{ padding: '10px 12px', fontSize: '12.5px', minHeight: '44px' }}><ListChecks size={14} /> Practice questions</button>
                    <button type="button" disabled={!status.ready} onClick={() => navigate('/ai-tutor', { state: { jd: jdInfo(m) } })} className={`${pillBtn} bg-magenta-100 text-magenta-800 hover:bg-magenta-200 justify-center`} style={{ padding: '10px 12px', fontSize: '12.5px', minHeight: '44px' }}><MessageCircle size={14} /> Ask AI Tutor</button>
                  </div>

                  {editing && editing.id === m.id ? (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px' }}>
                      <input className={field} style={{ padding: '9px 12px', minHeight: '42px', boxSizing: 'border-box' }} value={editing.company} maxLength={MAX_LABEL} onChange={(e) => setEditing({ ...editing, company: e.target.value })} aria-label="Company name" />
                      <input className={field} style={{ padding: '9px 12px', minHeight: '42px', boxSizing: 'border-box' }} value={editing.role} maxLength={MAX_LABEL} onChange={(e) => setEditing({ ...editing, role: e.target.value })} aria-label="Job role" />
                      <div style={{ display: 'flex', gap: '8px', gridColumn: '1 / -1', flexWrap: 'wrap' }}>
                        <button type="button" onClick={saveEdit} className={primaryBtn} style={{ padding: '8px 16px', fontSize: '12.5px', minHeight: '40px' }}>Save</button>
                        <button type="button" onClick={() => { setEditing(null); setFormError(null) }} className={`${pillBtn} bg-white border border-cream-300 text-espresso-700`} style={{ padding: '8px 14px', fontSize: '12.5px', minHeight: '40px' }}><X size={13} /> Cancel</button>
                        <button type="button" onClick={async () => { if (await updateDetails(m.id, { category: 'study' })) { setEditing(null); setSelectedId(null) } }} className="text-[12px] font-medium text-espresso-500 underline" style={{ marginLeft: 'auto', minHeight: '40px' }}>Move to Study Materials</button>
                      </div>
                    </div>
                  ) : confirmDeleteId === m.id ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      <span className="text-[12.5px] text-espresso-900" style={{ flex: '1 1 200px' }}>Delete this job description and everything made from it?</span>
                      <button type="button" onClick={() => remove(m.id)} className="text-[12.5px] font-semibold text-red-700" style={{ minHeight: '40px', padding: '0 8px' }}>Delete</button>
                      <button type="button" onClick={() => setConfirmDeleteId(null)} className="text-[12.5px] text-espresso-600" style={{ minHeight: '40px', padding: '0 8px' }}>Cancel</button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <button type="button" onClick={() => onOpen(m)} className={`${pillBtn} bg-magenta-50 text-magenta-700 hover:bg-magenta-100`} style={{ padding: '8px 14px', fontSize: '12px', minHeight: '40px' }}><Eye size={13} /> Open file</button>
                      <button type="button" onClick={() => { setFormError(null); setEditing({ id: m.id, company: m.company, role: m.role }) }} className={`${pillBtn} bg-cream-200 text-espresso-700 hover:bg-cream-300`} style={{ padding: '8px 14px', fontSize: '12px', minHeight: '40px' }}><Pencil size={13} /> Edit details</button>
                      <button type="button" onClick={() => setConfirmDeleteId(m.id)} aria-label={`Delete ${m.company} ${m.role}`} className={`${pillBtn} bg-cream-200 text-espresso-600 hover:text-red-700`} style={{ padding: '8px 14px', fontSize: '12px', minHeight: '40px' }}><Trash2 size={13} /> Delete</button>
                    </div>
                  )}
                  {formError && editing && <p role="alert" className="text-[12.5px] font-medium text-magenta-800" style={{ marginTop: '8px' }}>{formError}</p>}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {isMobile && !searching && filtered.length > 1 && (
        <button
          type="button"
          onClick={() => {
            const next = !showAll
            setShowAll(next)
            if (!next && selectedId && selectedId !== filtered[0].id) setSelectedId(null) // don't keep a now-hidden JD selected
          }}
          aria-expanded={showAll}
          className="w-full text-[13px] font-semibold text-magenta-700 bg-magenta-50 border border-magenta-200 rounded-2xl hover:bg-magenta-100 transition-colors duration-150"
          style={{ marginTop: '10px', minHeight: '44px' }}
        >
          {showAll ? 'Show less' : `View all company JDs (${filtered.length})`}
        </button>
      )}

      {/* Existing study files that are really job descriptions can be filed here without re-uploading. */}
      {studyMaterials.length > 0 && (
        <details style={{ marginTop: '22px' }}>
          <summary className="text-[12.5px] text-espresso-600" style={{ cursor: 'pointer', minHeight: '32px' }}>Already uploaded a job description as a study file?</summary>
          <div style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {studyMaterials.slice(0, 20).map((m) => (
              <div key={m.id} className="bg-white border border-cream-300 rounded-xl" style={{ padding: '8px 12px' }}>
                {editing && editing.id === m.id ? (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '8px' }}>
                    <input className={field} style={{ padding: '8px 10px', minHeight: '40px', boxSizing: 'border-box' }} value={editing.company} maxLength={MAX_LABEL} onChange={(e) => setEditing({ ...editing, company: e.target.value })} placeholder="Company name" aria-label="Company name" />
                    <input className={field} style={{ padding: '8px 10px', minHeight: '40px', boxSizing: 'border-box' }} value={editing.role} maxLength={MAX_LABEL} onChange={(e) => setEditing({ ...editing, role: e.target.value })} placeholder="Job role" aria-label="Job role" />
                    <div style={{ display: 'flex', gap: '8px', gridColumn: '1 / -1' }}>
                      <button type="button" onClick={saveEdit} className={primaryBtn} style={{ padding: '8px 16px', fontSize: '12.5px', minHeight: '40px' }}>Move to Company JDs</button>
                      <button type="button" onClick={() => { setEditing(null); setFormError(null) }} className="text-[12.5px] text-espresso-600" style={{ minHeight: '40px', padding: '0 8px' }}>Cancel</button>
                    </div>
                    {formError && <p role="alert" className="text-[12.5px] font-medium text-magenta-800" style={{ gridColumn: '1 / -1' }}>{formError}</p>}
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span className="text-[13px] text-espresso-900 truncate" style={{ flex: 1, minWidth: 0 }}>{m.name}</span>
                    <button type="button" onClick={() => { setFormError(null); setEditing({ id: m.id, company: '', role: '', fromStudy: true }) }} className="text-[12px] font-semibold text-magenta-700 hover:text-magenta-800" style={{ minHeight: '40px', padding: '0 4px', flexShrink: 0 }}>Mark as JD</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}

export default CompanyJdPanel

import React, { useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Upload, FileText, AlertCircle, BookOpen, Briefcase } from 'lucide-react'
import PageHeader from '../components/layout/PageHeader'
import MaterialCard from '../components/materials/MaterialCard'
import MaterialPreviewModal from '../components/materials/MaterialPreviewModal'
import StudyToolsModal from '../components/materials/StudyToolsModal'
import CompanyJdPanel from '../components/materials/CompanyJdPanel'
import { useIsMobile } from '../hooks/useMediaQuery'
import { newestFirst } from '../utils/recency'
import { useMaterials } from '../context/MaterialsContext'
import { ALLOWED_FILE_EXTENSIONS } from '../utils/fileValidation'

/**
 * Materials
 * ----------
 * Uploads go to the backend (MongoDB GridFS) through MaterialsContext, so
 * the list survives refresh and logout/login. The context fetches the file
 * itself when a card is opened (`loadMaterialFile`) and keeps only a display
 * cache (File + object URL) for the existing preview modal.
 */
export const Materials = () => {
  const { materials, uploadError, isUploading, addFiles, updateDetails, removeMaterial, loadMaterialFile, retryIndexing } = useMaterials()
  // Two categories inside My Materials: ordinary study files and company job descriptions (?tab=company-jds deep-links).
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = searchParams.get('tab') === 'company-jds' ? 'jd' : 'study'
  const studyMaterials = materials.filter((m) => m.kind !== 'company_jd')
  const jdMaterials = materials.filter((m) => m.kind === 'company_jd')
  // Mobile preview: only the newest study material until "View all" (the Company JDs list has its own, independent state).
  const isMobile = useIsMobile()
  const [showAllStudy, setShowAllStudy] = useState(false)
  const studySorted = newestFirst(studyMaterials)
  const studyVisible = isMobile && !showAllStudy ? studySorted.slice(0, 1) : studySorted
  const [studyJd, setStudyJd] = useState(null) // { id, tool } — Study Tools opened on a Company JD
  const [isDragging, setIsDragging] = useState(false)
  const [previewMaterial, setPreviewMaterial] = useState(null)
  const [studyMaterialId, setStudyMaterialId] = useState(null)
  const inputRef = useRef(null)

  const handleDrop = (e) => {
    e.preventDefault()
    setIsDragging(false)
    addFiles(e.dataTransfer.files)
  }

  const handleRemove = async (id) => {
    const removed = await removeMaterial(id)
    // Don't leave a stale preview open for a material that no longer exists.
    if (removed) {
      setPreviewMaterial((current) => (current?.id === id ? null : current))
      setStudyMaterialId((current) => (current === id ? null : current))
      setStudyJd((current) => (current?.id === id ? null : current))
    }
    return removed
  }

  // The file is downloaded from the backend the first time a card is opened.
  const handleOpen = async (material) => {
    const withFile = await loadMaterialFile(material.id)
    if (withFile) setPreviewMaterial(withFile)
  }

  return (
    <div style={{ width: '100%', height: '100%', padding: '24px', boxSizing: 'border-box', overflowY: 'auto', backgroundColor: '#FAF7F0' }}>
      <div style={{ width: '100%', maxWidth: '900px', margin: '0 auto' }}>
        <PageHeader
          icon={FileText}
          title="My Materials"
          subtitle="Study files and company job descriptions, kept apart."
        />

        {/* Category cards (also the tabs): Study Materials | Company JDs */}
        <div role="tablist" aria-label="Material categories" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px', marginBottom: '22px' }}>
          {[
            { id: 'study', title: 'Study Materials', icon: BookOpen, count: studyMaterials.length, lines: 'Class notes · Textbooks · PDFs and PPTs · General learning files', on: tab === 'study', bg: 'bg-marigold-50', ring: 'border-marigold-400' },
            { id: 'jd', title: 'Company JDs', icon: Briefcase, count: jdMaterials.length, lines: 'Company job descriptions · Company and role · Required skills', on: tab === 'jd', bg: 'bg-magenta-50', ring: 'border-magenta-400' },
          ].map(({ id, title, icon: Icon, count, lines, on, bg, ring }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setSearchParams(id === 'jd' ? { tab: 'company-jds' } : {}, { replace: true })}
              className={`${bg} text-left rounded-2xl border-2 shadow-soft transition-colors duration-150 ${on ? ring : 'border-cream-300 hover:border-cream-400'}`}
              style={{ padding: '16px 18px', boxSizing: 'border-box', minHeight: '88px' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
                <span className="bg-gradient-to-br from-marigold-400 to-magenta-600 rounded-xl flex items-center justify-center text-white flex-shrink-0" style={{ width: '34px', height: '34px' }}><Icon size={16} /></span>
                <span className="font-bold text-[15px] text-espresso-900" style={{ flex: 1 }}>{title}</span>
                <span className="rounded-full bg-white text-espresso-700 font-semibold" style={{ fontSize: '11.5px', padding: '2px 10px' }}>{count}</span>
              </div>
              <div className="text-[12px] text-espresso-500">{lines}</div>
            </button>
          ))}
        </div>

        {tab === 'jd' ? (
          <CompanyJdPanel
            jds={jdMaterials}
            studyMaterials={studyMaterials}
            isUploading={isUploading}
            addFiles={addFiles}
            updateDetails={updateDetails}
            removeMaterial={handleRemove}
            retryIndexing={retryIndexing}
            onOpen={handleOpen}
            onStudy={(mat, tool) => setStudyJd({ id: mat.id, tool })}
          />
        ) : (
          <>
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setIsDragging(true)
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          className="rounded-2xl border-2 border-dashed border-magenta-300 bg-magenta-100 cursor-pointer"
          style={{ padding: '32px', textAlign: 'center', marginBottom: uploadError ? '12px' : '24px' }}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ALLOWED_FILE_EXTENSIONS.map((ext) => `.${ext}`).join(',')}
            className="hidden"
            onChange={(e) => {
              addFiles(e.target.files)
              // Allow re-selecting the same file after a rejection/removal.
              e.target.value = ''
            }}
          />
          <div
            className="bg-gradient-to-br from-marigold-400 to-magenta-600 rounded-2xl flex items-center justify-center text-white"
            style={{ width: '44px', height: '44px', margin: '0 auto 12px' }}
          >
            <Upload size={20} />
          </div>
          <div className="font-semibold text-[14px] text-espresso-900">{isUploading ? 'Uploading…' : 'Drop files here or click to upload'}</div>
          <div className="text-[12px] text-espresso-500" style={{ marginTop: '2px' }}>
            JPG, JPEG, PNG, PDF, or DOCX — used to power your AI Tutor sessions and quizzes.
          </div>
        </div>

        {uploadError && (
          <div
            className="flex items-start gap-2 bg-magenta-50 border border-magenta-200 text-magenta-800 rounded-xl"
            style={{ padding: '10px 14px', marginBottom: '24px' }}
          >
            <AlertCircle size={16} className="flex-shrink-0" style={{ marginTop: '1px' }} />
            <p className="text-[12.5px] font-medium">{uploadError}</p>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {studyMaterials.length === 0 && (
            <p className="text-sm text-espresso-500" style={{ textAlign: 'center', padding: '24px 0' }}>
              No materials uploaded yet.
            </p>
          )}
          {studyVisible.map((m) => (
            <MaterialCard key={m.id} material={m} onOpen={handleOpen} onRemove={handleRemove} onStudy={(mat) => setStudyMaterialId(mat.id)} onRetry={retryIndexing} />
          ))}
        </div>
        {isMobile && studySorted.length > 1 && (
          <button
            type="button"
            onClick={() => setShowAllStudy((v) => !v)}
            aria-expanded={showAllStudy}
            className="w-full text-[13px] font-semibold text-magenta-700 bg-magenta-50 border border-magenta-200 rounded-2xl hover:bg-magenta-100 transition-colors duration-150"
            style={{ marginTop: '10px', minHeight: '44px' }}
          >
            {showAllStudy ? 'Show less' : `View all study materials (${studySorted.length})`}
          </button>
        )}
          </>
        )}
      </div>

      {studyMaterialId && materials.find((m) => m.id === studyMaterialId) && (
        <StudyToolsModal material={materials.find((m) => m.id === studyMaterialId)} onClose={() => setStudyMaterialId(null)} />
      )}

      {studyJd && materials.find((m) => m.id === studyJd.id) && (
        <StudyToolsModal key={`${studyJd.id}-${studyJd.tool}`} material={materials.find((m) => m.id === studyJd.id)} scope="jd" initialTool={studyJd.tool} autoRun onClose={() => setStudyJd(null)} />
      )}

      {previewMaterial && (
        <MaterialPreviewModal material={previewMaterial} onClose={() => setPreviewMaterial(null)} />
      )}
    </div>
  )
}

export default Materials

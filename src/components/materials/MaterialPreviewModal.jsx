import React, { useEffect, useState } from 'react'
import { X, FileWarning, Download } from 'lucide-react'

/**
 * MaterialPreviewModal
 * ----------------------
 * The "Open / View" action for a My Materials card. Same overlay +
 * centered-panel pattern as MobileNavigation's drawer (dim backdrop,
 * cream/white panel, rounded-2xl), just centered instead of a side
 * drawer. Picks the right viewer for the material's FILE TYPE — i.e.
 * `material.fileCategory` ('image' | 'pdf' | 'docx' | 'other'), not
 * `material.category` (that field is the unrelated DBMS/Science/
 * General subject badge — the two were mixed up in a previous pass,
 * which is why nothing but the fallback message ever rendered):
 *
 *   image -> <img> inside a lightbox, from the upload's object URL
 *   pdf   -> browser-native PDF viewer via an <iframe> on the object URL
 *   docx  -> converted to HTML client-side with mammoth and rendered
 *            inline (browsers can't render .docx directly), plus a
 *            "Download original" link using the same object URL as a
 *            fallback/complement if conversion fails or looks off
 *
 * `material` is one entry from Materials.jsx's `materials` state. Older
 * demo entries created before real uploads existed don't carry a real
 * `file`/`previewUrl` — those fall through to a plain "preview
 * unavailable" notice instead of erroring.
 */
export const MaterialPreviewModal = ({ material, onClose }) => {
  const [docxHtml, setDocxHtml] = useState(null)
  const [docxError, setDocxError] = useState(null)
  const [isConverting, setIsConverting] = useState(false)

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  useEffect(() => {
    setDocxHtml(null)
    setDocxError(null)

    if (material?.fileCategory !== 'docx' || !material.file) return

    let cancelled = false
    setIsConverting(true)

    material.file
      .arrayBuffer()
      .then((arrayBuffer) => import('mammoth').then((mammoth) => mammoth.convertToHtml({ arrayBuffer })))
      .then((result) => {
        if (!cancelled) setDocxHtml(result.value)
      })
      .catch(() => {
        if (!cancelled) setDocxError("This document couldn't be converted to a preview — use Download original below to open it.")
      })
      .finally(() => {
        if (!cancelled) setIsConverting(false)
      })

    return () => {
      cancelled = true
    }
  }, [material])

  if (!material) return null

  const isImage = material.fileCategory === 'image' && Boolean(material.previewUrl)
  const isPdf = material.fileCategory === 'pdf' && Boolean(material.previewUrl)
  const isDocx = material.fileCategory === 'docx' && Boolean(material.file)
  const hasNoPreview = !isImage && !isPdf && !isDocx

  return (
    <>
      <div
        onClick={onClose}
        aria-hidden="true"
        className="fixed inset-0 bg-black/50"
        style={{ zIndex: 50 }}
      />
      <div
        className="fixed inset-0 flex items-center justify-center"
        style={{ zIndex: 60, padding: '20px', boxSizing: 'border-box' }}
        role="dialog"
        aria-modal="true"
        aria-label={`Preview of ${material.name}`}
      >
        <div
          className="bg-cream-50 rounded-2xl shadow-2xl flex flex-col"
          style={{
            width: '100%',
            maxWidth: isImage ? '720px' : '840px',
            maxHeight: '88vh',
            boxSizing: 'border-box',
            overflow: 'hidden',
          }}
        >
          <div
            className="flex items-center justify-between border-b border-cream-300 bg-white flex-shrink-0"
            style={{ padding: '14px 18px' }}
          >
            <span className="font-semibold text-[14px] text-espresso-900 truncate" style={{ marginRight: '12px' }}>
              {material.name}
            </span>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
              {material.previewUrl && (
                <a
                  href={material.previewUrl}
                  download={material.name}
                  aria-label={`Download ${material.name}`}
                  className="flex items-center justify-center rounded-full text-espresso-500 hover:bg-cream-200 hover:text-magenta-700 transition-colors duration-150"
                  style={{ width: '32px', height: '32px' }}
                >
                  <Download size={16} />
                </a>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close preview"
                className="flex items-center justify-center rounded-full text-espresso-500 hover:bg-cream-200 hover:text-magenta-700 transition-colors duration-150"
                style={{ width: '32px', height: '32px' }}
              >
                <X size={17} />
              </button>
            </div>
          </div>

          <div style={{ flex: 1, minHeight: 0, overflow: 'auto', backgroundColor: '#FAF7F0' }}>
            {hasNoPreview && (
              <div
                className="flex flex-col items-center justify-center text-center text-espresso-500"
                style={{ height: '260px', padding: '24px' }}
              >
                <FileWarning size={28} className="text-marigold-600" style={{ marginBottom: '10px' }} />
                <p className="text-[13px] font-medium">Preview unavailable for this file.</p>
              </div>
            )}

            {isImage && (
              <div style={{ padding: '20px', textAlign: 'center' }}>
                <img
                  src={material.previewUrl}
                  alt={material.name}
                  style={{ maxWidth: '100%', maxHeight: '72vh', borderRadius: '12px', margin: '0 auto', display: 'block' }}
                />
              </div>
            )}

            {isPdf && (
              <iframe
                src={material.previewUrl}
                title={material.name}
                style={{ width: '100%', height: '75vh', border: 'none', display: 'block' }}
              />
            )}

            {isDocx && (
              <div style={{ padding: '28px' }}>
                {isConverting && <p className="text-[13px] text-espresso-500">Loading preview…</p>}

                {docxError && (
                  <div
                    className="flex flex-col items-center justify-center text-center text-espresso-500 bg-white rounded-xl border border-cream-300"
                    style={{ padding: '32px 24px' }}
                  >
                    <FileWarning size={28} className="text-marigold-600" style={{ marginBottom: '10px' }} />
                    <p className="text-[13px] font-medium" style={{ marginBottom: '14px' }}>{docxError}</p>
                    <a
                      href={material.previewUrl}
                      download={material.name}
                      className="inline-flex items-center gap-1.5 rounded-full bg-magenta-600 text-white font-semibold hover:bg-magenta-700 transition-colors duration-150"
                      style={{ padding: '8px 16px', fontSize: '12.5px' }}
                    >
                      <Download size={14} />
                      Download original
                    </a>
                  </div>
                )}

                {docxHtml && (
                  <>
                    <div
                      className="bg-white rounded-xl border border-cream-300 text-[13px] text-espresso-800 docx-preview"
                      style={{ padding: '24px', lineHeight: 1.6, marginBottom: '14px' }}
                      // Rendering the student's own uploaded document,
                      // converted client-side by mammoth — no network
                      // round trip involved.
                      dangerouslySetInnerHTML={{ __html: docxHtml }}
                    />
                    <a
                      href={material.previewUrl}
                      download={material.name}
                      className="inline-flex items-center gap-1.5 rounded-full bg-white border border-cream-300 text-espresso-700 font-semibold hover:border-magenta-300 hover:text-magenta-700 transition-colors duration-150"
                      style={{ padding: '7px 14px', fontSize: '12px' }}
                    >
                      <Download size={13} />
                      Download original .docx
                    </a>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  )
}

export default MaterialPreviewModal

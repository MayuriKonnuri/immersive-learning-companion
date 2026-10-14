import React from 'react'
import { FileText, FileImage, Eye, Trash2, Sparkles, RefreshCw } from 'lucide-react'
import { describeMaterialStatus } from '../../utils/materialStatus'

const CATEGORY_STYLES = {
  'Computer Networks': 'bg-magenta-200 text-magenta-800',
  DSA: 'bg-marigold-200 text-marigold-900',
  General: 'bg-magenta-200 text-magenta-800',
}

const TYPE_LABELS = {
  image: 'Image',
  pdf: 'PDF',
  docx: 'DOCX',
  other: 'File',
}

/**
 * MaterialCard
 * -------------
 * One row in the My Materials list. Same card shell/spacing the section
 * already had; adds an image thumbnail when the material is a photo
 * (falls back to the existing document icon for PDF/DOCX/legacy
 * entries), a file-type badge next to the existing category pill, and
 * an "Open" button that triggers the preview modal.
 */
export const MaterialCard = ({ material, onOpen, onRemove, onStudy, onRetry }) => {
  const isImage = material.fileCategory === 'image' && material.previewUrl
  const status = describeMaterialStatus(material)

  return (
    <div
      className="bg-marigold-50 rounded-2xl border border-marigold-200 shadow-soft hover:border-marigold-400 transition-colors duration-150 flex items-center gap-3"
      style={{ padding: '14px 16px', boxSizing: 'border-box' }}
    >
      <div
        className="bg-cream-200 rounded-xl flex items-center justify-center text-marigold-700 flex-shrink-0 overflow-hidden"
        style={{ width: '38px', height: '38px' }}
      >
        {isImage ? (
          <img src={material.previewUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : material.fileCategory === 'image' ? (
          <FileImage size={18} />
        ) : (
          <FileText size={18} />
        )}
      </div>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div className="font-semibold text-[13px] text-espresso-900 truncate">{material.name}</div>
          <span
            className={`inline-block rounded-full font-semibold flex-shrink-0 ${CATEGORY_STYLES[material.category] || CATEGORY_STYLES.General}`}
            style={{ fontSize: '10px', padding: '2px 8px' }}
          >
            {material.category}
          </span>
          <span
            className="inline-block rounded-full font-semibold flex-shrink-0 bg-cream-200 text-espresso-600"
            style={{ fontSize: '10px', padding: '2px 8px' }}
          >
            {TYPE_LABELS[material.fileCategory] || TYPE_LABELS.other}
          </span>
        </div>
        <div className="text-[11px] text-espresso-500">
          {material.size} · Added {material.addedAt}
          {!status.ready && <span className="text-marigold-800"> · {status.label}</span>}
        </div>
      </div>

      {onStudy && status.ready && (
        <button
          type="button"
          onClick={() => onStudy(material)}
          className="flex items-center gap-1.5 rounded-full bg-marigold-100 text-marigold-900 hover:bg-marigold-200 font-semibold transition-colors duration-150 flex-shrink-0"
          style={{ padding: '7px 12px', fontSize: '12px', minHeight: '40px' }}
        >
          <Sparkles size={14} />
          <span className="hidden sm:inline">Study</span>
        </button>
      )}

      {onRetry && status.canRetry && (
        <button
          type="button"
          onClick={() => onRetry(material.id)}
          className="flex items-center gap-1.5 rounded-full bg-cream-200 text-espresso-700 hover:bg-cream-300 font-semibold transition-colors duration-150 flex-shrink-0"
          style={{ padding: '7px 12px', fontSize: '12px', minHeight: '40px' }}
        >
          <RefreshCw size={14} />
          <span className="hidden sm:inline">Prepare for AI</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => onOpen(material)}
        className="flex items-center gap-1.5 rounded-full bg-magenta-50 text-magenta-700 hover:bg-magenta-100 font-semibold transition-colors duration-150 flex-shrink-0"
        style={{ padding: '7px 12px', fontSize: '12px', minHeight: '40px' }}
      >
        <Eye size={14} />
        <span className="hidden sm:inline">Open</span>
      </button>

      <button
        type="button"
        onClick={() => onRemove(material.id)}
        aria-label={`Remove ${material.name}`}
        className="text-espresso-400 hover:text-magenta-700 transition-colors duration-150 flex-shrink-0"
        style={{ padding: '10px', minWidth: '40px', minHeight: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      >
        <Trash2 size={16} />
      </button>
    </div>
  )
}

export default MaterialCard

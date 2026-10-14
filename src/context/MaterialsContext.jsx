import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  UNSUPPORTED_FILE_TYPE_ERROR,
  getFileCategory,
  getFileExtension,
  isAllowedFile,
} from '../utils/fileValidation'
import { useAuth } from './AuthContext'
import * as materialsService from '../services/materialsService'

const MaterialsContext = createContext(undefined)

const formatSize = (bytes) =>
  bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`

const formatAddedAt = (isoDate) =>
  new Date(isoDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

// Backend metadata -> the entry shape MaterialCard / MaterialPreviewModal already use.
const toEntry = (material) => ({
  id: material.id,
  name: material.originalName,
  size: formatSize(material.size),
  addedAt: formatAddedAt(material.uploadedAt),
  uploadedAtMs: material.uploadedAt ? new Date(material.uploadedAt).getTime() || 0 : 0, // raw timestamp, for newest-first ordering
  category: 'General', // (pill label used by MaterialCard — unrelated to the Study / Company JD split below)
  // Study Materials vs Company JDs. Files saved before categories existed arrive as 'study'.
  kind: material.category === 'company_jd' ? 'company_jd' : 'study',
  company: material.category === 'company_jd' ? material.company || '' : '',
  role: material.category === 'company_jd' ? material.role || '' : '',
  fileCategory: getFileCategory(getFileExtension(material.originalName)),
  // AI indexing state (uploaded | processing | processed | failed) — used by Study Tools / AI Tutor.
  processingStatus: material.processingStatus || 'uploaded',
  processingError: material.processingError || null,
})

/**
 * MaterialsProvider
 * -------------------
 * Single source of truth for My Materials, mounted once in App.jsx (inside
 * AuthProvider). The list now comes from the backend: files are stored in
 * MongoDB GridFS, so they survive refresh, logout/login and a new browser.
 *
 * What the browser holds is only a cache for display: `file` / `previewUrl`
 * (a Blob and an object URL) are created from a download — or from the file
 * just uploaded — purely so the existing image thumbnail, PDF iframe and DOCX
 * preview keep working. They are never the stored copy. Image files are
 * fetched right after the list loads (thumbnails); PDF/DOCX are fetched when
 * the student opens them.
 */
export const MaterialsProvider = ({ children }) => {
  const { user } = useAuth()
  const userId = user?.id || null

  const [materials, setMaterials] = useState([])
  const [uploadError, setUploadError] = useState(null)
  const [isUploading, setIsUploading] = useState(false)

  const materialsRef = useRef(materials)
  materialsRef.current = materials
  const userIdRef = useRef(userId)
  userIdRef.current = userId
  const inflightRef = useRef(new Map()) // material id -> Promise of its file download

  const revokeAll = useCallback(() => {
    materialsRef.current.forEach((m) => {
      if (m.previewUrl) URL.revokeObjectURL(m.previewUrl)
    })
    inflightRef.current.clear()
  }, [])

  // Downloads a material's file (once) and attaches `file` + `previewUrl` to its entry.
  // Resolves with the up-to-date entry, or null if it failed.
  const loadMaterialFile = useCallback(async (id) => {
    const existing = materialsRef.current.find((m) => m.id === id)
    if (!existing) return null
    if (existing.previewUrl) return existing

    if (!inflightRef.current.has(id)) {
      const startedFor = userIdRef.current
      const job = materialsService
        .downloadMaterial(id)
        .then((blob) => {
          const file = new File([blob], existing.name, { type: blob.type })
          const previewUrl = URL.createObjectURL(file)
          // Signed out / switched user / deleted while downloading: throw the result away.
          if (userIdRef.current !== startedFor || !materialsRef.current.some((m) => m.id === id)) {
            URL.revokeObjectURL(previewUrl)
            return null
          }
          setMaterials((prev) => prev.map((m) => (m.id === id ? { ...m, file, previewUrl } : m)))
          return { ...existing, file, previewUrl }
        })
        .finally(() => inflightRef.current.delete(id))
      inflightRef.current.set(id, job)
    }

    try {
      return await inflightRef.current.get(id)
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not open this file. Please try again.')
      return null
    }
  }, [])

  // Load this student's materials whenever the signed-in user changes (and clear on logout).
  useEffect(() => {
    let cancelled = false
    revokeAll()
    setMaterials([])
    setUploadError(null)
    if (!userId) return undefined

    materialsService
      .listMaterials()
      .then((list) => {
        if (cancelled) return
        const entries = list.map(toEntry)
        setMaterials(entries)
        materialsRef.current = entries
        entries.filter((e) => e.fileCategory === 'image').forEach((e) => loadMaterialFile(e.id))
      })
      .catch((err) => {
        if (!cancelled) setUploadError(err instanceof Error ? err.message : 'Could not load your materials.')
      })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  // Revoke every object URL when the whole app unmounts.
  useEffect(() => revokeAll, [revokeAll])

  // `meta` ({ category: 'company_jd', company, role }) files the uploads as Company JDs; omit it for ordinary study materials.
  // Resolves true when every accepted file was uploaded.
  const addFiles = useCallback(async (fileList, meta = {}) => {
    const files = Array.from(fileList || [])
    if (files.length === 0) return false

    const accepted = []
    const rejectedNames = []

    files.forEach((file) => {
      if (isAllowedFile(file)) {
        accepted.push(file)
      } else {
        rejectedNames.push(file.name)
      }
    })

    const rejectedMessage =
      rejectedNames.length === 0
        ? null
        : rejectedNames.length === 1
          ? `"${rejectedNames[0]}" is not supported. ${UNSUPPORTED_FILE_TYPE_ERROR}`
          : `${rejectedNames.length} files aren't supported. ${UNSUPPORTED_FILE_TYPE_ERROR}`

    setUploadError(rejectedMessage)

    if (accepted.length === 0) return false

    const startedFor = userIdRef.current
    const failures = []
    setIsUploading(true)
    try {
      for (const file of accepted) {
        try {
          const saved = await materialsService.uploadMaterial(file, meta)
          if (userIdRef.current !== startedFor) return false // signed out mid-upload
          const entry = {
            ...toEntry(saved),
            addedAt: 'Just now',
            file,
            // Display cache only — the real copy is on the server.
            previewUrl: URL.createObjectURL(file),
          }
          setMaterials((prev) => [entry, ...prev])
        } catch (err) {
          failures.push(`"${file.name}" could not be uploaded: ${err instanceof Error ? err.message : 'please try again.'}`)
        }
      }
    } finally {
      setIsUploading(false)
    }

    if (failures.length > 0) {
      setUploadError([rejectedMessage, ...failures].filter(Boolean).join(' '))
    }
    return failures.length === 0 && rejectedNames.length === 0
  }, [])

  // Edits a material's company / role / category (metadata only). Resolves true on success.
  const updateDetails = useCallback(async (id, body) => {
    try {
      const saved = await materialsService.updateMaterialDetails(id, body)
      const fresh = toEntry(saved)
      setMaterials((prev) => prev.map((m) => (m.id === id ? { ...m, kind: fresh.kind, company: fresh.company, role: fresh.role } : m)))
      return true
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not update this material. Please try again.')
      return false
    }
  }, [])

  // Resolves true if the material was deleted.
  const removeMaterial = useCallback(async (id) => {
    try {
      await materialsService.deleteMaterial(id)
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not delete this material. Please try again.')
      return false
    }
    setMaterials((prev) => {
      const target = prev.find((m) => m.id === id)
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((m) => m.id !== id)
    })
    return true
  }, [])

  const clearUploadError = useCallback(() => setUploadError(null), [])

  // Pulls the latest indexing status for the materials already on screen (files keep their cached previews).
  const refreshStatuses = useCallback(async () => {
    const startedFor = userIdRef.current
    try {
      const list = await materialsService.listMaterials()
      if (userIdRef.current !== startedFor) return
      const byId = new Map(list.map((m) => [m.id, m]))
      setMaterials((prev) =>
        prev.map((m) => {
          const fresh = byId.get(m.id)
          if (!fresh) return m
          if (fresh.processingStatus === m.processingStatus && (fresh.processingError || null) === m.processingError) return m
          return { ...m, processingStatus: fresh.processingStatus, processingError: fresh.processingError || null }
        })
      )
    } catch {
      /* the status just stays as it was; the next check tries again */
    }
  }, [])

  // (Re)indexes a file that failed or was stored before AI indexing existed.
  const retryIndexing = useCallback(async (id) => {
    try {
      await materialsService.reprocessMaterial(id)
      setMaterials((prev) => prev.map((m) => (m.id === id ? { ...m, processingStatus: 'processing', processingError: null } : m)))
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not start processing this file. Please try again.')
    }
  }, [])

  // While any file is still being indexed, check back until it is ready.
  const anyProcessing = materials.some((m) => m.processingStatus === 'processing')
  useEffect(() => {
    if (!anyProcessing) return undefined
    const timer = setInterval(refreshStatuses, 4000)
    return () => clearInterval(timer)
  }, [anyProcessing, refreshStatuses])

  const value = useMemo(
    () => ({ materials, uploadError, isUploading, addFiles, updateDetails, removeMaterial, loadMaterialFile, clearUploadError, refreshStatuses, retryIndexing }),
    [materials, uploadError, isUploading, addFiles, updateDetails, removeMaterial, loadMaterialFile, clearUploadError, refreshStatuses, retryIndexing]
  )

  return <MaterialsContext.Provider value={value}>{children}</MaterialsContext.Provider>
}

/**
 * useMaterials()
 * Access point for My Materials state/actions, e.g.:
 *   const { materials, addFiles, removeMaterial, loadMaterialFile } = useMaterials()
 */
export const useMaterials = () => {
  const context = useContext(MaterialsContext)
  if (context === undefined) {
    throw new Error('useMaterials must be used within a MaterialsProvider')
  }
  return context
}

export default MaterialsContext

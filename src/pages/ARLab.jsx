import React, { useState, useMemo, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import SubjectTabs from '../components/ar/SubjectTabs'
import LandscapeViewerShell from '../components/ar/LandscapeViewerShell'
import ConceptCard from '../components/ar/ConceptCard'
import EmptyStatePanel from '../components/ar/EmptyStatePanel'
import ARLabHero from '../components/ar/ARLabHero'
import BusTopologyViewer from '../components/ar/BusTopologyViewer'
import CoaxialCableViewer from '../components/ar/CoaxialCableViewer'
import StarTopologyViewer from '../components/ar/StarTopologyViewer'
import RingTopologyViewer from '../components/ar/RingTopologyViewer'
import MeshTopologyViewer from '../components/ar/MeshTopologyViewer'
import HybridTopologyViewer from '../components/ar/HybridTopologyViewer'
import StackViewer from '../components/ar/StackViewer'
import QueueViewer from '../components/ar/QueueViewer'
import CircularQueueViewer from '../components/ar/CircularQueueViewer'
import PriorityQueueViewer from '../components/ar/PriorityQueueViewer'
import DequeViewer from '../components/ar/DequeViewer'
import LinkedListViewer from '../components/ar/LinkedListViewer'
import FibonacciRecursionViewer from '../components/ar/FibonacciRecursionViewer'
import FactorialRecursionViewer from '../components/ar/FactorialRecursionViewer'
import GenericRecursionViewer from '../components/ar/GenericRecursionViewer'
import DPTabulationViewer from '../components/ar/DPTabulationViewer'
import { AR_LAB_SUBJECTS } from '../data/arLabData'
import { Box, Clock } from 'lucide-react'

/**
 * ARLab
 * ------
 * The 3D / AR Lab module's own content only — the sidebar and any other
 * app chrome live in AppLayout, which wraps this component as a route
 * in App.jsx.
 *
 * Architecture:
 *
 *   SUBJECT TABS (always visible, one always active)
 *          |
 *   MODULE CARDS for the active subject
 *          |
 *   click a module
 *          |
 *   OPEN 3D VIEWER  (a dedicated viewer per viewerType, an in-progress panel otherwise)
 *          |
 *   Back -> same subject's module cards, same tab still active
 *
 * Switching subjects never navigates anywhere — only the module cards
 * below the tabs change. Three.js rendering never happens in this file;
 * each existing topology viewer (BusTopologyViewer, etc., all unmodified)
 * owns its own 3D experience, and a future DSA viewer would plug in next
 * to them the same way.
 *
 * Deep-linking from search: the topbar search (GlobalSearch) navigates
 * here as `/ar-lab?subject=<id>&highlight=<conceptId>` to preselect the
 * right subject tab and point at the searched-for module card — it does
 * NOT open a concept/viewer, so search always lands on the module-card
 * grid (Search -> Subject -> Topic -> 3D Viewer); the student still
 * clicks the module card themselves to open the 3D viewer, same as any
 * other AR Lab visit. `highlight` just scrolls that card into view and
 * gives it a few seconds of glow so it's easy to spot once there are
 * many cards on a subject (see the highlight effect below). With no
 * query params (the normal sidebar click into AR Lab) behavior is
 * unchanged from before.
 *
 * HeartViewer (Human Heart), OLAPViewer (OLAP Cube), and BPlusTreeViewer
 * (B+ Tree) — along with the DBMS and Science subjects that only ever
 * pointed at them — have been removed. Their old viewerType branches
 * below are gone too; a future DSA concept plugs into this same file the
 * same way the Computer Networks viewers below do (import the viewer,
 * add a `viewerType === '...'` branch above the MODULE SHELL section).
 * Stack, Simple Queue, Circular Queue, Priority Queue, Deque, Singly
 * Linked List, Fibonacci Using Recursion, and now Factorial Using
 * Recursion are the eight DSA concepts wired up so far.
 */
export const ARLab = () => {
  const [searchParams] = useSearchParams()
  const subjectParam = searchParams.get('subject')

  const [selectedSubjectId, setSelectedSubjectId] = useState(() =>
    AR_LAB_SUBJECTS.some((s) => s.id === subjectParam) ? subjectParam : AR_LAB_SUBJECTS[0].id
  )
  const [activeConceptId, setActiveConceptId] = useState(null)

  // Search deep-links land here as `/ar-lab?subject=<id>` (see GlobalSearch).
  // The useState initializer above only runs on first mount, so if the
  // student is ALREADY on /ar-lab (e.g. they just searched "Bus Topology",
  // then search again for "Hybrid Topology" without leaving the page),
  // React Router re-uses this same mounted component for the new query
  // string instead of remounting it — the initializer never re-runs, so
  // the tab silently stayed on whatever subject was already selected.
  // This effect re-syncs the selected tab (and drops back to the module
  // grid, never the viewer) every time the `subject` query param itself
  // changes, so every search result works the same way regardless of
  // which page — or which AR Lab subject — the student started from.
  useEffect(() => {
    if (subjectParam && AR_LAB_SUBJECTS.some((s) => s.id === subjectParam)) {
      setSelectedSubjectId(subjectParam)
      setActiveConceptId(null)
    }
  }, [subjectParam])

  const selectedSubject = useMemo(
    () => AR_LAB_SUBJECTS.find((s) => s.id === selectedSubjectId) || AR_LAB_SUBJECTS[0],
    [selectedSubjectId]
  )

  // ---------------------------------------------------------------------
  // SEARCH HIGHLIGHT — `highlight=<conceptId>` (see GlobalSearch) names
  // the specific module card the student searched for. `conceptRefs`
  // holds a live DOM node per card (assigned via the ref callback in the
  // grid below) so this effect can scroll straight to it and toggle a
  // temporary `highlighted` flag, independent of which subject/tab it's
  // on. This is entirely data-driven off the existing concept ids from
  // arLabData.ts — no per-topic special-casing.
  // ---------------------------------------------------------------------
  const highlightParam = searchParams.get('highlight')
  const [highlightedConceptId, setHighlightedConceptId] = useState(null)
  const conceptRefs = useRef({})
  const highlightTimeoutRef = useRef(null)

  useEffect(() => {
    if (!highlightParam) return
    // Guard against a stale/foreign id — only highlight a card that
    // actually belongs to the subject currently on screen.
    const belongsToSelectedSubject = selectedSubject.concepts.some((c) => c.id === highlightParam)
    if (!belongsToSelectedSubject) return

    setHighlightedConceptId(highlightParam)

    // Deferred to the next paint so the grid for a just-switched subject
    // has actually mounted its cards (and this ref) before scrolling.
    const rafId = requestAnimationFrame(() => {
      conceptRefs.current[highlightParam]?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })

    // Temporary, not permanent — fades back to normal on its own after a
    // few seconds; the student never has to dismiss it themselves.
    if (highlightTimeoutRef.current) clearTimeout(highlightTimeoutRef.current)
    highlightTimeoutRef.current = setTimeout(() => {
      setHighlightedConceptId(null)
    }, 2600)

    return () => cancelAnimationFrame(rafId)
    // selectedSubjectId (not selectedSubject, which is a new object every
    // render) is the real dependency: re-run once the subject-sync effect
    // above has actually switched tabs, so the right subject's cards
    // exist to scroll to.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightParam, selectedSubjectId])

  useEffect(
    () => () => {
      if (highlightTimeoutRef.current) clearTimeout(highlightTimeoutRef.current)
    },
    []
  )

  const activeConcept = useMemo(
    () => selectedSubject.concepts.find((c) => c.id === activeConceptId) || null,
    [selectedSubject, activeConceptId]
  )

  const handleSelectSubject = (subjectId) => {
    setSelectedSubjectId(subjectId)
    setActiveConceptId(null)
    // A manual tab switch isn't a search result — drop any lingering
    // highlight from an earlier search instead of carrying it over.
    if (highlightTimeoutRef.current) clearTimeout(highlightTimeoutRef.current)
    setHighlightedConceptId(null)
  }

  const handleSelectConcept = (concept) => {
    setActiveConceptId(concept.id)
  }

  const handleBackToModules = () => {
    setActiveConceptId(null)
  }

  // ---------------------------------------------------------------------
  // VIEWER — Bus Topology (Computer Networks). Same full-bleed pattern
  // as the other viewers below; its own Back button also just clears the
  // active concept, so Computer Networks stays selected underneath.
  // ---------------------------------------------------------------------
  if (activeConcept?.viewerType === 'bus_topology') {
    return (
      <div className="fixed inset-0 z-50 overflow-hidden bg-[#0C0814]">
        <LandscapeViewerShell>
          <BusTopologyViewer onBack={handleBackToModules} />
        </LandscapeViewerShell>
      </div>
    )
  }

  // ---------------------------------------------------------------------
  // VIEWER — Coaxial Cable (Computer Networks). Same full-bleed pattern
  // as the other viewers; its own Back button also just clears the
  // active concept, so Computer Networks stays selected underneath.
  // ---------------------------------------------------------------------
  if (activeConcept?.viewerType === 'coaxial_cable') {
    return (
      <div className="fixed inset-0 z-50 overflow-hidden bg-[#0C0814]">
        <LandscapeViewerShell>
          <CoaxialCableViewer onBack={handleBackToModules} />
        </LandscapeViewerShell>
      </div>
    )
  }

  // ---------------------------------------------------------------------
  // VIEWER — Star Topology (Computer Networks). Same full-bleed pattern
  // as the other viewers; its own Back button also just clears the
  // active concept, so Computer Networks stays selected underneath.
  // ---------------------------------------------------------------------
  if (activeConcept?.viewerType === 'star_topology') {
    return (
      <div className="fixed inset-0 z-50 overflow-hidden bg-[#0C0814]">
        <LandscapeViewerShell>
          <StarTopologyViewer onBack={handleBackToModules} />
        </LandscapeViewerShell>
      </div>
    )
  }

  // ---------------------------------------------------------------------
  // VIEWER — Ring Topology (Computer Networks). Same full-bleed pattern
  // as the other viewers; its own Back button also just clears the
  // active concept, so Computer Networks stays selected underneath.
  // ---------------------------------------------------------------------
  if (activeConcept?.viewerType === 'ring_topology') {
    return (
      <div className="fixed inset-0 z-50 overflow-hidden bg-[#0C0814]">
        <LandscapeViewerShell>
          <RingTopologyViewer onBack={handleBackToModules} />
        </LandscapeViewerShell>
      </div>
    )
  }

  // ---------------------------------------------------------------------
  // VIEWER — Mesh Topology (Computer Networks). Same full-bleed pattern
  // as the other viewers; its own Back button also just clears the
  // active concept, so Computer Networks stays selected underneath.
  // ---------------------------------------------------------------------
  if (activeConcept?.viewerType === 'mesh_topology') {
    return (
      <div className="fixed inset-0 z-50 overflow-hidden bg-[#0C0814]">
        <LandscapeViewerShell>
          <MeshTopologyViewer onBack={handleBackToModules} />
        </LandscapeViewerShell>
      </div>
    )
  }

  // ---------------------------------------------------------------------
  // VIEWER — Hybrid Topology (Computer Networks). Same full-bleed pattern
  // as the other viewers; its own Back button also just clears the
  // active concept, so Computer Networks stays selected underneath.
  // ---------------------------------------------------------------------
  if (activeConcept?.viewerType === 'hybrid_topology') {
    return (
      <div className="fixed inset-0 z-50 overflow-hidden bg-[#0C0814]">
        <LandscapeViewerShell>
          <HybridTopologyViewer onBack={handleBackToModules} />
        </LandscapeViewerShell>
      </div>
    )
  }

  // ---------------------------------------------------------------------
  // VIEWER — Stack (DSA). Same full-bleed pattern as the Computer
  // Networks viewers above; its own Back button also just clears the
  // active concept, so DSA stays selected underneath.
  // ---------------------------------------------------------------------
  if (activeConcept?.viewerType === 'stack') {
    return (
      <div className="fixed inset-0 z-50 overflow-hidden bg-[#0C0814]">
        <LandscapeViewerShell>
          <StackViewer onBack={handleBackToModules} />
        </LandscapeViewerShell>
      </div>
    )
  }

  // ---------------------------------------------------------------------
  // VIEWER — Simple Queue (DSA). Same full-bleed pattern as the Stack
  // viewer above; its own Back button also just clears the active
  // concept, so DSA stays selected underneath.
  // ---------------------------------------------------------------------
  if (activeConcept?.viewerType === 'queue') {
    return (
      <div className="fixed inset-0 z-50 overflow-hidden bg-[#0C0814]">
        <LandscapeViewerShell>
          <QueueViewer onBack={handleBackToModules} />
        </LandscapeViewerShell>
      </div>
    )
  }

  // ---------------------------------------------------------------------
  // VIEWER — Circular Queue (DSA). Same full-bleed pattern as the Stack
  // and Simple Queue viewers above; its own Back button also just
  // clears the active concept, so DSA stays selected underneath.
  // ---------------------------------------------------------------------
  if (activeConcept?.viewerType === 'circular_queue') {
    return (
      <div className="fixed inset-0 z-50 overflow-hidden bg-[#0C0814]">
        <LandscapeViewerShell>
          <CircularQueueViewer onBack={handleBackToModules} />
        </LandscapeViewerShell>
      </div>
    )
  }

  // ---------------------------------------------------------------------
  // VIEWER — Priority Queue (DSA). Same full-bleed pattern as the Stack,
  // Simple Queue, and Circular Queue viewers above; its own Back button
  // also just clears the active concept, so DSA stays selected
  // underneath.
  // ---------------------------------------------------------------------
  if (activeConcept?.viewerType === 'priority_queue') {
    return (
      <div className="fixed inset-0 z-50 overflow-hidden bg-[#0C0814]">
        <LandscapeViewerShell>
          <PriorityQueueViewer onBack={handleBackToModules} />
        </LandscapeViewerShell>
      </div>
    )
  }

  // ---------------------------------------------------------------------
  // VIEWER — Deque (DSA). Same full-bleed pattern as the other four DSA
  // viewers above; its own Back button also just clears the active
  // concept, so DSA stays selected underneath.
  // ---------------------------------------------------------------------
  if (activeConcept?.viewerType === 'deque') {
    return (
      <div className="fixed inset-0 z-50 overflow-hidden bg-[#0C0814]">
        <LandscapeViewerShell>
          <DequeViewer onBack={handleBackToModules} />
        </LandscapeViewerShell>
      </div>
    )
  }

  // ---------------------------------------------------------------------
  // VIEWER — Singly Linked List (DSA). Same full-bleed pattern as the
  // other five DSA viewers above; its own Back button also just clears
  // the active concept, so DSA stays selected underneath.
  // ---------------------------------------------------------------------
  if (activeConcept?.viewerType === 'linked_list') {
    return (
      <div className="fixed inset-0 z-50 overflow-hidden bg-[#0C0814]">
        <LandscapeViewerShell>
          <LinkedListViewer onBack={handleBackToModules} />
        </LandscapeViewerShell>
      </div>
    )
  }

  // ---------------------------------------------------------------------
  // VIEWER — Fibonacci Using Recursion (DSA). Same full-bleed pattern as
  // the other six DSA viewers above; its own Back button also just
  // clears the active concept, so DSA stays selected underneath.
  // ---------------------------------------------------------------------
  if (activeConcept?.viewerType === 'fibonacci_recursion') {
    return (
      <div className="fixed inset-0 z-50 overflow-hidden bg-[#0C0814]">
        <LandscapeViewerShell>
          <FibonacciRecursionViewer onBack={handleBackToModules} />
        </LandscapeViewerShell>
      </div>
    )
  }

  // ---------------------------------------------------------------------
  // VIEWER — Factorial Using Recursion (DSA). Same full-bleed pattern as
  // the other seven DSA viewers above; its own Back button also just
  // clears the active concept, so DSA stays selected underneath.
  // ---------------------------------------------------------------------
  if (activeConcept?.viewerType === 'factorial_recursion') {
    return (
      <div className="fixed inset-0 z-50 overflow-hidden bg-[#0C0814]">
        <LandscapeViewerShell>
          <FactorialRecursionViewer onBack={handleBackToModules} />
        </LandscapeViewerShell>
      </div>
    )
  }

  // ---------------------------------------------------------------------
  // VIEWER — Generic Recursion Visualizer (DSA). Same full-bleed pattern
  // as the other DSA viewers; Back just clears the active concept.
  // ---------------------------------------------------------------------
  if (activeConcept?.viewerType === 'generic_recursion') {
    return (
      <div className="fixed inset-0 z-50 overflow-hidden bg-[#0C0814]">
        <LandscapeViewerShell>
          <GenericRecursionViewer onBack={handleBackToModules} />
        </LandscapeViewerShell>
      </div>
    )
  }

  // ---------------------------------------------------------------------
  // VIEWER — Dynamic Programming: Tabulation (DSA). Same full-bleed
  // pattern as the other DSA viewers.
  // ---------------------------------------------------------------------
  if (activeConcept?.viewerType === 'dp_tabulation') {
    return (
      <div className="fixed inset-0 z-50 overflow-hidden bg-[#0C0814]">
        <LandscapeViewerShell>
          <DPTabulationViewer onBack={handleBackToModules} />
        </LandscapeViewerShell>
      </div>
    )
  }

  // ---------------------------------------------------------------------
  // MODULE SHELL — subject tabs stay visible at all times; only the
  // content beneath them changes (module grid, in-progress panel, or
  // the "coming soon" state for a subject with no modules yet).
  //
  // Structural layout (flex, width, padding, box-sizing, overflow) is set
  // with inline styles rather than utility classes, so the panel reliably
  // fills the remaining width next to the sidebar and scrolls internally,
  // independent of any build-tool/utility-class discrepancy.
  // ---------------------------------------------------------------------
  return (
    <div
      style={{
        flex: 1,
        width: '100%',
        height: '100%',
        padding: '24px',
        boxSizing: 'border-box',
        overflowY: 'auto',
        overflowX: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: '#FAF7F0',
      }}
    >
      {/* Centered reading column — the outer panel above still fills the
          full available width; this just keeps line lengths and card
          rows comfortable on very wide screens. */}
      <div style={{ width: '100%', maxWidth: '1152px', margin: '0 auto' }}>
        <p className="text-sm font-medium text-[#78716C]" style={{ marginBottom: '16px' }}>
          3D / AR Lab
        </p>

        <ARLabHero />

        <SubjectTabs
          subjects={AR_LAB_SUBJECTS}
          activeId={selectedSubjectId}
          onSelect={handleSelectSubject}
        />

        {/* Small section heading — separates the tabs from the module
            grid without needing a heavy container around either. */}
        {!activeConcept && (
          <h2
            className="font-bold text-[#1C1917] tracking-tight"
            style={{ fontSize: '19px', marginBottom: '20px' }}
          >
            Explore {selectedSubject.title} Concepts
          </h2>
        )}

        {/* Concept selected but no real viewer built yet (future DSA concepts) */}
        {activeConcept && (
          <div style={{ marginTop: '32px' }}>
            <EmptyStatePanel
              icon={<Box size={28} />}
              title="In Progress"
              message="This module's 3D viewer hasn't been connected yet."
              backLabel="Back"
              onBack={handleBackToModules}
            />
          </div>
        )}

        {/* No concept selected: show this subject's modules */}
        {!activeConcept && (
          selectedSubject.concepts.length === 0 ? (
            <EmptyStatePanel
              icon={<Clock size={28} />}
              title="Interactive concepts coming soon"
              message="Modules for this subject haven't been added yet."
            />
          ) : (
            // Responsive grid: wider ~300px+ columns so cards get more
            // breathing room per row instead of cramming text into a
            // narrow column, while still wrapping to new rows and
            // filling the full available width on wide screens.
            <div
              style={{
                display: 'grid',
                gap: '24px',
                gridTemplateColumns: 'repeat(auto-fill, minmax(min(300px, 100%), 1fr))',
                width: '100%',
                boxSizing: 'border-box',
              }}
            >
              {selectedSubject.concepts.map((concept, index) => (
                <ConceptCard
                  key={concept.id}
                  concept={concept}
                  index={index}
                  onSelect={handleSelectConcept}
                  highlighted={highlightedConceptId === concept.id}
                  ref={(node) => {
                    conceptRefs.current[concept.id] = node
                  }}
                />
              ))}
            </div>
          )
        )}
      </div>
    </div>
  )
}

export default ARLab

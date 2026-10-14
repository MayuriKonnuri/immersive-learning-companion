import { AR_LAB_SUBJECTS } from './arLabData'

/**
 * SEARCH_INDEX
 * -------------
 * Flat, searchable list built from the existing AR Lab subject/concept
 * data (src/data/arLabData.ts) — no new learning content, just a lookup
 * shape for the topbar search. Every entry carries BOTH routes:
 *
 *   subjectRoute — where search navigation actually goes: the AR Lab
 *                  subject tab (e.g. Science), where the topic is
 *                  already listed as a module card.
 *   topicRoute   — the same subject with the specific concept selected,
 *                  i.e. what clicking that module card inside AR Lab
 *                  does. Not used for search navigation — search must
 *                  stop at the subject, never open the 3D viewer itself.
 */
export const SEARCH_INDEX = AR_LAB_SUBJECTS.flatMap((subject) =>
  subject.concepts.map((concept) => ({
    id: concept.id,
    title: concept.title,
    subject: subject.title,
    subjectId: subject.id,
    subjectRoute: `/ar-lab?subject=${subject.id}`,
    topicRoute: `/ar-lab?subject=${subject.id}&concept=${concept.id}`,
  }))
)

/**
 * searchModules
 * --------------
 * Case-insensitive partial match against a module's title, with the
 * subject title (e.g. "DBMS", "Computer Networks") as a secondary
 * signal. Covers the required examples directly as substring matches —
 * "cube" -> OLAP Cube, "heart" -> Human Heart, "bus" -> Bus Topology,
 * "b+" -> B+ Tree — without needing a separate keyword/alias table.
 * Exact and prefix matches rank above matches found mid-title.
 */
export function searchModules(query) {
  const q = query.trim().toLowerCase()
  if (!q) return []

  return SEARCH_INDEX.map((entry) => {
    const title = entry.title.toLowerCase()
    let score = -1
    if (title === q) score = 3
    else if (title.startsWith(q)) score = 2
    else if (title.includes(q)) score = 1
    else if (entry.subject.toLowerCase().includes(q)) score = 0
    return { entry, score }
  })
    .filter((r) => r.score >= 0)
    .sort((a, b) => b.score - a.score)
    .map((r) => r.entry)
}

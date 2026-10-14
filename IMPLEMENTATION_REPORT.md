# ILC — implementation report

Honest scope note: this was built in a sandbox with **no network access** (`npm install` fails), so the frontend
production build (`vite build`) and any test needing real MongoDB / Gemini / a browser / an Android device were **not run**.
See "Tests & limitations" and "Manual verification still needed".

## 1. Home Average Quiz Score — root cause and fix
**Cause (found by reading the code; not reproduced on your live data):** Home read `getQuizStats()` from `progressStore`, i.e. a
browser-side cache of the `QuizAttempt` collection, which keeps **only the latest result per module quiz** (unique index
`user + quizId`) and **never includes AI Practice attempts**. A student with one module quiz at 100% (or whose retake overwrote a
lower score) therefore saw 100%, whatever else they had completed.
**Fix:** Home now uses `useQuizPerformance()` -> `GET /api/progress/quiz-performance` (the same read Progress and Quizzes use).
Calculation (`quizPerformanceService.js`): every *completed* attempt from `QuizAttempt` (module quizzes) and `PracticeAttempt`
(submitted AI Practice; generated-but-unsubmitted `PracticeQuiz` rows are never read) is normalised to `correct/total*100`
(stored percentage only as a fallback for unusable old rows); rows are de-duplicated by id; 0% counts; no valid attempts -> `—`.
Average = mean of those per-attempt percentages. It refreshes after an AI Practice submit (`practiceService.submitAttempt`
fires `ilc:progress-changed`), after a module-quiz save is confirmed by the server, and on tab focus. Responses are `Cache-Control: no-store`.

## 2. Progress page
Four summary cards: Modules Explored, Modules Completed (same module-progress calculation as before), **Total Quizzes Given**,
**Average Score** (module + AI Practice, no double counting). AI Tutor Progress shows only: Strengths & Areas to improve (each
area has a short explanation built from stored mastery, attempt history and real missed questions — `weakAreas.js`; only concepts
with enough evidence are flagged), Concept Mastery graph (same chart), Mistake Review, What to practise next.
Removed from the page (UI only; no models/APIs deleted): Overall Progress card, Module Progress donut section, AI stats cards,
Recent AI Practice chart, Performance-by-module chart, Study Tools activity, 7-day activity line. `ModuleProgressDonut.jsx`,
the chart components and all endpoints still exist (Quizzes page still uses its Quiz Performance / Recent Performance unchanged).

## 3. Concept Mastery — exact strategy
`Concept Mastery = arithmetic mean of the % scored on that concept in each completed practice attempt, rounded once at the end.`
Per attempt: `c/t*100` for that concept (so quizzes of different lengths are normalised first). 0% then 70% -> 35; 0,70,80 -> 50.
Implemented in `services/tutor/masteryMath.js` (pure) and used by `practiceService.updateMastery`, which **recomputes** the
concept's mastery from the stored `PracticeAttempt` rows (unique per user + quiz) — so duplicate requests, retries and result-page
reloads cannot double-count (and the quiz is still claimed atomically on submit). A guarded write never lets a staler recompute
overwrite a result that saw more attempts. `Mastery.attemptCount` (no default) distinguishes a real 0% from "no data". The adaptive
ladder (`stage`, `needExplain`) is kept as separate state and never feeds the percentage. Existing Mastery documents (old weighted
formula, no `attemptCount`) are re-derived from attempt history on the next Progress read (`backfillMastery`, non-destructive;
concepts whose attempts no longer exist are left untouched). The overall figure in the heading is the plain mean of the concepts shown.
Decision to review: `QuizAttempt` (module quizzes) stores only a latest total with no concept breakdown, so it does not feed
concept mastery; concepts are matched by exact (topic, concept) strings from the AI-written question metadata.

## 4. Question counts
Only 10, 20, or custom whole number 10–30. Frontend: `PracticeSetup` (10/20/Custom, digits-only validation, default 10) for general,
module and JD practice. Backend: `utils/questionCount.js`, enforced in `practiceController.createQuiz` (HTTP 400) and again in
`practiceService.createQuiz`; rejects 5, <10, >30, decimals, numeric strings, null, booleans, arrays, NaN. Adaptive rounds now
generate 10 questions (were 5/5/6). Existing quizzes/attempts are untouched.

## 5. Company JDs inside My Materials
- **Same pipeline:** a JD is a normal `Material` (same upload route, GridFS file, extraction, RAG indexing, status). Added fields only:
  `category` (`study` | `company_jd`), `company`, `role`. `POST /api/materials` accepts them (company + role required for a JD, validated
  before anything is stored); `GET /api/materials?category=`; `PATCH /api/materials/:id` edits metadata / moves a file between categories.
- **Existing files:** no migration. A material without `category` is treated as `study` everywhere (`utils/materialCategory.js`);
  `?category=study` matches `$ne: company_jd`. New uploads set the field explicitly.
- **UI:** two category cards (tabs, `?tab=company-jds`) — Study Materials (unchanged upload/list) and Company JDs (add form with company/role,
  search by company/role, saved JD cards with status, select a JD, edit details, delete, and "Mark as JD" for already-uploaded files).
  JDs never appear in the study list, the AI Practice material picker, or the AI Tutor study list.
- **Workflows for the selected JD:** Skills & eligibility, Preparation plan, Revision material (Study Tools via `StudyToolsModal scope="jd"`,
  new tools `jd_skills`, `jd_plan`; "not stated in the JD" instead of guessing), Practice questions (AI Practice, material mode, JD-aware prompt),
  Ask AI Tutor (chat with the JD attached, JD-aware prompt).
- **Isolation (server-side):** `rag.readyMaterials` looks up only the requester's materials and throws `scope` if a JD is combined with anything
  else (another JD or study files); chat, Study Tools, practice and adaptive all go through it; retrieval filters by user + that material id.
  JD tools require exactly one JD. Foreign ids simply don't exist for the requester.
- **Deletion:** the existing owner-scoped delete removes only that material's file, chunks, its study resources and its link in quiz definitions;
  attempts, mastery, other materials and other users are untouched.

## 6. Android landscape 3D viewing
`components/ar/LandscapeViewerShell.jsx` + `.css` wrap **only** the 16 full-screen 3D viewers in `ARLab.jsx`. On small touch screens it requests
Fullscreen + `screen.orientation.lock('landscape')` (released on close). **Fallback** when the lock is unavailable/refused: an upright phone gets
a dismissible "rotate your phone" hint; as soon as it is turned (or if locked), a wide layout applies — the canvas fills the screen and the
Explorer/controls become compact floating panels (right side / bottom strip, scrolling inside themselves). The viewers' existing free-area
measurement re-frames the camera around those panels. No CSS rotation is used, so touch/OrbitControls maths is unchanged. Desktop/tablet and all
other pages (including the DSA/CN module listings) are not affected. Also: `viewport-fit=cover` for notch safe areas, grids use `min(Npx,100%)`,
44px tap targets on subject tabs, 40px on chips and material buttons.

## 7. Tests & limitations
- Backend: **57 tests, all passing** (`NODE_PATH=/tmp/stubs node --test test/*.test.js`). New: mastery math (0%→70%=35, 0/70/80=50, normalisation,
  3+ attempts, duplicates, isolation, no/incomplete attempts), question-count rules, Company JD category/scope rules, weak-area explanations, Home-average
  de-duplication, and `masteryService.test.js`, which runs the real service/controller code against **in-memory fakes** of the models.
  The 27 pre-existing tests still pass (one assertion in `practice.test.js` updated because the tool list now has JD tools).
  Because `mongoose` could not be installed, a load-only stand-in (outside the project) was used to import modules; **no real MongoDB Atlas, GridFS,
  unique-index/concurrency behaviour or Gemini call was exercised**.
- Frontend: **`vite build` was not run.** Every `.js/.jsx` file was parsed and the whole app was bundled with esbuild (React etc. external) — this checks
  syntax and internal imports only. No browser rendering, no 360/390/430px visual inspection, **no physical Android device testing** was done.

## 8. Manual verification still needed
`npm install && npm run build` (frontend) and `npm test` (backend, with real deps); real Atlas + Gemini run-through of: finish two AI quizzes on one
concept and watch Concept Mastery; Home vs Progress averages; JD upload → status → each of the five actions; delete a JD; legacy files appear under
Study Materials. On a real Android phone (Chrome): open a 3D module from DSA and Computer Networks (e.g. Stack, Bus Topology, Fibonacci recursion),
check fullscreen/landscape lock, the rotate-hint fallback (e.g. Firefox/desktop-mode), panel placement and model framing; check pages at 360/390/430px.
Possible side effect to confirm: the landscape CSS targets common class patterns (`*-viewer-wrapper`, `*-canvas-container`, `*-sidebar`, `*-toolbar-container`, `grv-*`).

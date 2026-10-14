# ILC — mobile UI improvements report

Mobile = viewport below 768px (Tailwind `md`, the same split AppLayout already uses), detected with the new
`src/hooks/useMediaQuery.js` (`useIsMobile`). Every change is conditional on it, so at 768px and wider each page renders
exactly as before. No backend, route, auth, data or calculation code was touched in this round.

## What changed per page
- **Home** – Active Days tile added to the hero stat strip (mobile only; on desktop it stays in the top bar), shown with Daily
  Streak, Modules completed and Avg. quiz score as a 2x2 grid. The top-bar search (`GlobalSearch`, unchanged component, same
  filtering/navigation) is repeated above Quick Actions on mobile. Quick Actions and Explore Subjects use 2-column grids with
  tighter padding and wrapping labels. Continue Learning shows only the most recent module until **View all**.
- **My Materials** – Study Materials and Company JDs each show only their newest item on mobile with their own View all /
  Show less button (separate state, separate lists).
- **3D / AR Lab** – module card descriptions are one line with an ellipsis on mobile (full text stays in the data and on desktop);
  card padding is tighter.
- **Quizzes** – Quizzes Completed / Average Score sit side by side; Recent Practice shows the newest attempt with View all;
  module cards drop the repeated subject / "AI practice" line and the icon tile, showing title + score pill ("80%", or
  "Not attempted"), in a grid that falls back to one column below ~290px.
- **Progress** – the four metrics form a 2x2 grid; nothing else on the page changed.

## Files modified
New: `src/hooks/useMediaQuery.js`, `src/utils/recency.js`, `src/utils/recency.test.js`.
Edited: `src/pages/Home.jsx`, `Materials.jsx`, `Quizzes.jsx`, `Progress.jsx`; `src/components/materials/CompanyJdPanel.jsx`;
`src/components/ar/ConceptCard.jsx`; `src/components/quiz/PracticeHome.jsx`, `QuizPerformance.jsx`;
`src/context/MaterialsContext.jsx` (adds a raw `uploadedAtMs` timestamp to each entry, for reliable ordering).

## How View all works
Collapsed preview and expanded list are two slices of the *same complete, newest-first array*; nothing is deleted or truncated.
- **Continue Learning** – uses the existing recency order (`getAllModuleProgress`, by `updatedAt`). Collapsed: first item. View all:
  every module with progress (no longer capped at 4 on mobile), same cards and navigation. The button is hidden when there is
  nothing more to show; the empty state is unchanged. Desktop keeps its original top-4 plus "View all" -> AR Lab.
- **Study Materials / Company JDs** – each sorted newest first by `uploadedAtMs` (items without a timestamp keep backend order),
  each with its own toggle. A JD search always searches the whole JD collection, and JDs never appear in the study list.
- **Recent Practice** – collapsed: newest attempt; View all: every attempt the API returns, newest first. Desktop still shows the latest 5.

## Desktop
Preserved by construction (all changes gated on `isMobile`). One exception to note: Recent Practice now loads the full list
and slices to 5 on desktop (same visible result). I could not look at desktop in a browser.

## Build / test results and limitations
- No new project ZIP was attached to this message, so I built on my previously updated working copy (it contains the earlier changes).
- No network in this sandbox: `npm install` and `vite build` were **not** run. All `.js/.jsx` files parse and the whole app bundles
  with esbuild (React/three etc. external) — syntax and import checks only.
- Tests: 3 new frontend logic tests (`node --test src/utils/recency.test.js`) pass; backend suite still 57/57 (with a load-only mongoose stand-in).
  There is no component-rendering test setup (no vitest/jest) so rendering was **not** tested automatically.
- **No browser or real-device checks at 360/390/430px or laptop width, and no physical Android testing, were done.** Layout
  decisions come from reading the CSS/inline styles, so please check overflow and spacing on a phone.
- Existing limit: the backend returns at most the 50 most recent AI Practice attempts, so "View all" shows those 50; older ones
  stay stored. I did not change the backend as asked.
- I kept the existing button labels ("Upload material", "Ask the AI Tutor", "Take a quiz").

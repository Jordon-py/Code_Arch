# Project insights

## Codebase audit summary

CodeArch is a Vite/React/TypeScript frontend backed by FastAPI, SQLModel, and
SQLite. Repository notes that describe Express, MongoDB, or `/server/routes`
do not match the current source tree. Deployment metadata also needs follow-up:
the `Procfile` invokes `npm start`, but the root package has no `start` script.
Repository-level CodeQL and Netlify checks run externally; no workflow
definitions are checked into this repository.

## Learning opportunities identified

- Keep architecture docs tied to the checked-in source and deployment files.
- Treat browser storage as a recovery layer, while keeping SQLite/API as the
  durable source of truth.
- Use shared query matching so search behavior stays consistent across
  navigation, command actions, and visual workspaces.

## Cognitive missteps (root causes)

- Earlier audit records contained template paths and technology assumptions
  instead of tracing actual imports and API/database configuration.
- Search and save feedback were distributed across components without a
  unified recovery path.
- The previous frontend README still described the starter template rather
  than CodeArch's workflows.

## Next learning objectives

- Define and verify the production FastAPI deployment and frontend API URL.
- Measure whether the deferred 3D experience can be further split or reduced.
- Triage the current npm install report (24 dependency advisories, including
  two critical); no package versions were changed for this feature.

## Current project record

### Frontend components

- `App.tsx`: archive loading, editor lifecycle, autosave/recovery, workspace
  state, keyboard shortcuts, and command palette actions.
- `components/Sidebar.tsx`: search, saved snippets, and empty-draft cleanup.
- `components/SnippetEditor.tsx`: code editing, save feedback, copy, and
  Archive Intelligence review.
- `components/CommandPalette.tsx`: keyboard-first actions and snippet search.
- `components/ArchiveMap.tsx`: interactive, language-grouped archive browsing.
- `components/SnippetEditor.tsx`: editor minimap, context metadata, font scaling,
  clipboard shortcut, and Archive Intelligence review.
- `components/LazySnippetRunner3D.tsx` and `SnippetRunner3D.tsx`: optional
  lazy-loaded 3D visualizer.

### Backend routes and persistence

- `GET /`, `GET /snippets/`, `GET /snippets/{snippet_id}`
- `POST /snippets/`, `PUT /snippets/{snippet_id}`,
  `DELETE /snippets/{snippet_id}`
- `POST /ai/analyze-snippet`
- SQLite snippet table through SQLModel. MongoDB is not used.

### Interaction patterns

- Snippet edits use debounced API saves plus browser-local unsaved recovery.
- Search is client-side over title, code, language, description, and tags.
- AI review is an explicit user action and normal snippet saving remains
  available when the AI service is offline.
- The Midnight/Aurora/Ember workspace palette and editor text size preference
  persist locally; the editor's code map provides direct line navigation.
- Midnight now uses the near-black liquid-glass surface system, with layered
  transparency and specular edges that retain contrast on mobile.

## Archive navigation and visual browsing

- `App.tsx` shares one filtered list between Sidebar, the result count and ArchiveMap. The command palette still searches the whole archive.
- `archiveNavigation.ts` keeps only pinned IDs and the last opened saved ID in a browser preference scoped to the API URL. Successful loads drop missing pins. Recovered drafts take precedence. Browsers with unavailable storage can still use in-memory navigation.
- Press `/` to reveal search, use the arrow keys to browse, press Enter to open and Escape to reset. Language and pin filters combine with the existing full-text search.
- `SnippetCard.tsx` samples line lengths for its miniature bar chart. The map ring counts visible snippets by language. Pick a language in the legend to filter and select it again to clear the language filter.
- These controls add no dependencies, API routes or database writes. Browser regression coverage uses a mocked API and accepts an optional `QA_CHROMIUM_PATH` executable.

## FastAPI deployment and 3D explorer

- Deploy only the four backend modules (main, database, models, ai_service) inside a backend directory, with the contents of backend/deploy/api, requirements.txt and vercel.json at the deployment root. Run the two statements in backend/deploy/schema.sql on an empty dedicated PostgreSQL database first. Use the production DATABASE_URL variable on the API project only. GET /health should report PostgreSQL. A 503 indicates missing configuration or database connectivity. Local development still uses the existing SQLite file.
- The frontend uses VITE_API_BASE_URL if configured. Otherwise production connects to the standalone Code_Arch API. Set CORS_ALLOW_ORIGINS on the API for additional approved frontend origins. Archive ownership is a random browser capability. Each origin/browser has a different archive. Clearing site data loses access. There is no account recovery or cross-device sign-in. Existing SQLite data is not imported. Never paste a database secret into client configuration.
- Local API tests use a disposable database. Run python -m unittest backend.test_archive with backend dependencies and httpx installed. The frontend checks are npm run qa:regression and, after npm run build, node qa-orbit.mjs from frontend. QA_CHROMIUM_PATH optionally selects a local Chromium executable.
- The 3D view groups consecutive lines into up to 96 sectors. Height tracks maximum trimmed line length, radius tracks leading whitespace, and the highlighted sector links to its first line. Snippets are no longer executed. The 2D fallback retains navigation when graphics are unavailable.

## Hosting

The Vercel project codearch serves https://codearch-blue.vercel.app from the repository root. Its sibling code-arch-api serves https://code-arch-api.vercel.app and uses Neon project patient-cake-82777810. Keep DATABASE_URL exclusively on the API. Netlify's codearc-hive site publishes a redirect only. A browser key is origin-specific, so a Netlify key does not transfer to Vercel.

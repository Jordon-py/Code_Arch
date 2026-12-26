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
- SQLModel uses PostgreSQL for the hosted archive and SQLite for local development.

### Interaction patterns

- Snippet edits use debounced API saves plus browser-local unsaved recovery.
- Search is client-side over title, code, language, description, and tags.
- AI review is an explicit user action and normal snippet saving remains
  available when the AI service is offline.
- The editor text size preference persists locally. Its code map provides direct line navigation.

### White and black glass

- The welcome screen and workspace share `Appearance.tsx`. The head script in `frontend/index.html` sets the initial appearance before paint. Keep its supported choices in sync with `useAppearance.ts`. A missing or unknown preference follows the device. Dark reuses the stored Midnight value so existing choices survive. Selecting the device setting removes just the appearance key.
- `glass.css` defines the two optical surfaces, syntax colors, contrast fallbacks and focus styles. Each theme loads one original WebP texture. `glassReflection.ts` positions an edge reflection on mouse movement. Reduced motion skips pointer tracking, reduced transparency removes the texture and blur, and forced colors use the native editor text.
- The input, Prism display and search marker share the gutter and map offsets in `components/codeMap.css`. Adjust all three together to keep horizontal scrolling aligned.
- Run `npm run build` and `node qa-glass.mjs` from `frontend` for appearance persistence, cross-tab changes, keyboard navigation, token contrast, small screens and accessibility preferences. The test intercepts archive requests and checks that changing appearance issues no writes. This UI update adds no API calls or database changes.

## Archive navigation and visual browsing

- `App.tsx` shares one filtered list between Sidebar, the result count and ArchiveMap. The command palette still searches the whole archive.
- `archiveNavigation.ts` keeps only pinned IDs and the last opened saved ID in a browser preference scoped to the API URL. Successful loads drop missing pins. Recovered drafts take precedence. Browsers with unavailable storage can still use in-memory navigation.
- Press `/` to reveal search, use the arrow keys to browse, press Enter to open and Escape to reset. Language and pin filters combine with the existing full-text search.
- `SnippetCard.tsx` samples line lengths for its miniature bar chart. The map ring counts visible snippets by language. Pick a language in the legend to filter and select it again to clear the language filter.
- These controls add no dependencies, API routes or database writes. Browser regression coverage uses a mocked API and accepts an optional `QA_CHROMIUM_PATH` executable.

## FastAPI deployment and 3D explorer

- Deploy only the four backend modules (main, database, models, ai_service) inside a backend directory, with the contents of backend/deploy/api, requirements.txt and vercel.json at the deployment root. Apply backend/deploy/schema.sql to the dedicated PostgreSQL database before starting the API. The table and index statements can be run again safely. Use the production DATABASE_URL variable on the API project only. GET /health should report PostgreSQL. A 503 indicates missing configuration or database connectivity. Local development still uses the existing SQLite file.
- The root vercel.json build command sets the public VITE_API_BASE_URL to https://code-arch-api.vercel.app so older environment settings cannot redirect production archive requests. Local Vite builds still accept a custom API base URL. Set CORS_ALLOW_ORIGINS on the API for additional approved frontend origins. Archive ownership is a random browser capability. Each origin/browser has a different archive. Clearing site data loses access. There is no account recovery or cross-device sign-in. Existing SQLite data is not imported. Never paste a database secret into client configuration.
- Local API tests use a disposable database. Run python -m unittest backend.test_archive with backend dependencies and httpx installed. The frontend checks are npm run qa:regression and, after npm run build, node qa-orbit.mjs from frontend. QA_CHROMIUM_PATH optionally selects a local Chromium executable.
- The 3D view groups consecutive lines into up to 96 sectors. Height tracks maximum trimmed line length, radius tracks leading whitespace, and the highlighted sector links to its first line. Snippets are no longer executed. The 2D fallback retains navigation when graphics are unavailable.

## Hosting

The Vercel project codearch serves https://codearch-blue.vercel.app from the repository root. Its sibling code-arch-api serves https://code-arch-api.vercel.app and uses Neon project patient-cake-82777810. Keep DATABASE_URL exclusively on the API. Netlify's codearc-hive site publishes a redirect only. A browser key is origin-specific, so a Netlify key does not transfer to Vercel.

## Editing, backups and mobile navigation

- The workspace now groups Editor, Archive map and 3D view together. On smaller screens, Library expands to reveal the same search, languages, pins and snippet list. The plus button creates a draft. Press / outside a field to search the archive.
- The empty screen offers a first draft or backup restore. Backup downloads versioned JSON containing snippet text, language, notes, tags and pin state. Each file is unencrypted, excludes cloud IDs and access keys, and should be kept private. Large archives split into independently restorable parts of up to 25 MiB each.
- Restore validates every entry locally before showing a preview. Confirming adds only distinct content through the existing POST endpoint. Exact copies are skipped even if their pin differs. Same-title edits remain separate. If the connection fails, reload and preview the file again to compare against current cloud data.
- Inside the editor, Ctrl or Cmd + F opens literal search. Enter and Shift + Enter cycle through results. Match case, Replace, Replace all and Undo replacement are available. Escape returns to the selected text. Both scroll axes use the same type metrics for the code, caret and match overlay.
- saveQueue.ts serializes writes per snippet within the current tab. Edits made while the initial POST is in flight are sent by PUT using its returned ID. The editor retains focus when a draft receives its ID. Browser recovery still has a single slot for an unassigned draft. For ordinary edits across tabs, the last write wins. History restores and clearing use a version check.
- From frontend, run npm run lint, npm run build, npm run qa:regression, node qa-studio.mjs and node qa-orbit.mjs. The browser suites use mock cloud responses. Set QA_SCREENSHOT_DIR for optional captures.

## Version history, code navigation and search

- On a saved snippet, choose **History** and **Start history**. The API snapshots the current code, title, language, notes and tags. Future edits that change content and in-place restores keep at most 12 saves per snippet, including the current one. Starting history twice has no extra effect. Existing snippets have no history until enabled.
- VersionHistory.tsx fetches a summary list, then requests the selected snapshot. Changes compares the editor with the proposed restore, with a full Preview available. versionDiff.ts bounds the alignment matrix to 500,000 cells and the rendered comparison to 200 rows. Open as copy uses the normal new-snippet workflow. Stop & clear keeps the current snippet. Deleting a snippet removes its revisions. Portable backups contain current content only.
- The five history routes live in backend/main.py. GET, POST and DELETE on /snippets/{id}/history list, start and clear history. GET /snippets/{id}/history/{version_id} previews a version. POST /snippets/{id}/history/{version_id}/restore restores it. Each route checks the parent archive owner. A stale expected_head on restore or clear returns HTTP 409. The editor can then refresh and compare the newer save.
- SnippetRevision in backend/models.py maps to snippet_revision. On PostgreSQL, mutations lock the parent snippet and commit the content, snapshot and retention cleanup together. The schema adds a cascading foreign key and an index on snippet_id and descending id. Deploy the schema before the API, verify /health reports PostgreSQL and history_limit 12, then publish the frontend.
- CodeMap.tsx samples up to 144 rows into five SVG paths, draws the visible line numbers, and marks the viewport, caret and local inspection findings. Hover to preview a line, click to move, or open Map to scrub and jump by number. Welcome.tsx uses the same renderer for a read-only example.
- Press Ctrl or Cmd + K and try `lang:python tag:api return`, `tag:api tag:logs` or `:42`. CommandPalette.tsx and commandSearch.ts search the loaded snippets and the active draft locally. Results include exact line excerpts, with more available in groups of 12. The command palette, code map and 3D view share the editor navigation logic.
- The backend suite covers owner isolation, retention, stale requests and rollback. Run `python -m unittest backend.test_archive` from the repository root. With backend/deploy/requirements.txt and httpx installed, run `npm run build` then `node qa-history.mjs` from frontend. This browser integration test starts FastAPI with an in-memory SQLite database and redirects snippet requests there. No cloud credentials are needed.

## Archive host changes

- Recovery keys now include the API URL, like navigation and browser access keys. Within the same API, reloading still recovers unsaved edits automatically. Older drafts without a recorded API stay in browser storage. Use **Backup → Review earlier drafts** or **Restore backup → Review earlier drafts** to inspect and add them as new copies. This prevents a reused ID from overwriting an unrelated snippet on the new service. The app does not send one service's access key to another.
- The history integration test checks the request origin before accepting the release. It also exercises a previous draft with a conflicting ID and checks that the original stays intact. For a deliberately different local build, set QA_API_URL to its expected API origin.

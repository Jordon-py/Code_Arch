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

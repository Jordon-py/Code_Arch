# CodeArch repository audit

## Architecture verified

- **Frontend:** React 19, TypeScript, Vite, custom CSS, and a lazy-loaded
  React Three Fiber visualizer in `frontend/src`.
- **API:** FastAPI routes and SQLModel contracts in `backend/main.py` and
  `backend/models.py`.
- **Persistence:** SQLite, configured in `backend/database.py`; there is no
  MongoDB or Express service in this checkout.
- **AI assistance:** `backend/ai_service.py` calls Ollama when configured and
  provides fallback analysis. The frontend calls it through
  `frontend/src/api/archiveIntelligence.ts`.
- **Deployment:** `vercel.json` builds and serves the frontend. The root
  `Procfile` invokes `npm start`, but the root package does not define a
  `start` script. No workflow definitions are checked into this source tree;
  repository-level CodeQL and Netlify checks are configured externally.

## Baseline weaknesses and changes

| Area | Before | Change |
| --- | --- | --- |
| Navigation | Search and snippet selection were sidebar-only; no global action launcher. | Added a keyboard-accessible command palette (`Ctrl/⌘ K`) and `/` search shortcut. |
| Search | Matched only title and language. | Search now includes code, description, and tags in the sidebar, command palette, and map. |
| Save safety | Save depended on explicit save/blur; edits could disappear on reload. | Debounced autosave, version checks against stale responses, local recovery records, and a visible retry for failed writes. |
| Recovery UX | Initial API failures and empty archives had no useful guidance. | Added loading, empty, retryable API error, and failed-save recovery states. |
| Workspace adaptation | No distraction-free editor state. | Added persisted focus mode with an in-workspace exit control. |
| Archive discovery | Snippets were presented as a flat list, while the 3D view was a separate demo. | Added an interactive language-cluster map whose snippet nodes open the editor. |
| Visual consistency | Color values and surface treatments were scattered; no coherent app-wide LCH tokens. | Centralized core palette, contrast, surfaces, focus ring, spacing, and responsive map/command styles in `frontend/src/index.css`. |

## Implementation and verification

The five functional improvements are command navigation, autosave and local
recovery, full-content search, contextual loading/empty/error guidance, and
persistent focus mode. The two visual improvements are the LCH-centered
responsive design system and the interactive language-cluster archive map.

The follow-up refinement adds three frontend treatments: selectable Midnight,
Aurora, and Ember palettes; a clickable code minimap; and an editable snippet
context inspector. It also adds a remembered editor text-size control and
`Ctrl/⌘ Shift C` copy shortcut with accessible feedback.

The latest layout pass makes Midnight a near-black liquid-glass workspace,
using translucent layered surfaces, specular edge highlights, restrained
background lighting, and reduced blur on mobile to balance depth and clarity.

`frontend/qa-regression.mjs` exercises those behaviors in Chromium using a
mocked API, including desktop/mobile viewport checks and reduced-motion
preferences. Run it with `npm --prefix frontend run qa:regression`. Build and
lint commands are `npm run build` and `npm run lint` at the repository root.

## Remaining risks and recommended follow-up

- The Three.js visualizer's production chunk is about 951 kB minified. It is
  lazy-loaded, but still triggers Vite's large-chunk warning when built.
- Production API hosting and `VITE_API_BASE_URL` are not configured in this
  repository. Confirm the deployment topology before setting the production
  URL; do not point it at a development/local service.
- The `Procfile` startup command currently has no matching root `start` script.
- Backend production hosting and API URL configuration are not defined here.
- The repository build's npm install reported 24 advisories in the existing
  dependency tree (1 low, 12 moderate, 9 high, 2 critical). This feature branch
  adds no dependencies; triage and remediation should be a separate change.

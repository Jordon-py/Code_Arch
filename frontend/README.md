# Code_Arch

Code_Arch is a premium snippet-archive workspace with a React/Vite frontend and a shared snippets backend.

## Architecture

- `frontend/api/_lib/*.cjs` is the canonical backend path for snippet persistence, schema, and database connectivity.
- `frontend/api/snippets/*` is the deployed Vercel API surface.
- `server/` is now a local Express adapter that reuses the same canonical backend modules instead of maintaining duplicate CRUD logic.
- `frontend/src/services/snippetApi.js` targets `/api/snippets` by default, and local Vite dev proxies `/api` to the Express adapter on port `5000`.

## Local development

1. Start the local API from `server/` with a valid `MONGO_URI`.
2. Start the frontend from `frontend/` with `npm run dev`.
3. The frontend will talk to the local Express adapter through the Vite `/api` proxy, while production uses the same route via Vercel functions.

## Validation

- `npm run build` in `frontend`
- import/require smoke checks for `frontend/api/snippets/*` and `frontend/api/_lib/snippetService.cjs`

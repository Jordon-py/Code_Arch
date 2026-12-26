# CodeArch

CodeArch is a React, TypeScript, and Vite workspace for saving, reviewing, and
reusing code snippets. The frontend talks to the FastAPI service in `../backend`.

## Run locally

From the repository root, install the frontend dependencies with
`npm --prefix frontend ci`, then run `npm run dev`. Start the API separately
with `npm run backend:dev`; it listens on `http://127.0.0.1:8000` by default.
Set `VITE_API_BASE_URL` when the API is hosted elsewhere.

## Workspace shortcuts and features

- Press `Ctrl/⌘ K` to open quick actions and search saved snippets.
- Press `/` outside an input to focus archive search. Search includes code,
  title, language, description, and tags.
- Press `Ctrl/⌘ Shift C` from the editor to copy the full snippet.
- Snippets save automatically after a short pause. An unsaved draft is also
  kept in browser storage and restored after a reload.
- Focus mode hides the archive sidebar and remembers the preference locally.
- Choose **Light** (white glass) or **Dark** (black glass) with the sun and moon
  buttons on the welcome screen or workspace toolbar. The arrow opens **Use
  device setting**, **Aurora**, and **Ember**. Explicit choices sync across
  tabs on the same site. Your existing Midnight choice opens Dark.
- Open **Snippet context** to edit searchable description and tag metadata.
- Duplicate a snippet from the editor to make a separately saved copy with its
  language, code, description, and tags intact.
- Open **Code health** for a private, in-browser scan of common cleanup and
  debugging issues. Findings link directly to their source lines; this
  lightweight heuristic is not a substitute for a language-specific linter.
- Use the editor's code map to jump to a line, and its `−` / `+` controls to
  adjust and remember editor text size.
- The archive map groups snippets by language; select any node to open it.
- The editor retains the explicit save shortcut `Ctrl/⌘ S`.

## Verification

Run `npm run build` and `npm run lint` from the repository root. The browser
regression suite uses the existing Playwright dependency:

```sh
npm --prefix frontend run qa:regression
(cd frontend && node qa-glass.mjs)
```

Install the matching Playwright browser once with
`npx --prefix frontend playwright install chromium` if it is not already
available on the machine.

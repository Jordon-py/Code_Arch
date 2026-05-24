# Code_Archive Ollama/FastAPI Correctness Report

## Verdict

`main.py` is structurally close. The uploaded `ai_service.py` is not safe to run because it has syntax errors, circular/relative imports, an incorrect Ollama host default, a missing public function expected by `main.py`, and a mixed async/sync call path.

## Corrected design

- `main.py` owns FastAPI routes and database session dependencies.
- `ai_service.py` owns prompt construction, duplicate detection, Ollama I/O, validation, fallback, and normalization.
- The public contract stays: `analyze_snippet_with_ollama(request, snippets)`.
- The Ollama model default stays: `gemma4:31b-cloud`.

## Local run

```powershell
pip install fastapi uvicorn sqlmodel python-dotenv
uvicorn backend.main:app --reload
```

## Ollama local setup

```powershell
ollama serve
```

Environment:

```powershell
$env:OLLAMA_BASE_URL="http://127.0.0.1:11434"
$env:OLLAMA_MODEL="gemma4:31b-cloud"
$env:OLLAMA_TIMEOUT_SECONDS="45"
```

## Frontend CORS

For Vite:

```powershell
$env:CORS_ALLOW_ORIGINS="http://localhost:5173,http://127.0.0.1:5173"
$env:CORS_ALLOW_CREDENTIALS="false"
```

If you need cookies/auth credentials, set explicit origins and set `CORS_ALLOW_CREDENTIALS=true`.

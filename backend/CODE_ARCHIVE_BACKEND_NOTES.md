# Code_Archive Backend: Clean Structure Notes

## Purpose

This backend stores reusable code snippets in SQLite and sends snippets to Ollama for local-first AI analysis. The refactor keeps the same Ollama model default, but fixes the model/database contract so SQLModel can actually create and persist the `snippet` table.

## File responsibilities

| File | Responsibility |
|---|---|
| `models.py` | SQLModel table model plus API request/response contracts. |
| `database.py` | SQLite engine, table creation, and request-scoped DB sessions. |
| `ai_service.py` | Ollama prompt building, structured JSON parsing, duplicate detection, fallback analysis. |
| `main.py` | FastAPI app, CORS middleware, CRUD routes, AI analysis route. |

## Key fix

The original `Snippet` model inherited from Pydantic `BaseModel`, but `database.py` used `SQLModel.metadata.create_all(engine)` and route handlers used `session.add(db_snippet)`. Those database operations require a SQLModel table class:

```python
class Snippet(SnippetBase, table=True):
    id: int | None = Field(default=None, primary_key=True)
```

## Run locally

```powershell
pip install fastapi uvicorn sqlmodel python-dotenv
uvicorn backend.main:app --reload
```

## Ollama environment

```powershell
$env:OLLAMA_BASE_URL="http://127.0.0.1:11434"
$env:OLLAMA_MODEL="gemma4:31b-cloud"
$env:OLLAMA_TIMEOUT_SECONDS="45"
```

## Quick smoke test

```powershell
curl.exe -X POST http://127.0.0.1:8000/snippets/ `
  -H "Content-Type: application/json" `
  -d '{"title":"Hello API","code":"print(\"hello\")","language":"python","description":"test","tags":"python,test"}'
```

Then open:

```text
http://127.0.0.1:8000/docs
```

## Notes

- `SnippetUpdate` uses optional fields so PUT requests can act like safe partial updates.
- `SnippetAnalysisResponse.improved_code` can be `null`, because fallback mode does not generate improved code.
- `ai_service.py` no longer owns a FastAPI app; that avoids having two competing app instances.
- Existing local SQLite databases may need a proper migration if old columns differ beyond the lightweight `tags` column check.

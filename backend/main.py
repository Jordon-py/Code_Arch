"""Code_Archive FastAPI application.

Top-level flow:
1. The app starts and creates any missing SQLite tables through SQLModel.
2. CRUD endpoints read/write snippets through one database session per request.
3. The AI endpoint loads recent snippets as context and delegates analysis to
   ``ai_service.analyze_snippet_with_ollama``.
4. ``ai_service`` either returns structured Ollama output or deterministic fallback
   metadata if the Ollama API is unavailable.

Run locally from the repository root:
    uvicorn backend.main:app --reload

Core environment variables:
    OLLAMA_BASE_URL=http://127.0.0.1:11434
    OLLAMA_MODEL=gemma4:31b-cloud
    OLLAMA_TIMEOUT_SECONDS=45
    CORS_ALLOW_ORIGINS=http://localhost:5173,http://localhost:3000
    CORS_ALLOW_CREDENTIALS=false
"""

from __future__ import annotations

import os
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import Session, select

from backend.ai_service import analyze_snippet_with_ollama
from backend.database import create_db_and_tables, get_session
from backend.models import (
    Snippet,
    SnippetAnalysisRequest,
    SnippetAnalysisResponse,
    SnippetCreate,
    SnippetRead,
    SnippetUpdate,
)


def csv_env(name: str, default: str) -> list[str]:
    """Read a comma-separated environment variable into a clean list."""
    value = os.getenv(name, default)
    return [item.strip() for item in value.split(",") if item.strip()]


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Create local database tables before the API begins serving requests."""
    create_db_and_tables()
    yield


app = FastAPI(title="Code_Archive API", lifespan=lifespan)

cors_origins = csv_env("CORS_ALLOW_ORIGINS", "*")
cors_allow_credentials = os.getenv("CORS_ALLOW_CREDENTIALS", "false").lower() == "true"

if cors_origins == ["*"] and cors_allow_credentials:
    raise RuntimeError(
        "Invalid CORS config: credentials cannot be enabled when CORS_ALLOW_ORIGINS='*'. "
        "Set explicit origins or set CORS_ALLOW_CREDENTIALS=false."
    )

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=cors_allow_credentials,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def read_root() -> dict[str, str]:
    return {"status": "ok", "service": "Code_Archive API"}


@app.post("/snippets/", response_model=SnippetRead)
def create_snippet(snippet: SnippetCreate, session: Session = Depends(get_session)):
    db_snippet = Snippet.model_validate(snippet)
    session.add(db_snippet)
    session.commit()
    session.refresh(db_snippet)
    return db_snippet


@app.get("/snippets/", response_model=list[SnippetRead])
def read_snippets(offset: int = 0, limit: int = 100, session: Session = Depends(get_session)):
    limit = min(max(limit, 1), 500)
    return session.exec(select(Snippet).offset(offset).limit(limit)).all()


@app.get("/snippets/{snippet_id}", response_model=SnippetRead)
def read_snippet(snippet_id: int, session: Session = Depends(get_session)):
    snippet = session.get(Snippet, snippet_id)
    if not snippet:
        raise HTTPException(status_code=404, detail="Snippet not found")
    return snippet


@app.put("/snippets/{snippet_id}", response_model=SnippetRead)
def update_snippet(
    snippet_id: int,
    snippet: SnippetUpdate,
    session: Session = Depends(get_session),
):
    db_snippet = session.get(Snippet, snippet_id)
    if not db_snippet:
        raise HTTPException(status_code=404, detail="Snippet not found")

    update_data = snippet.model_dump(exclude_unset=True)
    if not update_data:
        raise HTTPException(status_code=400, detail="No update fields provided")

    for key, value in update_data.items():
        setattr(db_snippet, key, value)

    session.add(db_snippet)
    session.commit()
    session.refresh(db_snippet)
    return db_snippet


@app.delete("/snippets/{snippet_id}")
def delete_snippet(snippet_id: int, session: Session = Depends(get_session)) -> dict[str, bool]:
    snippet = session.get(Snippet, snippet_id)
    if not snippet:
        raise HTTPException(status_code=404, detail="Snippet not found")

    session.delete(snippet)
    session.commit()
    return {"ok": True}


@app.post("/ai/analyze-snippet", response_model=SnippetAnalysisResponse)
def analyze_snippet(
    request: SnippetAnalysisRequest,
    session: Session = Depends(get_session),
):
    snippets = session.exec(select(Snippet).limit(100)).all()
    return analyze_snippet_with_ollama(request, snippets)

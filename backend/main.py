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
import hashlib
import re
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Header, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import Session, select
from sqlalchemy.exc import SQLAlchemyError
from fastapi.responses import JSONResponse

from backend.ai_service import analyze_snippet_with_ollama
from backend.database import create_db_and_tables, get_session, hosted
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

cors_origins = csv_env("CORS_ALLOW_ORIGINS", (
    "https://deploy-preview-9--codearc-hive.netlify.app,https://codearc-hive.netlify.app,"
    "https://codearch-blue.vercel.app" if hosted else "http://localhost:5173,http://127.0.0.1:5173"
))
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


@app.middleware("http")
async def no_cache(request: Request, call_next):
    length = request.headers.get("content-length", "0")
    if not length.isdecimal() or len(length) > 10 or int(length) > 1048576:
        return JSONResponse({"detail": "Request too large"}, status_code=413)
    response = await call_next(request)
    response.headers["Cache-Control"] = "private, no-store"
    return response


@app.exception_handler(SQLAlchemyError)
async def unavailable(request: Request, exc: SQLAlchemyError):
    return JSONResponse({"detail": "Database unavailable"}, status_code=503)


def archive_owner(authorization: str | None = Header(default=None)) -> str | None:
    """A browser-held random capability separates cloud archives. Never store it verbatim."""
    if not hosted:
        return None
    if not authorization or not re.fullmatch(r"Bearer [a-f0-9]{64}", authorization):
        raise HTTPException(401, "Archive key required")
    return hashlib.sha256(authorization[7:].encode()).hexdigest()


def owned(session: Session, snippet_id: int, owner: str | None):
    row = session.exec(select(Snippet).where(
        Snippet.id == snippet_id, Snippet.owner_digest == owner
    )).first()
    if row is None:
        raise HTTPException(404, "Snippet not found")
    return row


@app.get("/health")
def readiness(session: Session = Depends(get_session)):
    session.exec(select(Snippet.id, Snippet.owner_digest).limit(1)).first()
    return {"status": "ok", "database": session.get_bind().dialect.name}


@app.get("/")
def read_root() -> dict[str, str]:
    return {"status": "ok", "service": "Code_Archive API"}


@app.post("/snippets/", response_model=SnippetRead)
def create_snippet(snippet: SnippetCreate, session: Session = Depends(get_session), owner: str | None = Depends(archive_owner)):
    db_snippet = Snippet.model_validate(snippet)
    db_snippet.owner_digest = owner
    session.add(db_snippet)
    session.commit()
    session.refresh(db_snippet)
    return db_snippet


@app.get("/snippets/", response_model=list[SnippetRead])
def read_snippets(offset: int = 0, limit: int = 100, session: Session = Depends(get_session), owner: str | None = Depends(archive_owner)):
    limit = min(max(limit, 1), 500)
    return session.exec(select(Snippet).where(Snippet.owner_digest == owner).order_by(Snippet.id.desc()).offset(max(0, offset)).limit(limit)).all()


@app.get("/snippets/{snippet_id}", response_model=SnippetRead)
def read_snippet(snippet_id: int, session: Session = Depends(get_session), owner: str | None = Depends(archive_owner)):
    snippet = owned(session, snippet_id, owner)
    return snippet


@app.put("/snippets/{snippet_id}", response_model=SnippetRead)
def update_snippet(
    snippet_id: int,
    snippet: SnippetUpdate,
    session: Session = Depends(get_session), owner: str | None = Depends(archive_owner),
):
    db_snippet = owned(session, snippet_id, owner)

    update_data = snippet.model_dump(exclude_unset=True)
    if not update_data:
        raise HTTPException(status_code=400, detail="No update fields provided")

    if any(update_data.get(field, "") is None for field in ("title", "language", "code")):
        raise HTTPException(422, "Required fields cannot be null")
    for key, value in update_data.items():
        setattr(db_snippet, key, value)

    session.add(db_snippet)
    session.commit()
    session.refresh(db_snippet)
    return db_snippet


@app.delete("/snippets/{snippet_id}")
def delete_snippet(snippet_id: int, session: Session = Depends(get_session), owner: str | None = Depends(archive_owner)) -> dict[str, bool]:
    snippet = owned(session, snippet_id, owner)

    session.delete(snippet)
    session.commit()
    return {"ok": True}


@app.post("/ai/analyze-snippet", response_model=SnippetAnalysisResponse)
def analyze_snippet(
    request: SnippetAnalysisRequest,
    session: Session = Depends(get_session), owner: str | None = Depends(archive_owner),
):
    snippets = session.exec(select(Snippet).where(Snippet.owner_digest == owner).limit(100)).all()
    return analyze_snippet_with_ollama(request, snippets)

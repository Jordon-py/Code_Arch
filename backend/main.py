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
from sqlalchemy import delete
from sqlalchemy.exc import SQLAlchemyError
from fastapi.responses import JSONResponse

from backend.ai_service import analyze_snippet_with_ollama
from backend.database import create_db_and_tables, get_session, hosted
from backend.models import (
    Snippet,
    SnippetAnalysisRequest,
    SnippetAnalysisResponse,
    ExpectedVersion,
    RevisionList,
    RevisionSummary,
    SnippetBase,
    SnippetCreate,
    SnippetRevision,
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


def owned(session: Session, snippet_id: int, owner: str | None, *, lock: bool = False):
    query = select(Snippet).where(Snippet.id == snippet_id, Snippet.owner_digest == owner)
    # Serialize writes on the parent, including the first version and history deletion.
    row = session.exec(query.with_for_update() if lock else query).first()
    if row is None:
        raise HTTPException(404, "Snippet not found")
    return row


@app.get("/health")
def readiness(session: Session = Depends(get_session)):
    session.exec(select(Snippet.id, Snippet.owner_digest).limit(1)).first()
    session.exec(select(SnippetRevision.id).limit(1)).first()
    return {"status": "ok", "database": session.get_bind().dialect.name, "history_limit": HISTORY_LIMIT}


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
    db_snippet = owned(session, snippet_id, owner, lock=True)

    update_data = snippet.model_dump(exclude_unset=True)
    if not update_data:
        raise HTTPException(status_code=400, detail="No update fields provided")

    if any(update_data.get(field, "") is None for field in ("title", "language", "code")):
        raise HTTPException(422, "Required fields cannot be null")
    if all(getattr(db_snippet, key) == value for key, value in update_data.items()):
        return db_snippet
    tracking = latest_id(session, snippet_id) is not None
    for key, value in update_data.items():
        setattr(db_snippet, key, value)

    if tracking:
        record_version(session, db_snippet, "edit")
    session.commit()
    session.refresh(db_snippet)
    return db_snippet


@app.delete("/snippets/{snippet_id}")
def delete_snippet(snippet_id: int, session: Session = Depends(get_session), owner: str | None = Depends(archive_owner)) -> dict[str, bool]:
    snippet = owned(session, snippet_id, owner, lock=True)
    # SQLite may have foreign keys disabled. PostgreSQL cascades from the parent.
    if session.get_bind().dialect.name == "sqlite":
        session.exec(delete(SnippetRevision).where(SnippetRevision.snippet_id == snippet_id))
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


HISTORY_LIMIT = 12


def latest_id(session: Session, snippet_id: int) -> int | None:
    return session.exec(select(SnippetRevision.id).where(
        SnippetRevision.snippet_id == snippet_id
    ).order_by(SnippetRevision.id.desc()).limit(1)).first()


def require_head(session: Session, snippet_id: int, expected: int):
    if latest_id(session, snippet_id) != expected:
        raise HTTPException(409, "Version history changed. Refresh before continuing.")


def record_version(session: Session, row: Snippet, kind: str):
    """The edit, its snapshot and retention limit all commit or roll back together."""
    fields = SnippetBase.model_validate(row).model_dump()
    lines = len(re.split(r"\r\n?|\n", row.code)) if row.code else 0
    session.add(SnippetRevision(snippet_id=row.id, kind=kind, lines=lines, **fields))
    session.flush()
    expired = select(SnippetRevision.id).where(
        SnippetRevision.snippet_id == row.id
    ).order_by(SnippetRevision.id.desc()).offset(HISTORY_LIMIT)
    session.exec(delete(SnippetRevision).where(SnippetRevision.id.in_(expired))
                 .execution_options(synchronize_session=False))


def version_list(session: Session, row: Snippet) -> RevisionList:
    columns = select(SnippetRevision.id, SnippetRevision.saved_at, SnippetRevision.kind, SnippetRevision.lines)
    recent = session.exec(columns.where(SnippetRevision.snippet_id == row.id)
                          .order_by(SnippetRevision.id.desc()).limit(HISTORY_LIMIT))
    versions = [RevisionSummary(id=key, saved_at=when, kind=kind, lines=lines)
                for key, when, kind, lines in recent]
    return RevisionList(current=SnippetRead.model_validate(row), versions=versions)


def get_version(session: Session, snippet_id: int, version_id: int) -> SnippetRevision:
    version = session.exec(select(SnippetRevision).where(
        SnippetRevision.snippet_id == snippet_id, SnippetRevision.id == version_id
    )).first()
    if version is None:
        raise HTTPException(404, "Version not found")
    return version


@app.get("/snippets/{snippet_id}/history", response_model=RevisionList)
def read_history(snippet_id: int, session: Session = Depends(get_session), owner: str | None = Depends(archive_owner)):
    return version_list(session, owned(session, snippet_id, owner, lock=True))


@app.post("/snippets/{snippet_id}/history", response_model=RevisionList)
def start_history(snippet_id: int, session: Session = Depends(get_session), owner: str | None = Depends(archive_owner)):
    row = owned(session, snippet_id, owner, lock=True)
    if latest_id(session, snippet_id) is None:
        record_version(session, row, "initial")
    result = version_list(session, row)
    session.commit()
    return result


@app.get("/snippets/{snippet_id}/history/{version_id}", response_model=SnippetBase)
def preview_version(snippet_id: int, version_id: int, session: Session = Depends(get_session),
                    owner: str | None = Depends(archive_owner)):
    owned(session, snippet_id, owner)
    return get_version(session, snippet_id, version_id)


@app.post("/snippets/{snippet_id}/history/{version_id}/restore", response_model=SnippetRead)
def restore_version(snippet_id: int, version_id: int, expected: ExpectedVersion,
                    session: Session = Depends(get_session), owner: str | None = Depends(archive_owner)):
    row = owned(session, snippet_id, owner, lock=True)
    require_head(session, snippet_id, expected.expected_head)
    version = get_version(session, snippet_id, version_id)
    fields = SnippetBase.model_validate(version).model_dump()
    if any(getattr(row, key) != value for key, value in fields.items()):
        row.sqlmodel_update(fields)
        record_version(session, row, "restore")
    result = SnippetRead.model_validate(row)
    session.commit()
    return result


@app.delete("/snippets/{snippet_id}/history")
def clear_history(snippet_id: int, expected_head: int, session: Session = Depends(get_session),
                  owner: str | None = Depends(archive_owner)):
    owned(session, snippet_id, owner, lock=True)
    require_head(session, snippet_id, expected_head)
    session.exec(delete(SnippetRevision).where(SnippetRevision.snippet_id == snippet_id))
    session.commit()
    return {"ok": True}

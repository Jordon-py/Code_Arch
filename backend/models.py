"""Code_Archive data contracts and database table models.

This module intentionally separates three responsibilities:
1. Database table model: ``Snippet`` maps to the SQLite ``snippet`` table.
2. API request/response models: create, update, read, and AI-analysis payloads.
3. Safe defaults: optional update fields and list ``default_factory`` values prevent
   accidental overwrites and shared mutable defaults.

Why this matters:
- ``database.py`` uses ``SQLModel.metadata.create_all(...)``. That only works when
  persisted models inherit from ``SQLModel`` and declare ``table=True``.
- The frontend/API should not send database-only fields like ``id`` and
  ``created_at`` when creating a snippet.
- Partial updates should not require resending the whole snippet.
"""

from __future__ import annotations

from datetime import datetime, timezone

from sqlmodel import Field, SQLModel


def utc_now() -> datetime:
    """Return a timezone-aware UTC timestamp for new database rows."""
    return datetime.now(timezone.utc)


class SnippetBase(SQLModel):
    """Shared snippet fields used by create/read/table schemas."""

    title: str = Field(default="", index=True)
    code: str = Field(max_length=262144)
    language: str = Field(default="code", index=True)
    description: str | None = None
    tags: str | None = Field(default=None, description="Comma-separated or JSON-encoded tag string.")


class Snippet(SnippetBase, table=True):
    """SQLModel table mapped to the local SQLite snippet archive."""

    __tablename__ = "snippet"

    # EDUCATIONAL NOTE 1: ``table=True`` turns this class into ORM metadata;
    # without it, SQLModel has no table to create and ``session.add()`` will fail.
    id: int | None = Field(default=None, primary_key=True)
    owner_digest: str | None = Field(default=None, index=True)
    created_at: datetime = Field(default_factory=utc_now, nullable=False)


class SnippetCreate(SnippetBase):
    """Request body for creating a snippet."""

    pass


class SnippetUpdate(SQLModel):
    """Request body for partial snippet updates.

    All fields are optional so a caller can patch one field without overwriting
    the rest of the saved snippet.
    """

    title: str | None = None
    code: str | None = Field(default=None, max_length=262144)
    language: str | None = None
    description: str | None = None
    tags: str | None = None


class SnippetRead(SnippetBase):
    """Response body returned to the frontend for stored snippets."""

    id: int
    created_at: datetime


class SnippetAnalysisRequest(SQLModel):
    """Request body for AI-powered snippet analysis."""

    id: int | None = None
    title: str = ""
    code: str = Field(max_length=262144)
    language: str = ""
    description: str | None = None
    tags: str | None = None


class SnippetAnalysisResponse(SQLModel):
    """Normalized response contract expected from Ollama or local fallback analysis."""

    suggested_title: str = "Untitled Snippet"
    summary: str = ""
    tags: list[str] = Field(default_factory=list)
    use_case: str = ""
    risks: list[str] = Field(default_factory=list)
    language: str = "code"
    previous_code: str = ""
    improved_code: str | None = None
    duplicate_hint: str | None = None
    source: str = "ollama"


class SnippetRevision(SnippetBase, table=True):
    """One complete opt-in snapshot. Ownership is inherited through the parent snippet."""

    __tablename__ = "snippet_revision"
    __table_args__ = {"sqlite_autoincrement": True}

    id: int | None = Field(default=None, primary_key=True)
    snippet_id: int = Field(foreign_key="snippet.id", ondelete="CASCADE", index=True)
    saved_at: datetime = Field(default_factory=utc_now)
    kind: str
    lines: int


class RevisionSummary(SQLModel):
    """List versions without downloading every stored copy of the source."""

    id: int
    saved_at: datetime
    kind: str
    lines: int


class RevisionList(SQLModel):
    current: SnippetRead
    versions: list[RevisionSummary]


class ExpectedVersion(SQLModel):
    """Reject destructive changes when a different tab has saved a newer version."""

    expected_head: int

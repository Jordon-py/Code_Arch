"""Database setup for the Code_Archive FastAPI backend.

Responsibilities:
- Build a SQLite URL next to this backend code.
- Create a reusable SQLModel engine.
- Create tables at application startup.
- Yield one session per request through FastAPI dependency injection.

This file stays intentionally small: route logic belongs in ``main.py`` and data
shape definitions belong in ``models.py``.
"""

from pathlib import Path

# Importing models registers SQLModel table metadata before create_all() runs.
from backend import models  # noqa: F401
from sqlmodel import SQLModel, Session, create_engine

sqlite_file_name = Path(__file__).resolve().parent / "database.db"
sqlite_url = f"sqlite:///{sqlite_file_name.as_posix()}"

engine = create_engine(
    sqlite_url,
    echo=False,
    connect_args={"check_same_thread": False},
)


def create_db_and_tables() -> None:
    """Create database tables declared with SQLModel ``table=True``."""
    SQLModel.metadata.create_all(engine)
    ensure_schema_columns()


def ensure_schema_columns() -> None:
    """Apply tiny non-destructive SQLite migrations for older local databases."""
    with engine.begin() as connection:
        table_exists = connection.exec_driver_sql(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='snippet'"
        ).first()
        if not table_exists:
            return

        columns = {
            row[1]
            for row in connection.exec_driver_sql("PRAGMA table_info(snippet)").fetchall()
        }

        # EDUCATIONAL NOTE 2: SQLite's ALTER TABLE can safely add missing columns,
        # but it cannot easily change existing column types without a real migration tool.
        if "tags" not in columns:
            connection.exec_driver_sql("ALTER TABLE snippet ADD COLUMN tags VARCHAR")


def get_session():
    """FastAPI dependency that gives each request its own database session."""
    with Session(engine) as session:
        yield session

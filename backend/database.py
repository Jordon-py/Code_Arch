"""Use PostgreSQL in the cloud and preserve the existing SQLite archive locally."""
import os
import re
from pathlib import Path

from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError
from sqlalchemy.pool import NullPool
from sqlmodel import SQLModel, Session, create_engine

from backend import models  # noqa: F401

def postgres_url(raw: str):
    """Accept the URL, a dotenv assignment or the quoted URL copied from Neon psql."""
    match = re.search(r"""postgres(?:ql)?(?:\+psycopg)?://[^'\s"<>]+""", raw)
    if not match:
        return None
    try:
        parsed = make_url(match.group())
    except (ValueError, ArgumentError):
        return None
    if not (parsed.username and parsed.password and parsed.host and parsed.database):
        return None
    return parsed


url = os.environ.get("DATABASE_URL", "").strip()
hosted = bool(os.getenv("VERCEL")) or bool(url)
parsed = postgres_url(url)
if parsed:
    # Avoid accumulating idle connections across serverless instances.
    engine = create_engine(parsed.set(drivername="postgresql+psycopg"), poolclass=NullPool,
                           connect_args={"connect_timeout": 8}, hide_parameters=True)
elif hosted:
    engine = None
else:
    path = Path(__file__).with_name("database.db")
    engine = create_engine(f"sqlite:///{path}", connect_args={"check_same_thread": False})


def create_db_and_tables():
    """Cloud schema is provisioned before deploying. Local legacy records stay local."""
    if hosted:
        return
    SQLModel.metadata.create_all(engine)
    with engine.begin() as conn:
        columns = {row[1] for row in conn.exec_driver_sql("PRAGMA table_info(snippet)")}
        for column in ("tags", "owner_digest"):
            if column not in columns:
                conn.exec_driver_sql(f"ALTER TABLE snippet ADD COLUMN {column} VARCHAR")


def get_session():
    from fastapi import HTTPException
    if engine is None:
        raise HTTPException(503, "Database configuration required")
    with Session(engine) as session:
        yield session

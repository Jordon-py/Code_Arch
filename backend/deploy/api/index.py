"""Vercel ASGI entry point for the standalone API deployment."""
from backend.main import app

__all__ = ["app"]

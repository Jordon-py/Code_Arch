"""Exercise FastAPI against a disposable database without using real archive credentials."""
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import SQLModel, create_engine

from backend import database, main


class ArchiveTest(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
        SQLModel.metadata.create_all(engine)
        self.addCleanup(engine.dispose)
        for target, name, value in (
            (database, "engine", engine), (database, "hosted", True), (main, "hosted", True)
        ):
            self.enterContext(patch.object(target, name, value))
        self.api = self.enterContext(TestClient(main.app))
        self.alice = {"Authorization": "Bearer " + "a" * 64}
        self.bob = {"Authorization": "Bearer " + "b" * 64}

    def test_private_crud(self):
        api = self.api
        self.assertEqual(api.get("/health").status_code, 200)
        self.assertEqual(api.get("/snippets/").status_code, 401)
        self.assertEqual(api.get("/snippets/", headers={"Authorization": "Bearer bad"}).status_code, 401)
        payload = {"title": "Demo", "language": "python", "code": "print(42)"}
        response = api.post("/snippets/", json=payload, headers=self.alice)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertNotIn("owner_digest", response.json())
        self.assertIn("no-store", response.headers["cache-control"])
        path = "/snippets/" + str(response.json()["id"])
        self.assertEqual(api.get("/snippets/", headers=self.bob).json(), [])
        for method in ("GET", "PUT", "DELETE"):
            self.assertEqual(api.request(method, path, headers=self.bob, json=payload).status_code, 404)
        self.assertEqual(api.put(path, json={"code": None}, headers=self.alice).status_code, 422)
        self.assertEqual(api.put(path, json={"title": "Edited"}, headers=self.alice).status_code, 200)
        self.assertEqual(api.get(path, headers=self.alice).json()["title"], "Edited")
        self.assertEqual(api.delete(path, headers=self.alice).status_code, 200)
        self.assertEqual(api.get(path, headers=self.alice).status_code, 404)

    def test_missing_config(self):
        with patch.object(database, "engine", None):
            self.assertEqual(self.api.get("/health").status_code, 503)

    def test_connection_format(self):
        example = "postgresql://example:example@localhost/neondb?sslmode=require"
        for raw in (example, "psql '" + example + "'", "DATABASE_URL=" + example):
            self.assertEqual(database.postgres_url(raw).database, "neondb")
        self.assertIsNone(database.postgres_url("incomplete"))

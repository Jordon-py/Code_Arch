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

    def make_snippet(self):
        response = self.api.post("/snippets/", headers=self.alice,
                                 json={"title": "Draft", "language": "python", "code": "alpha\r\nbeta"})
        return "/snippets/" + str(response.json()["id"])

    def test_history_is_optional_and_restorable(self):
        route = self.make_snippet()
        history = route + "/history"
        self.api.put(route, headers=self.alice, json={"tags": "api"})
        self.assertEqual(self.api.get(history, headers=self.alice).json()["versions"], [])
        initial = self.api.post(history, headers=self.alice).json()["versions"]
        self.assertEqual(self.api.post(history, headers=self.alice).json()["versions"], initial)
        self.assertEqual(initial[0]["lines"], 2)
        self.assertNotIn("code", initial[0])
        self.api.put(route, headers=self.alice, json={"tags": "api"})
        self.assertEqual(self.api.get(history, headers=self.alice).json()["versions"], initial)
        previous = history + "/" + str(initial[0]["id"])
        detail = self.api.get(previous, headers=self.alice).json()
        self.assertEqual(set(detail), {"code", "title", "tags", "description", "language"})
        self.api.put(route, headers=self.alice, json={"code": "gamma", "description": "change", "tags": None})
        entries = self.api.get(history, headers=self.alice).json()["versions"]
        self.assertEqual(len(entries), 2)
        stale = {"expected_head": initial[0]["id"]}
        self.assertEqual(self.api.post(previous + "/restore", headers=self.alice, json=stale).status_code, 409)
        self.assertEqual(self.api.delete(history, headers=self.alice, params=stale).status_code, 409)
        restored = self.api.post(previous + "/restore", headers=self.alice,
                                 json={"expected_head": entries[0]["id"]}).json()
        self.assertEqual({key: restored[key] for key in detail}, detail)
        result = self.api.get(history, headers=self.alice).json()
        self.assertEqual(result["current"], restored)
        self.assertEqual([v["kind"] for v in result["versions"]], ["restore", "edit", "initial"])
        self.assertEqual(self.api.get(history + "/" + str(entries[0]["id"]), headers=self.alice).json()["code"], "gamma")

    def test_history_is_private_and_scoped(self):
        history = self.make_snippet() + "/history"
        other = self.make_snippet() + "/history"
        key = self.api.post(history, headers=self.alice).json()["versions"][0]["id"]
        another = self.api.post(other, headers=self.alice).json()["versions"][0]["id"]
        version = history + "/" + str(key)
        for method, path in [("GET", history), ("GET", version), ("POST", history),
                             ("DELETE", history + "?expected_head=" + str(key)), ("POST", version + "/restore")]:
            for headers, expected in [({}, 401), (self.bob, 404)]:
                response = self.api.request(method, path, headers=headers, json={"expected_head": key})
                self.assertEqual(response.status_code, expected, response.text)
        foreign = other + "/" + str(key)
        self.assertEqual(self.api.get(foreign, headers=self.alice).status_code, 404)
        self.assertEqual(self.api.post(foreign + "/restore", headers=self.alice,
                                       json={"expected_head": another}).status_code, 404)

    def test_history_retention_and_cleanup(self):
        path = self.make_snippet()
        history = path + "/history"
        key = self.api.post(history, headers=self.alice).json()["versions"][0]["id"]
        for index in range(15):
            response = self.api.put(path, headers=self.alice, json={"title": str(index)})
            self.assertEqual(response.status_code, 200)
        versions = self.api.get(history, headers=self.alice).json()["versions"]
        self.assertEqual(len(versions), 12)
        self.assertEqual(self.api.get(history + "/" + str(key), headers=self.alice).status_code, 404)
        self.assertTrue(self.api.delete(history, headers=self.alice, params={"expected_head": versions[0]["id"]}).json()["ok"])
        self.assertEqual(self.api.get(path, headers=self.alice).json()["title"], "14")
        self.api.put(path, headers=self.alice, json={"title": "after"})
        self.assertEqual(self.api.get(history, headers=self.alice).json()["versions"], [])
        self.api.post(history, headers=self.alice)
        self.api.delete(path, headers=self.alice)
        with main.Session(database.engine) as session:
            self.assertEqual(session.exec(main.select(main.SnippetRevision)).all(), [])

    def test_history_failure_rolls_back_edit(self):
        path = self.make_snippet()
        history = path + "/history"
        self.api.post(history, headers=self.alice)
        with patch.object(main, "record_version", side_effect=main.SQLAlchemyError("test")):
            self.assertEqual(self.api.put(path, headers=self.alice, json={"title": "failed"}).status_code, 503)
        result = self.api.get(history, headers=self.alice).json()
        self.assertEqual(result["current"]["title"], "Draft")
        self.assertEqual(len(result["versions"]), 1)

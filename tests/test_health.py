"""Проверка /health: сайт и база живы; при недоступной базе — 503."""

from .conftest import make_client


def test_health_ok(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "version": "dev"}


def test_health_reports_database_down(client):
    # База «пропала» уже после запуска сервера: подменяем адрес на порт, где никто не слушает.
    settings = client.app.state.settings
    object.__setattr__(settings, "database_url", "postgresql://nobody@127.0.0.1:1/none?connect_timeout=1")
    r = client.get("/health")
    assert r.status_code == 503
    assert r.json()["status"] == "unavailable"


def test_health_reports_version(clean_db, monkeypatch):
    monkeypatch.setenv("APP_VERSION", "abc123")
    with make_client(clean_db) as c:
        assert c.get("/health").json()["version"] == "abc123"

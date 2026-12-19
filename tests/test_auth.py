"""Вход через Telegram, сессии, профиль и «Мои брони».
Запуск: docker compose up -d db, затем python -m pytest
"""

import hashlib
import hmac
import time

import psycopg
import pytest

from backend.accounts import SESSION_COOKIE, STATE_COOKIE, hash_token

from .conftest import make_client
from .test_api import booking_body, future_slot

BOT_TOKEN = "123456:test-token-not-real"


def signed(bot_token=BOT_TOKEN, **fields):
    """Данные, какими их отдаёт Telegram: поля и подпись токеном бота."""
    data = {"id": 777, "first_name": "Катя", "auth_date": int(time.time())}
    data.update(fields)
    check = "\n".join(f"{k}={v}" for k, v in sorted(data.items()))
    key = hashlib.sha256(bot_token.encode()).digest()
    data["hash"] = hmac.new(key, check.encode(), hashlib.sha256).hexdigest()
    return data


@pytest.fixture()
def tg(clean_db):
    """Сайт с настроенным входом через Telegram."""
    with make_client(clean_db, telegram_login_bot_token=BOT_TOKEN) as c:
        yield c


@pytest.fixture()
def dev(clean_db):
    """Сайт с тестовым входом, как на компьютере разработчика."""
    with make_client(clean_db, dev_login=True) as c:
        yield c


def dev_login(client, telegram_id=1, first_name="Катя"):
    r = client.post("/api/auth/dev-login", json={"telegram_id": telegram_id, "first_name": first_name})
    assert r.status_code == 204, r.text
    return client.get("/api/auth/me").json()


def telegram_login(client, **fields):
    state = client.post("/api/auth/login").json()["state"]
    return client.post("/api/auth/telegram/callback", json={"state": state, "data": signed(**fields)})


# ---------- гость ----------


def test_guest_sees_no_user(client):
    r = client.get("/api/auth/me")
    assert r.json() == {"user": None, "csrf_token": None, "login_available": False, "dev_login": False}
    assert r.headers["cache-control"] == "no-store"
    assert client.get("/api/my/bookings").status_code == 401


def test_login_not_configured(client):
    assert client.post("/api/auth/login").status_code == 503
    assert client.post("/api/auth/telegram/callback", json={"data": signed()}).status_code == 404
    assert client.post("/api/auth/dev-login", json={"telegram_id": 1, "first_name": "Катя"}).status_code == 404


def test_dev_login_only_on_this_computer(clean_db):
    with pytest.raises(RuntimeError, match="DEV_LOGIN"):
        make_client(clean_db, dev_login=True, public_url="https://tennis.example")


def test_bot_token_typo_is_seen_at_start(clean_db):
    with pytest.raises(ValueError, match="Токен бота"):
        make_client(clean_db, telegram_login_bot_token="not-a-token")


# ---------- вход через Telegram ----------


def test_telegram_login(tg):
    started = tg.post("/api/auth/login").json()
    assert started["authorization_url"].startswith("https://oauth.telegram.org/auth?bot_id=123456&")
    assert BOT_TOKEN not in started["authorization_url"]

    r = tg.post(
        "/api/auth/telegram/callback",
        json={"state": started["state"], "data": signed(last_name="Иванова", username="katya")},
    )
    assert r.status_code == 200, r.text
    cookie = r.headers["set-cookie"]
    assert "httponly" in cookie.lower() and "samesite=lax" in cookie.lower()

    me = tg.get("/api/auth/me").json()
    assert me["user"]["first_name"] == "Катя" and me["user"]["last_name"] == "Иванова"
    assert me["user"]["profile_complete"] is False and me["csrf_token"]


def test_second_login_finds_the_same_account(tg):
    assert telegram_login(tg).status_code == 200
    first = tg.get("/api/auth/me").json()["user"]["id"]
    tg.post("/api/auth/logout")
    # Имя в Telegram поменялось, номер — нет.
    assert telegram_login(tg, first_name="Екатерина", auth_date=int(time.time()) - 5).status_code == 200
    assert tg.get("/api/auth/me").json()["user"]["id"] == first


def test_session_token_is_not_stored(tg, clean_db):
    telegram_login(tg)
    token = tg.cookies.get(SESSION_COOKIE)
    with psycopg.connect(clean_db) as conn:
        stored = [r[0] for r in conn.execute("SELECT token_hash FROM sessions").fetchall()]
    assert stored == [hash_token(token)] and token not in stored


def test_wrong_signature_is_refused(tg):
    state = tg.post("/api/auth/login").json()["state"]
    data = signed(bot_token="999:other-bot")
    r = tg.post("/api/auth/telegram/callback", json={"state": state, "data": data})
    assert r.status_code == 400 and r.json()["code"] == "invalid"
    assert tg.get("/api/auth/me").json()["user"] is None


def test_changed_field_is_refused(tg):
    state = tg.post("/api/auth/login").json()["state"]
    data = signed()
    data["id"] = 778  # чужой номер под настоящей подписью
    r = tg.post("/api/auth/telegram/callback", json={"state": state, "data": data})
    assert r.status_code == 400 and r.json()["code"] == "invalid"


def test_old_confirmation_is_refused(tg):
    r = telegram_login(tg, auth_date=int(time.time()) - 3600)
    assert r.status_code == 400 and r.json()["code"] == "stale"


def test_confirmation_works_once(tg):
    data = signed()
    state = tg.post("/api/auth/login").json()["state"]
    assert tg.post("/api/auth/telegram/callback", json={"state": state, "data": data}).status_code == 200
    tg.post("/api/auth/logout")
    state = tg.post("/api/auth/login").json()["state"]
    r = tg.post("/api/auth/telegram/callback", json={"state": state, "data": data})
    assert r.status_code == 400 and r.json()["code"] == "used"


def test_state_works_once(tg):
    state = tg.post("/api/auth/login").json()["state"]
    assert tg.post("/api/auth/telegram/callback", json={"state": state, "data": signed()}).status_code == 200
    tg.cookies.set(STATE_COOKIE, state)
    r = tg.post("/api/auth/telegram/callback", json={"state": state, "data": signed(id=778)})
    assert r.status_code == 400 and r.json()["code"] == "expired"


def test_other_browser_is_refused(tg, clean_db):
    state = tg.post("/api/auth/login").json()["state"]
    with make_client(clean_db, telegram_login_bot_token=BOT_TOKEN) as other:
        r = other.post("/api/auth/telegram/callback", json={"state": state, "data": signed()})
        assert r.status_code == 409 and r.json()["code"] == "other_browser"
    # Чужая метка в запросе не подходит к куке этого браузера.
    r = tg.post("/api/auth/telegram/callback", json={"state": "someone-else", "data": signed()})
    assert r.status_code == 400 and r.json()["code"] == "expired"


def test_login_is_rate_limited(tg):
    codes = [tg.post("/api/auth/login").status_code for _ in range(21)]
    assert codes[:20] == [200] * 20 and codes[20] == 429


# ---------- сессия и профиль ----------


def test_logout(dev):
    assert dev_login(dev)["user"]["first_name"] == "Катя"
    token = dev.cookies.get(SESSION_COOKIE)
    assert dev.post("/api/auth/logout").status_code == 204
    assert dev.get("/api/auth/me").json()["user"] is None
    # Старая кука после выхода не работает, даже если её сохранили.
    dev.cookies.set(SESSION_COOKIE, token)
    assert dev.get("/api/auth/me").json()["user"] is None


def test_logout_everywhere(dev, clean_db):
    csrf = dev_login(dev)["csrf_token"]
    with make_client(clean_db, dev_login=True) as phone:
        dev_login(phone)
        assert dev.post("/api/auth/logout-all", headers={"X-CSRF-Token": csrf}).status_code == 204
        assert phone.get("/api/auth/me").json()["user"] is None


def test_profile(dev):
    csrf = dev_login(dev)["csrf_token"]
    form = {"first_name": " Катя ", "last_name": "Иванова", "phone": "+7 900 000-00-00", "consent": True}

    assert dev.post("/api/auth/profile", json=form).status_code == 403  # без токена страницы
    assert dev.post("/api/auth/profile", json=form, headers={"X-CSRF-Token": "x" * 64}).status_code == 403

    headers = {"X-CSRF-Token": csrf}
    assert dev.post("/api/auth/profile", json={**form, "consent": False}, headers=headers).status_code == 422
    assert dev.post("/api/auth/profile", json={**form, "phone": "позвоните мне"}, headers=headers).status_code == 422
    assert dev.post("/api/auth/profile", json={**form, "email": "не почта"}, headers=headers).status_code == 422

    r = dev.post("/api/auth/profile", json={**form, "email": "katya@example.com"}, headers=headers)
    assert r.status_code == 200, r.text
    user = dev.get("/api/auth/me").json()["user"]
    assert user["first_name"] == "Катя" and user["phone"] == "+7 900 000-00-00"
    assert user["email"] == "katya@example.com" and user["profile_complete"] is True


def test_profile_needs_login(client):
    form = {"first_name": "Катя", "phone": "+7 900 000-00-00", "consent": True}
    assert client.post("/api/auth/profile", json=form).status_code == 401


# ---------- мои брони ----------


def test_my_bookings(dev, clean_db):
    dev_login(dev, telegram_id=1)
    day, hour = future_slot(dev)
    booking = dev.post("/api/bookings", json=booking_body(day, hour)).json()
    dev.post(f"/api/bookings/{booking['id']}/mock-pay")

    mine = dev.get("/api/my/bookings").json()
    assert [b["id"] for b in mine["upcoming"]] == [booking["id"]]
    assert mine["upcoming"][0]["status"] == "paid" and mine["past"] == []

    # Другой пользователь чужую бронь не видит.
    with make_client(clean_db, dev_login=True) as other:
        dev_login(other, telegram_id=2, first_name="Олег")
        assert other.get("/api/my/bookings").json() == {"upcoming": [], "past": []}


def test_guest_booking_still_works(dev, clean_db):
    day, hour = future_slot(dev)
    r = dev.post("/api/bookings", json=booking_body(day, hour))
    assert r.status_code == 201, r.text
    with psycopg.connect(clean_db) as conn:
        assert conn.execute("SELECT user_id FROM bookings WHERE source='web'").fetchall() == [(None,)]
    # Бронь гостя не появляется у того, кто вошёл позже.
    dev_login(dev)
    assert dev.get("/api/my/bookings").json()["upcoming"] == []


def test_past_and_cancelled_bookings(dev, clean_db):
    user_id = dev_login(dev)["user"]["id"]
    day, hour = future_slot(dev)
    cancelled = dev.post("/api/bookings", json=booking_body(day, hour)).json()
    dev.post(f"/api/bookings/{cancelled['id']}/cancel")
    with psycopg.connect(clean_db, autocommit=True) as conn:
        conn.execute(
            "INSERT INTO bookings (id, code, court_id, date, hour, status, source, amount, created_at, paid_at, user_id) "
            "VALUES ('old', 'CF-1000', 'padel-12', CURRENT_DATE - 7, 10, 'paid', 'web', 2000, now(), now(), %s)",
            (user_id,),
        )
    mine = dev.get("/api/my/bookings").json()
    assert mine["upcoming"] == [] and [b["id"] for b in mine["past"]] == ["old"]

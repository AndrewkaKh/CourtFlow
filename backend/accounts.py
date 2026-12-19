"""Аккаунты и сессии. Вход через Telegram устроен так же, как в турнирной платформе.

Браузер уходит на страницу входа Telegram для нашего бота и возвращается с данными
пользователя, подписанными токеном этого бота. Подпись проверяется здесь, на месте:
сервер сам к Telegram не обращается. Человека находят по номеру в Telegram
(он не меняется, в отличие от имени), сессия лежит в базе, в браузере — кука с токеном.
"""

from __future__ import annotations

import hashlib
import hmac
import re
import secrets
import time
from collections import defaultdict, deque
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import urlencode

from fastapi import HTTPException, Request

from .db import Conn

SESSION_COOKIE = "cf_session"
STATE_COOKIE = "cf_login_state"

LOGIN_ATTEMPT_LIFETIME = timedelta(minutes=10)
SESSION_LIFETIME = timedelta(days=30)
# Использованные подтверждения помнятся намного дольше, чем остаются действительными.
KEEP_USED = timedelta(days=1)

LOGIN_PAGE = "https://oauth.telegram.org/auth"
# Телефон переключается в приложение Telegram и обратно — на это даётся столько времени.
MAX_AGE = timedelta(minutes=10)
# Часы Telegram и наши могут немного расходиться.
CLOCK_SKEW = timedelta(seconds=60)

MAX_FIELDS = 16
MAX_VALUE_LENGTH = 1024
FIELD_NAME = re.compile(r"[a-z_]{1,32}")
HASH = re.compile(r"[0-9a-f]{64}")
BOT_TOKEN = re.compile(r"(\d{1,20}):[\w-]+")


def utcnow() -> datetime:
    return datetime.now(UTC)


# ---------- токены ----------


def new_token() -> str:
    """256 случайных бит. Для токена сессии и одноразовой метки входа."""
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    """Что хранится вместо токена: в базе нет ничего, чем можно войти."""
    return hashlib.sha256(token.encode()).hexdigest()


def csrf_token_for(session_token: str) -> str:
    """Токен для защиты форм, привязанный к сессии.

    Выводится из токена сессии, а тот лежит в куке, недоступной скриптам:
    страница другого сайта не может ни прочитать куку, ни вычислить это значение.
    """
    return hashlib.sha256(b"csrf:" + session_token.encode()).hexdigest()


def same(left: str, right: str) -> bool:
    """Сравнение строк за постоянное время."""
    return hmac.compare_digest(left.encode(), right.encode())


# ---------- проверка данных от Telegram ----------


@dataclass(frozen=True)
class TelegramIdentity:
    telegram_id: int
    first_name: str
    last_name: str


class TelegramLoginError(Exception):
    """Данные не прошли проверку. `reason` — короткая причина для журнала."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


def bot_id_of(bot_token: str) -> str:
    """Открытый номер бота: часть токена до двоеточия."""
    match = BOT_TOKEN.fullmatch(bot_token)
    if match is None:
        raise ValueError("Токен бота должен выглядеть как 123456:ABC-DEF")
    return match.group(1)


def login_page_url(bot_token: str, origin: str, return_to: str) -> str:
    """Куда уходит браузер: страница входа Telegram для нашего бота.

    Обычный переход, одинаковый на всех устройствах: без всплывающих окон и без
    скриптов Telegram на наших страницах. Telegram возвращает на `return_to`
    и дописывает подписанные данные после «#tgAuthResult=».
    """
    query = urlencode({"bot_id": bot_id_of(bot_token), "origin": origin, "return_to": return_to})
    return f"{LOGIN_PAGE}?{query}"


def verify(fields: Mapping[str, str], bot_token: str, now: datetime) -> TelegramIdentity:
    """Проверить подпись и возраст данных; вернуть, кто вошёл.

    Проверка — та, что описана у Telegram (core.telegram.org/widgets/login):
    все поля, кроме hash, в виде «ключ=значение», по алфавиту, через перевод строки;
    ключ — SHA-256 от токена бота; hash должен совпасть с HMAC-SHA-256 этой строки.
    """
    if not fields or len(fields) > MAX_FIELDS:
        raise TelegramLoginError("no data")
    for name, value in fields.items():
        if not FIELD_NAME.fullmatch(name) or len(value) > MAX_VALUE_LENGTH:
            raise TelegramLoginError("malformed field")
    received = fields.get("hash", "")
    if not HASH.fullmatch(received):
        raise TelegramLoginError("no hash")

    check_string = "\n".join(f"{name}={value}" for name, value in sorted(fields.items()) if name != "hash")
    secret_key = hashlib.sha256(bot_token.encode()).digest()
    expected = hmac.new(secret_key, check_string.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, received):
        raise TelegramLoginError("wrong hash")

    # Дальше читаются только подписанные значения.
    telegram_id, auth_date = fields.get("id", ""), fields.get("auth_date", "")
    if not (telegram_id.isascii() and telegram_id.isdigit() and 0 < int(telegram_id) < 2**63):
        raise TelegramLoginError("no id")
    if not (auth_date.isascii() and auth_date.isdigit() and len(auth_date) <= 12):
        raise TelegramLoginError("no auth_date")
    age = now.timestamp() - int(auth_date)
    if age > MAX_AGE.total_seconds():
        raise TelegramLoginError("auth_date is too old")
    if age < -CLOCK_SKEW.total_seconds():
        raise TelegramLoginError("auth_date is in the future")

    return TelegramIdentity(
        telegram_id=int(telegram_id),
        # Имя обязательно; аккаунт без имени получает нейтральное слово до заполнения профиля.
        first_name=fields.get("first_name", "").strip()[:60] or "Игрок",
        last_name=fields.get("last_name", "").strip()[:60],
    )


# ---------- вход ----------


class LoginRefused(Exception):
    """Вход не завершён. `code` выбирает текст для посетителя, `reason` идёт только в журнал."""

    def __init__(self, code: str, reason: str) -> None:
        super().__init__(reason)
        self.code = code
        self.reason = reason


def start_login(conn: Conn, now: datetime) -> str:
    """Создать одноразовую метку и запомнить её до возвращения из Telegram."""
    state = new_token()
    conn.execute("DELETE FROM login_attempts WHERE expires_at < %s", (now - KEEP_USED,))
    conn.execute(
        "INSERT INTO login_attempts (state_hash, expires_at) VALUES (%s, %s)",
        (hash_token(state), now + LOGIN_ATTEMPT_LIFETIME),
    )
    return state


def redeem_state(conn: Conn, state_cookie: str | None, returned_state: str, now: datetime) -> None:
    """Тот ли это браузер, что начал вход, и первый ли это возврат?

    Метка лежит в куке браузера, нажавшего «Войти», и должна вернуться вместе с ответом
    Telegram. Она тратится одним UPDATE: из двух одинаковых запросов пройдёт один.
    """
    if state_cookie is None:
        raise LoginRefused("other_browser", "no state cookie in this browser")
    if not returned_state or not same(returned_state, state_cookie):
        raise LoginRefused("expired", "state is missing or does not match this browser")
    cur = conn.execute(
        "UPDATE login_attempts SET consumed_at=%s WHERE state_hash=%s AND consumed_at IS NULL AND expires_at > %s",
        (now, hash_token(state_cookie), now),
    )
    if not cur.rowcount:
        raise LoginRefused("expired", "unknown, expired or reused state")


def find_or_create_user(conn: Conn, identity: TelegramIdentity) -> dict[str, Any]:
    conn.execute(
        "INSERT INTO users (telegram_id, first_name, last_name) VALUES (%s, %s, %s) "
        "ON CONFLICT (telegram_id) DO NOTHING",  # два первых входа сразу: второй просто найдёт строку
        (identity.telegram_id, identity.first_name, identity.last_name),
    )
    user = conn.execute("SELECT * FROM users WHERE telegram_id=%s", (identity.telegram_id,)).fetchone()
    assert user is not None  # строку только что вставили или она уже была
    return user


def open_session(
    conn: Conn, identity: TelegramIdentity, method: str, now: datetime, proof: str | None = None
) -> tuple[str, int]:
    """Telegram подтвердил человека: найти или создать аккаунт и открыть сессию.

    Возвращает токен сессии и id пользователя. `proof` — подпись Telegram: по одной
    и той же подписи второй раз не войти.
    """
    with conn.transaction():
        if proof is not None:
            conn.execute("DELETE FROM telegram_login_uses WHERE used_at < %s", (now - KEEP_USED,))
            added = conn.execute(
                "INSERT INTO telegram_login_uses (auth_hash, used_at) VALUES (%s, %s) ON CONFLICT DO NOTHING",
                (hash_token(proof), now),
            )
            if not added.rowcount:
                raise LoginRefused("used", "the same Telegram data was used before")
        user = find_or_create_user(conn, identity)
        token = new_token()
        conn.execute(
            "INSERT INTO sessions (user_id, token_hash, expires_at, login_method) VALUES (%s, %s, %s, %s)",
            (user["id"], hash_token(token), now + SESSION_LIFETIME, method),
        )
    return token, user["id"]


# ---------- сессии ----------


@dataclass(frozen=True)
class CurrentUser:
    user: dict[str, Any]
    session_id: int


def current_user(conn: Conn, token: str | None, now: datetime | None = None) -> CurrentUser | None:
    if not token:
        return None
    row = conn.execute(
        "SELECT s.id AS session_id, u.* FROM sessions s JOIN users u ON u.id = s.user_id "
        "WHERE s.token_hash=%s AND s.revoked_at IS NULL AND s.expires_at > %s",
        (hash_token(token), now or utcnow()),
    ).fetchone()
    if row is None:
        return None
    session_id = row.pop("session_id")
    return CurrentUser(user=row, session_id=session_id)


def revoke_session(conn: Conn, session_id: int, now: datetime) -> None:
    conn.execute("UPDATE sessions SET revoked_at=%s WHERE id=%s AND revoked_at IS NULL", (now, session_id))


def revoke_all_sessions(conn: Conn, user_id: int, now: datetime) -> None:
    """Выйти на всех устройствах."""
    conn.execute("UPDATE sessions SET revoked_at=%s WHERE user_id=%s AND revoked_at IS NULL", (now, user_id))


def save_profile(
    conn: Conn, user_id: int, *, first_name: str, last_name: str, phone: str, email: str | None, now: datetime
) -> dict[str, Any]:
    """Сохранить профиль. Согласие на обработку данных записывается с датой один раз."""
    row = conn.execute(
        "UPDATE users SET first_name=%s, last_name=%s, phone=%s, email=%s, "
        "pd_consent_at=COALESCE(pd_consent_at, %s) WHERE id=%s RETURNING *",
        (first_name, last_name, phone, email, now, user_id),
    ).fetchone()
    assert row is not None  # пользователь только что прошёл проверку сессии
    return row


# ---------- ограничение частоты ----------


class RateLimiter:
    """Счётчики в памяти процесса: хватает для одного сервера. Перезапуск их обнуляет."""

    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._hits: defaultdict[str, deque[float]] = defaultdict(deque)

    def allow(self, key: str, limit: int, window_seconds: float) -> bool:
        now = self._clock()
        hits = self._hits[key]
        while hits and hits[0] <= now - window_seconds:
            hits.popleft()
        if len(hits) >= limit:
            return False
        hits.append(now)
        return True


def rate_limit(name: str, limit: int, window_seconds: float = 60.0) -> Callable[[Request], None]:
    """Зависимость: не больше `limit` запросов с одного адреса за окно."""

    def check(request: Request) -> None:
        limiter: RateLimiter = request.app.state.rate_limiter
        client = request.client.host if request.client else "unknown"
        if not limiter.allow(f"{name}:{client}", limit, window_seconds):
            raise HTTPException(429, "Слишком много попыток. Подождите минуту и попробуйте снова.")

    return check

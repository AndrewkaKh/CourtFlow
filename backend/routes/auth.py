"""API входа и личного кабинета: вход через Telegram, профиль, «Мои брони»."""

from __future__ import annotations

import logging
import re
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from .. import accounts, schedule
from ..accounts import CurrentUser, LoginRefused, TelegramIdentity, TelegramLoginError
from ..config import Settings
from ..db import Conn
from .api import PHONE_RE, booking_out, club_now, get_conn

log = logging.getLogger("courtflow.auth")
router = APIRouter(prefix="/api")

LOGIN_LIMIT = Depends(accounts.rate_limit("login", 20))
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PAST_LIMIT = 50

NamePart = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]


# ---------- куки ----------


def _set_cookie(response: Response, settings: Settings, name: str, value: str, max_age: int) -> None:
    response.set_cookie(
        name, value, max_age=max_age, path="/", httponly=True, secure=settings.cookies_secure, samesite="lax"
    )


def _set_session_cookie(response: Response, settings: Settings, token: str) -> None:
    _set_cookie(response, settings, accounts.SESSION_COOKIE, token, int(accounts.SESSION_LIFETIME.total_seconds()))


def _clear_cookie(response: Response, settings: Settings, name: str) -> None:
    response.delete_cookie(name, path="/", httponly=True, secure=settings.cookies_secure, samesite="lax")


def _attempt_id(state: str) -> str:
    """Короткая метка одной попытки входа для журнала. О самой метке ничего не говорит."""
    return accounts.hash_token(state)[:8]


# ---------- зависимости ----------


def optional_user(request: Request, conn: Conn = Depends(get_conn)) -> CurrentUser | None:
    return accounts.current_user(conn, request.cookies.get(accounts.SESSION_COOKIE))


def require_user(current: CurrentUser | None = Depends(optional_user)) -> CurrentUser:
    if current is None:
        raise HTTPException(401, "Войдите, чтобы продолжить")
    return current


def require_csrf(request: Request, current: CurrentUser = Depends(require_user)) -> CurrentUser:
    """Запрос, который меняет данные аккаунта, должен прийти с нашей страницы:
    токен из /api/auth/me другой сайт узнать не может."""
    token = request.cookies.get(accounts.SESSION_COOKIE, "")
    sent = request.headers.get("X-CSRF-Token", "")
    if not sent or not accounts.same(sent, accounts.csrf_token_for(token)):
        raise HTTPException(403, "Страница устарела. Обновите её и попробуйте снова.")
    return current


def _login_available(settings: Settings) -> bool:
    return bool(settings.telegram_login_bot_token)


def _me(user: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": user["id"],
        "first_name": user["first_name"],
        "last_name": user["last_name"],
        "phone": user["phone"],
        "email": user["email"],
        "profile_complete": user["pd_consent_at"] is not None,
    }


# ---------- вход ----------


@router.post("/auth/login", dependencies=[LOGIN_LIMIT])
def login(request: Request, response: Response, conn: Conn = Depends(get_conn)):
    """Начать вход через Telegram: сайт отправит браузер по возвращённому адресу."""
    settings: Settings = request.app.state.settings
    if not _login_available(settings):
        raise HTTPException(503, "Вход через Telegram не настроен")
    state = accounts.start_login(conn, accounts.utcnow())
    # Метка кладётся и в куку: вернуться из Telegram можно только в тот браузер,
    # который начал вход.
    _set_cookie(response, settings, accounts.STATE_COOKIE, state, int(accounts.LOGIN_ATTEMPT_LIFETIME.total_seconds()))
    log.info("Вход %s: начат", _attempt_id(state))
    return {
        "authorization_url": accounts.login_page_url(
            settings.telegram_login_bot_token,
            settings.public_url,
            # Telegram допишет сюда «#tgAuthResult=…». Метка едет вместе с адресом
            # и должна совпасть с кукой, когда браузер вернётся.
            f"{settings.public_url}/?tg_state={state}",
        ),
        "state": state,
    }


class TelegramResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # То, что Telegram отдал браузеру, как есть: id, first_name, auth_date, hash и остальное
    # подписанное. Числа приходят числами, остальное — текстом.
    data: dict[str, str | int]
    state: str = Field(default="", max_length=200)


# Что читает посетитель; точная причина идёт только в журнал.
_REFUSALS = {
    "other_browser": (409, "Вход открылся в другом браузере. Начните вход заново в этом."),
    "expired": (400, "Вход не был завершён за 10 минут или уже использован. Попробуйте снова."),
    "stale": (400, "Подтверждение от Telegram устарело. Попробуйте снова."),
    "used": (400, "Это подтверждение входа уже использовано. Попробуйте снова."),
    "invalid": (400, "Не получилось подтвердить вход через Telegram. Попробуйте снова."),
}


@router.post("/auth/telegram/callback", dependencies=[LOGIN_LIMIT])
def telegram_callback(body: TelegramResult, request: Request, conn: Conn = Depends(get_conn)) -> JSONResponse:
    """Браузер вернулся из Telegram с подписанными данными. У Telegram ничего не спрашиваем:
    подпись проверяется токеном бота."""
    settings: Settings = request.app.state.settings
    if not _login_available(settings):
        raise HTTPException(404)
    now = accounts.utcnow()
    state_cookie = request.cookies.get(accounts.STATE_COOKIE)
    attempt = _attempt_id(state_cookie) if state_cookie else "--------"

    try:
        # 1. Тот ли это браузер, что начал вход?
        accounts.redeem_state(conn, state_cookie, body.state, now)
        # 2. Данные действительно от Telegram?
        fields = {name: str(value) for name, value in body.data.items()}
        try:
            identity = accounts.verify(fields, settings.telegram_login_bot_token, now)
        except TelegramLoginError as error:
            code = "stale" if error.reason == "auth_date is too old" else "invalid"
            raise LoginRefused(code, error.reason) from error
        # 3. Аккаунт и сессия.
        token, user_id = accounts.open_session(conn, identity, "widget", now, proof=fields["hash"])
    except LoginRefused as refusal:
        log.warning("Вход %s: отказ, %s", attempt, refusal.reason)
        status, text = _REFUSALS[refusal.code]
        refused = JSONResponse({"detail": text, "code": refusal.code}, status_code=status)
        if refusal.code != "other_browser":
            _clear_cookie(refused, settings, accounts.STATE_COOKIE)
        return refused

    log.info("Вход %s: открыта сессия пользователя %s", attempt, user_id)
    done = JSONResponse({"ok": True})
    _clear_cookie(done, settings, accounts.STATE_COOKIE)
    _set_session_cookie(done, settings, token)
    return done


class DevLogin(BaseModel):
    model_config = ConfigDict(extra="forbid")

    telegram_id: int = Field(gt=0, lt=2**63)
    first_name: NamePart
    last_name: Annotated[str, StringConstraints(strip_whitespace=True, max_length=60)] = ""


@router.post("/auth/dev-login", status_code=204, dependencies=[LOGIN_LIMIT])
def dev_login(body: DevLogin, request: Request, response: Response, conn: Conn = Depends(get_conn)) -> None:
    """Только для разработки на своём компьютере: войти тестовым пользователем без Telegram."""
    settings: Settings = request.app.state.settings
    if not settings.dev_login:
        raise HTTPException(404)
    identity = TelegramIdentity(body.telegram_id, body.first_name, body.last_name)
    token, _ = accounts.open_session(conn, identity, "dev", accounts.utcnow())
    _set_session_cookie(response, settings, token)


@router.get("/auth/me")
def me(request: Request, response: Response, current: CurrentUser | None = Depends(optional_user)):
    response.headers["Cache-Control"] = "no-store"
    settings: Settings = request.app.state.settings
    token = request.cookies.get(accounts.SESSION_COOKIE)
    if token is not None and current is None:
        # Кука закрытой или истёкшей сессии больше не нужна.
        _clear_cookie(response, settings, accounts.SESSION_COOKIE)
    return {
        "user": _me(current.user) if current else None,
        "csrf_token": accounts.csrf_token_for(token) if current and token else None,
        "login_available": _login_available(settings),
        "dev_login": settings.dev_login,
    }


@router.post("/auth/logout", status_code=204)
def logout(
    request: Request,
    response: Response,
    conn: Conn = Depends(get_conn),
    current: CurrentUser | None = Depends(optional_user),
) -> None:
    if current is not None:
        accounts.revoke_session(conn, current.session_id, accounts.utcnow())
    _clear_cookie(response, request.app.state.settings, accounts.SESSION_COOKIE)


@router.post("/auth/logout-all", status_code=204)
def logout_everywhere(
    request: Request,
    response: Response,
    conn: Conn = Depends(get_conn),
    current: CurrentUser = Depends(require_csrf),
) -> None:
    """Выйти на всех устройствах."""
    accounts.revoke_all_sessions(conn, current.user["id"], accounts.utcnow())
    _clear_cookie(response, request.app.state.settings, accounts.SESSION_COOKIE)


# ---------- профиль ----------


class ProfileForm(BaseModel):
    model_config = ConfigDict(extra="forbid")

    first_name: NamePart
    last_name: Annotated[str, StringConstraints(strip_whitespace=True, max_length=60)] = ""
    phone: Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=20)]
    email: Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)] = ""
    consent: bool


@router.post("/auth/profile")
def save_profile(body: ProfileForm, conn: Conn = Depends(get_conn), current: CurrentUser = Depends(require_csrf)):
    if not body.consent:
        raise HTTPException(422, "Нужно согласие на обработку персональных данных")
    if not PHONE_RE.match(body.phone):
        raise HTTPException(422, "Проверьте номер телефона")
    if body.email and not EMAIL_RE.match(body.email):
        raise HTTPException(422, "Проверьте адрес почты")
    user = accounts.save_profile(
        conn,
        current.user["id"],
        first_name=body.first_name,
        last_name=body.last_name,
        phone=body.phone,
        email=body.email or None,
        now=accounts.utcnow(),
    )
    return _me(user)


# ---------- мои брони ----------


@router.get("/my/bookings")
def my_bookings(
    request: Request,
    response: Response,
    conn: Conn = Depends(get_conn),
    current: CurrentUser = Depends(require_user),
):
    """Брони вошедшего пользователя: предстоящие (ближайшая первой) и прошедшие (последняя первой)."""
    response.headers["Cache-Control"] = "no-store"
    schedule.expire_holds(conn)
    now = club_now(request)
    rows = conn.execute(
        "SELECT * FROM bookings WHERE user_id=%s AND source='web' AND status IN ('pending', 'paid') "
        "ORDER BY date, hour",
        (current.user["id"],),
    ).fetchall()
    upcoming: list[dict[str, Any]] = []
    past: list[dict[str, Any]] = []
    for row in rows:
        # Час, который уже идёт, ещё не прошёл: игрок на корте.
        over = row["date"] < now.date() or (row["date"] == now.date() and row["hour"] < now.hour)
        # Неоплаченная бронь на прошедшее время никому не нужна.
        if over and row["status"] != "paid":
            continue
        (past if over else upcoming).append(booking_out(row, request))
    past.reverse()
    return {"upcoming": upcoming, "past": past[:PAST_LIMIT]}

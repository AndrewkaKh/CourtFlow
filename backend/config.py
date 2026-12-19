"""Настройки приложения из переменных окружения и файла .env в корне проекта."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit

from .accounts import bot_id_of

ROOT = Path(__file__).resolve().parent.parent


def _load_dotenv(path: Path) -> None:
    """Простейший разбор .env: KEY=VALUE, строки с # пропускаются.
    Уже заданные переменные окружения не перезаписываются."""
    if not path.exists():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


@dataclass(frozen=True)
class Settings:
    host: str
    port: int
    public_url: str
    database_url: str
    courts_file: Path
    frontend_dir: Path
    timezone: str
    hold_minutes: int
    booking_days: int
    demo_seed: bool
    payment_provider: str  # "mock" или "yookassa"
    yookassa_shop_id: str
    yookassa_secret_key: str
    metrika_id: str
    admin_password: str  # пусто — админка выключена
    app_version: str  # что отвечает /health; в образе — номер коммита
    telegram_login_bot_token: str  # бот входа через Telegram; пусто — вход не настроен
    dev_login: bool  # тестовый вход без Telegram, только на своём компьютере

    @property
    def cookies_secure(self) -> bool:
        return self.public_url.startswith("https://")

    @property
    def is_local(self) -> bool:
        """Сайт открыт только на этом компьютере."""
        return (urlsplit(self.public_url).hostname or "") in ("127.0.0.1", "localhost", "::1")


def load_settings(**overrides) -> Settings:
    _load_dotenv(ROOT / ".env")
    env = os.environ.get
    port = int(env("PORT", "8000"))
    shop_id = env("YOOKASSA_SHOP_ID", "")
    secret = env("YOOKASSA_SECRET_KEY", "")
    provider = env("PAYMENT_PROVIDER", "yookassa" if shop_id and secret else "mock").lower()
    values = dict(
        host=env("HOST", "127.0.0.1"),
        port=port,
        public_url=env("PUBLIC_URL", f"http://127.0.0.1:{port}").rstrip("/"),
        # По умолчанию — база из compose.yaml (docker compose up -d db).
        database_url=env("DATABASE_URL", "postgresql://courtflow:courtflow@127.0.0.1:5433/courtflow"),
        courts_file=ROOT / "data" / "courts.json",
        frontend_dir=ROOT / "frontend",
        timezone=env("TIMEZONE", "Europe/Moscow"),
        hold_minutes=int(env("HOLD_MINUTES", "10")),
        booking_days=int(env("BOOKING_DAYS", "14")),
        demo_seed=env("DEMO_SEED", "1") == "1",
        payment_provider=provider,
        yookassa_shop_id=shop_id,
        yookassa_secret_key=secret,
        metrika_id=env("METRIKA_ID", ""),
        admin_password=env("ADMIN_PASSWORD", ""),
        app_version=env("APP_VERSION", "dev"),
        telegram_login_bot_token=env("TELEGRAM_LOGIN_BOT_TOKEN", ""),
        dev_login=env("DEV_LOGIN", "0") == "1",
    )
    values.update(overrides)
    settings = Settings(**values)  # type: ignore[arg-type]
    if settings.dev_login and not settings.is_local:
        # Тестовый вход пускает кого угодно под любым именем: наружу его выставлять нельзя.
        raise RuntimeError("DEV_LOGIN=1 разрешён только при PUBLIC_URL на 127.0.0.1 или localhost")
    if settings.telegram_login_bot_token:
        bot_id_of(settings.telegram_login_bot_token)  # опечатка в токене видна сразу при запуске
    return settings

#!/usr/bin/env bash
# Запуск сайта вместе с базой PostgreSQL на macOS и Linux: ./start.sh
# Нужен запущенный Docker (Docker Desktop или Docker Engine с плагином compose).
cd "$(dirname "$0")" || exit 1

if ! docker info >/dev/null 2>&1; then
  echo "Не получилось. Установите и запустите Docker, затем попробуйте снова."
  exit 1
fi
echo "Сайт откроется на http://127.0.0.1:8000  (остановить: Ctrl+C)"
exec docker compose up --build

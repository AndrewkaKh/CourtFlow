#!/bin/sh
# Отдельный пароль Grafana не попадает в окружение приложения.
set -eu
cd "$(dirname "$0")/.."
if [ ! -f var/grafana.env ]; then
  mkdir -p var
  (
    umask 077
    set -C
    password=$(openssl rand -hex 20)
    printf 'GRAFANA_ADMIN_PASSWORD=%s\n' "$password" > var/grafana.env
  )
fi
exec docker compose --env-file var/grafana.env -f compose.yaml -f compose.monitoring.yaml "$@"

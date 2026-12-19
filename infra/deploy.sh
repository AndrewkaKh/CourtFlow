#!/bin/bash
# Поставить на сервер одну версию сайта брони; не запустилась — вернуть прежнюю.
#
#   ./deploy.sh <тег образа>
#
# Тег — номер коммита main, из которого CI собрал образ (или latest).
# Запускает человек на сервере, в /srv/courtflow. Здесь ничего не собирается.
# SKIP_PULL=1 — образ уже лежит на сервере, из реестра его не тянуть.
set -euo pipefail
cd "$(dirname "$0")"

new_tag="${1:?Укажите тег образа: номер коммита или latest}"

if [ ! -f .env ]; then
    echo "deploy: нет файла .env — создайте его по образцу env.example" >&2
    exit 1
fi

# Общую сеть с Caddy создаёт выкладка турнирного сайта.
if ! docker network inspect padel_courts > /dev/null 2>&1; then
    echo "deploy: нет сети padel_courts — сначала выложите турнирный сайт с настройкой COURTS_DOMAIN" >&2
    exit 1
fi

dc() { docker compose --env-file .env --env-file release.env -f compose.prod.yaml "$@"; }

write_release() {
    printf 'IMAGE_TAG=%s\nAPP_VERSION=%s\n' "$1" "$1" > release.env.new
    mv release.env.new release.env
}

# Сайт считается запущенным, когда его /health отвечает, что сервер и база в порядке,
# и называет ожидаемую версию.
start() {
    local expected="$1" answer=""
    dc up -d --wait --remove-orphans app || return 1
    answer="$(dc exec -T app python -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=5).read().decode())" 2>/dev/null || true)"
    if printf '%s' "$answer" | grep -q '"status":"ok"' &&
        printf '%s' "$answer" | grep -q "\"version\":\"${expected}\""; then
        return 0
    fi
    echo "deploy: /health не назвал версию ${expected}; ответ: ${answer:-нет}" >&2
    return 1
}

previous_tag=""
if [ -f release.env ]; then
    previous_tag="$(sed -n 's/^IMAGE_TAG=//p' release.env)"
fi

echo "deploy: ${previous_tag:-ничего} -> ${new_tag}"
write_release "$new_tag"

# Образ не скачался или миграции не прошли: прежняя версия продолжает работать,
# запись о текущей версии возвращается на место.
prepare() {
    if [ "${SKIP_PULL:-0}" != "1" ]; then
        dc pull --quiet app || return 1
    fi
    dc up -d --wait db || return 1
    # Сначала миграции: новая версия стартует уже на своей схеме.
    dc --profile migrate run --rm migrate || return 1
}

if ! prepare; then
    echo "deploy: версия ${new_tag} не подготовлена, сайт не менялся" >&2
    if [ -n "$previous_tag" ]; then write_release "$previous_tag"; else rm -f release.env; fi
    exit 1
fi

if start "$new_tag"; then
    echo "deploy: работает версия ${new_tag}"
    exit 0
fi

echo "deploy: версия ${new_tag} не запустилась" >&2
dc logs --tail 40 app >&2 || true
if [ -z "$previous_tag" ] || [ "$previous_tag" = "$new_tag" ]; then
    echo "deploy: прежней версии нет, откатываться не на что" >&2
    exit 1
fi

# Возвращается только образ. Миграции назад не откатываются: если новая версия
# меняла схему, прежняя может с ней не заработать — смотрите журнал.
write_release "$previous_tag"
if start "$previous_tag"; then
    echo "deploy: возвращена версия ${previous_tag}" >&2
else
    echo "deploy: ОТКАТ ТОЖЕ НЕ УДАЛСЯ — смотрите ./dc ps и ./dc logs app" >&2
fi
exit 1

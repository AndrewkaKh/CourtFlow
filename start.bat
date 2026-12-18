@echo off
chcp 65001 >nul
cd /d "%~dp0"
rem Запуск сайта вместе с базой PostgreSQL. Нужен запущенный Docker Desktop.
docker info >nul 2>&1 || goto :error
echo Сайт откроется на http://127.0.0.1:8000  (остановить: Ctrl+C)
docker compose up --build
goto :eof
:error
echo Не получилось. Установите и запустите Docker Desktop, затем попробуйте снова.
pause

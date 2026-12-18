# Образ сайта: сервер FastAPI, который сам раздаёт фронтенд. Миграции запускаются этим же образом.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY alembic.ini run.py ./
COPY backend ./backend
COPY migrations ./migrations
COPY data ./data
COPY frontend ./frontend

RUN useradd --system --no-create-home app
USER app

# Номер версии, который отвечает /health. CI подставляет номер коммита.
ARG APP_VERSION=dev
ENV HOST=0.0.0.0 PORT=8000 APP_VERSION=$APP_VERSION
EXPOSE 8000
CMD ["python", "run.py"]

# Built for a Synology NAS running this via DSM Task Scheduler (docker run,
# not a long-lived service) — see README.md for the cron wiring.
FROM python:3.12-slim

COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /usr/local/bin/

WORKDIR /app
COPY pyproject.toml uv.lock* ./
RUN uv sync --frozen --no-dev || uv sync --no-dev

COPY . .

ENV ARCHIVE_ROOT=/data/archive
VOLUME ["/data/archive"]

ENTRYPOINT ["uv", "run", "run_daily.py"]

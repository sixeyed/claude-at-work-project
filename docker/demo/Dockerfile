# syntax=docker/dockerfile:1
# CollabHub demo replay (register D60): `seed replay`, from tools/seed.
# Headless but for /status and /healthz on its own port, which nothing routes to. It
# resets the demo, then replays the seed package through the services' APIs, for ever.
#
# Built by `scripts/build.sh demo`, which downloads the seed package (a release asset),
# checks it and passes it in:  --build-arg SEED_PACKAGE=build/seed/seed-v1.tar.gz

FROM python:3.12-slim AS builder

COPY --from=ghcr.io/astral-sh/uv:0.11.25 /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never

WORKDIR /app
COPY pyproject.toml uv.lock ./
COPY src/services/ src/services/
# tools/ holds workspace members too, and here one is installed: the seed tool.
COPY tools/ tools/

# The seed tool depends on every service it writes through (the reset writes their tables),
# so this installs them all; the demo component runs none of them.
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev --no-editable --package collabhub-seed

FROM python:3.12-slim

ARG SEED_PACKAGE

ENV PATH="/app/.venv/bin:$PATH" \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

RUN useradd --create-home --uid 10001 app
WORKDIR /app
COPY --from=builder --chown=app:app /app/.venv /app/.venv
COPY --chown=app:app ${SEED_PACKAGE} /app/seed.tar.gz
USER app

# /status and /healthz only.
EXPOSE 8000
CMD ["seed", "replay", "/app/seed.tar.gz"]

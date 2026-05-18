# ── builder stage ─────────────────────────────────────────────────────────────
FROM python:3.12-slim AS builder

WORKDIR /build

# Install build deps
RUN pip install --no-cache-dir hatchling

COPY pyproject.toml .
COPY src/ src/

# Install project and all runtime dependencies into a prefix we can copy
RUN pip install --no-cache-dir --prefix=/install .

# ── runtime stage ──────────────────────────────────────────────────────────────
FROM python:3.12-slim AS runtime

# curl is required by the HEALTHCHECK
RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

# Non-root user
RUN useradd --uid 1000 --no-create-home --shell /bin/false built

WORKDIR /app

# Copy installed packages from builder
COPY --from=builder /install /usr/local

# Copy application source and Alembic config
COPY --chown=built:built src/ src/
COPY --chown=built:built alembic.ini .

USER built

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
    CMD curl -f http://localhost:8000/health || exit 1

ENTRYPOINT ["uvicorn", "built.main:app"]
CMD ["--host", "0.0.0.0", "--port", "8000", "--workers", "2"]

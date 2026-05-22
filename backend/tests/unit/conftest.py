"""Unit test configuration — set env vars before the built package is imported."""

import os

# Satisfy the Settings validator without a real database or external services.
os.environ.setdefault("INSTANCE_DOMAIN", "built.test")
os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://u:p@localhost/built")
os.environ.setdefault("REDIS_URL", "redis://localhost")
os.environ.setdefault("KUBO_API_URL", "http://localhost:5001")
os.environ.setdefault("KUBO_GATEWAY_URL", "http://localhost:8080")
os.environ.setdefault("SECRET_KEY", "unit-test-secret-key-do-not-use-in-production")
os.environ.setdefault("ADMIN_TOKEN", "unit-test-admin-token")
os.environ.setdefault("DEBUG", "true")

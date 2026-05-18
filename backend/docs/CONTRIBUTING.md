# Contributing to Built

## Development environment

### Prerequisites

- Python 3.12+
- Docker + Docker Compose v2 (for integration tests)
- `git`

### Setup

```sh
git clone https://github.com/your-org/built.git
cd built

# Create a virtual environment
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate

# Install the project in editable mode with dev dependencies
pip install -e ".[dev]"

# Copy env file (unit tests use in-memory SQLite; integration tests need real services)
cp .env.example .env
```

No running containers are required for unit and contract tests — they use
in-memory SQLite via `aiosqlite` and mock external services with `respx`.

---

## Running tests

### Unit and contract tests (no Docker required)

```sh
pytest tests/unit/ tests/contract/ -q
```

### Integration tests (requires Docker)

Integration tests spin up real Postgres and kubo containers via testcontainers:

```sh
docker compose up -d postgres redis kubo
pytest -m integration -q
```

Or let testcontainers manage everything automatically:

```sh
pytest -m integration -q
# testcontainers will pull and start containers as needed
```

### Federation smoke tests

Federation tests require two running instances. Use the two-instance demo setup
described in `docs/DEPLOYMENT.md`, then:

```sh
INSTANCE_A_URL=http://localhost:8001 \
INSTANCE_B_URL=http://localhost:8002 \
pytest -m federation -q
```

### Full test suite

```sh
pytest -q
```

Coverage is reported automatically. The current minimum threshold is set to `0`
during initial development; it will increase as coverage grows.

---

## Code style and linting

The project uses `ruff` for formatting and linting, and `mypy --strict` for
type checking.

```sh
# Format
ruff format src/ tests/

# Lint
ruff check src/

# Type check
mypy --strict src/built/
```

Run all checks together before pushing:

```sh
ruff format src/ tests/ && ruff check src/ && mypy --strict src/built/
```

CI runs these automatically on every push and pull request.

---

## Project structure

```
src/built/
  api/            HTTP layer (FastAPI routers, request/response schemas)
  domain/         Pure domain models and services (no I/O)
  infrastructure/ Database, IPFS, HTTP clients, delivery queue
    db/
      migrations/ Alembic migrations (versions/)
tests/
  unit/           Fast, no-I/O tests
  contract/       API contract tests against an in-process FastAPI app
  integration/    Tests that require real Postgres / kubo (marked `integration`)
  federation/     Two-instance smoke tests (marked `federation`)
playbook/         Specification files — read these before writing code
docs/             Operator and contributor documentation
```

---

## Adding a migration

```sh
# Auto-generate from model changes
alembic revision --autogenerate -m "describe_what_changed"

# Review the generated file in src/built/infrastructure/db/migrations/versions/
# Then apply it locally
alembic upgrade head
```

Migration files are numbered sequentially (`0001_`, `0002_`, …) to make the
history easy to scan.

---

## Pull request guidelines

1. Keep PRs focused — one logical change per PR.
2. All CI checks must pass (lint, type check, unit + contract tests).
3. New endpoints need at least one contract test in `tests/contract/`.
4. New domain services need at least one unit test in `tests/unit/`.
5. Playbook changes (`playbook/`) are separate PRs from code changes — see
   `playbook/00-meta.md § How to update the playbook`.
6. Write commit messages in imperative mood: "Add actor fetch endpoint", not
   "Added" or "Adds".

---

## Reporting issues

Open a GitHub issue with:
- Steps to reproduce
- Expected vs. actual behaviour
- Relevant log output (`docker compose logs api`)
- Built version / commit SHA (`git rev-parse --short HEAD`)

.PHONY: install sync lint format check-format typecheck test test-integration test-federation generate-openapi dev ci

install:
	uv sync --extra dev

sync:
	uv sync --extra dev

lint:
	uv run ruff check src/ tests/

format:
	uv run ruff format src/ tests/

check-format:
	uv run ruff format --check src/ tests/

typecheck:
	uv run mypy --strict src/built/

test:
	uv run pytest tests/unit/ tests/contract/ -v --cov=src/built --cov-report=term-missing --cov-fail-under=77

test-integration:
	uv run pytest tests/integration/ -m integration -v --no-cov

test-federation:
	uv run pytest tests/federation/ -m federation -v --no-cov

generate-openapi:
	uv run python scripts/generate_openapi.py

dev:
	uv run uvicorn built.main:app --reload --host 0.0.0.0 --port 8000

ci: check-format lint typecheck test

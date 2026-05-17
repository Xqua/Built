.PHONY: install lint format check-format typecheck test test-integration test-federation generate-openapi dev ci

install:
	pip install -e ".[dev]"

lint:
	ruff check src/ tests/

format:
	ruff format src/ tests/

check-format:
	ruff format --check src/ tests/

ci: check-format lint typecheck test

typecheck:
	mypy --strict src/built/

test:
	pytest tests/unit/ tests/contract/ -v

test-integration:
	pytest tests/integration/ -m integration -v

test-federation:
	pytest tests/federation/ -m federation -v

generate-openapi:
	python scripts/generate_openapi.py

dev:
	uvicorn built.main:app --reload --host 0.0.0.0 --port 8000

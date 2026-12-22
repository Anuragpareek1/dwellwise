# DwellWise shortcuts (macOS and Linux). On Windows, see RUN_ON_WINDOWS.md.
.PHONY: setup data train api web test lint check

setup:
	cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
	cd frontend && npm install

data:
	cd backend && .venv/bin/python -m app.data.generate

train:
	cd backend && .venv/bin/python -m app.ml.train

api:
	cd backend && .venv/bin/uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

web:
	cd frontend && npm run dev

test:
	cd backend && .venv/bin/pytest -q
	cd frontend && npm test

lint:
	cd backend && .venv/bin/ruff check . && .venv/bin/ruff format --check . && .venv/bin/mypy
	cd frontend && npm run typecheck

check: lint test

.PHONY: up down build logs test-go test-ml test

up:
	docker compose up --build

down:
	docker compose down -v

build:
	docker compose build

logs:
	docker compose logs -f

test-go:
	cd gateway && go test -v ./...

test-ml:
	cd ml && pytest -v

test: test-go test-ml

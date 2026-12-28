# Meetings

Video meetings management app.

| Part | Stack |
|---|---|
| `backend/` | Java 25, Spring Boot 4.1, Spring Data JPA, Flyway, PostgreSQL, Spring Security (JWT resource server, BCrypt), WebSocket (STOMP), springdoc OpenAPI |
| `frontend/` | React 19, TypeScript, Vite, TanStack Query, React Router, Tailwind CSS, HeroUI v3, React Aria Components, Vitest, Playwright |
| Infra | Docker Compose: PostgreSQL 17, LiveKit (video) |

## Prerequisites

JDK 25, Node 22+, Docker.

## Run locally

```sh
docker compose up -d                 # Postgres on :5432, LiveKit on :7880

cd backend && ./mvnw spring-boot:run # API on :8080
cd frontend && npm install && npm run dev   # UI on :5173, proxies /api and /ws to :8080
```

- API docs (Swagger UI): http://localhost:8080/swagger-ui.html
- Health: http://localhost:8080/actuator/health

`npm install` in `frontend/` also installs the Git pre-commit hook ([lefthook](https://lefthook.dev), config in `lefthook.yml`). On each commit it fixes the staged files and re-stages them: oxlint `--fix` and Prettier for `frontend/`, Spotless for `backend/` Java. The commit is blocked only by problems that can't be fixed automatically. Skip it once with `LEFTHOOK=0 git commit ...`.

End-to-end tests (Playwright) run the real stack in a browser: start Postgres (`docker compose up -d postgres`), then `cd frontend && npx playwright install chromium && npm run test:e2e`. They reuse a backend and a dev server that are already running and start them otherwise.

Backend config is overridable via env vars: `DB_URL`, `DB_USER`, `DB_PASSWORD`, `CORS_ALLOWED_ORIGINS`, `JWT_SECRET` (HS256 key, at least 32 bytes; the default is for local dev only), `JWT_TTL` (default `1h`), `STORAGE_DIR` (where uploaded meeting files and avatars are stored; default `~/.meetings/files`, created at startup).

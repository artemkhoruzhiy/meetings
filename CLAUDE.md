# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Monorepo for a video meetings management app. Each part has its own CLAUDE.md with stack-specific commands and conventions:

- `backend/`: Spring Boot 4.1 REST + WebSocket API on Java 25. See `backend/CLAUDE.md`.
- `frontend/`: React 19 + TypeScript SPA built with Vite. See `frontend/CLAUDE.md`.
- `docker-compose.yml`: local infrastructure only (PostgreSQL 17 on :5432, LiveKit on :7880). Both apps run on the host, not in containers.

The two apps build independently; there is no root build tool. Run commands from inside `backend/` or `frontend/`.

## Running the whole stack

```sh
docker compose up -d                          # from repo root
cd backend && ./mvnw spring-boot:run          # :8080
cd frontend && npm run dev                    # :5173
```

Docker is not installed on the current dev machine. Backend and frontend tests do not need it, but running the backend does (it needs Postgres).

## Cross-cutting contracts

- **API contract.** The backend `*Dtos` records are the source of truth. The frontend mirrors them by hand in `frontend/src/api/*.ts`, so any change to a request or response shape must update both sides in the same change. OpenAPI codegen from `/api-docs` is planned and will replace the hand-written types.
- **Errors.** The backend returns RFC 9457 problem details. The frontend `ApiError` reads the `detail` field, so new backend error handling should keep using `ProblemDetail`.
- **URLs.** The frontend always calls relative `/api/...` and `/ws`. The Vite dev proxy forwards them to :8080. The backend's allowed CORS origins (`CORS_ALLOWED_ORIGINS`, default `http://localhost:5173`) must include wherever the frontend is served from.
- **Time.** The API exchanges ISO-8601 UTC instants (`Instant` on the backend, ISO strings on the frontend). Converting to local time is the frontend's job.

## Repository conventions

- The default branch is `main`.
- `.gitattributes` stores text files with LF line endings and `.cmd`/`.bat` files with CRLF. Keep `mvnw` with LF or it breaks on Unix.
- `.claude/skills/heroui-react/` is a project skill installed from `heroui-inc/heroui` (tracked in `skills-lock.json`). `.agents/skills/` is an identical copy for other agents. Don't edit these by hand; reinstall them to update.

## Not yet implemented

- Authentication: Spring Security with OAuth2/OIDC. The identity provider is not chosen yet.
- LiveKit video: the backend will issue room tokens via the LiveKit Java server SDK, and the frontend will use `@livekit/components-react`. The LiveKit container is in Compose but no code uses it.
- HeroUI v3 is the chosen UI library but is not installed yet. The UI currently uses plain Tailwind.

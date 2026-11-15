# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Monorepo for a video meetings management app: Spring Boot API in `backend/`, React SPA in `frontend/`, local infrastructure in `docker-compose.yml` (PostgreSQL, LiveKit). The two apps build independently; there is no root build tool.

## Commands

Backend (run from `backend/`, uses the Maven wrapper; JDK 25 required):

```sh
./mvnw spring-boot:run                      # needs Postgres from `docker compose up -d`
./mvnw test                                 # all tests (H2, no Docker needed)
./mvnw test -Dtest=MeetingControllerTest    # one class; append #methodName for one method
./mvnw clean test                           # use after renaming/moving test resources (stale copies in target/ are picked up otherwise)
```

Frontend (run from `frontend/`):

```sh
npm run dev                  # Vite dev server on :5173
npm test                     # Vitest, single run
npx vitest run src/features/meetings/MeetingsPage.test.tsx   # one file; add -t "name" for one test
npm run lint                 # oxlint
npm run build                # tsc -b type check + production build
```

## Architecture

**Backend (`org.example.meetings`)** is organised package-by-feature. Each feature package (e.g. `meeting/`) holds its entity, repository, service, controller and a `*Dtos` class of request/response records. Controllers take and return DTOs only; JPA entities do not leave the service layer. Cross-cutting code lives in `config/` (CORS, WebSocket) and `common/` (exceptions plus `GlobalExceptionHandler`, which turns them into RFC 9457 `ProblemDetail` responses).

- **Schema is owned by Flyway** (`src/main/resources/db/migration`, `V<n>__desc.sql`). Hibernate runs with `ddl-auto: validate`, so every entity change needs a matching migration or startup fails. Never edit an applied migration; add a new one.
- **Tests** run with `@ActiveProfiles("test")`, which swaps in H2 in PostgreSQL mode (`src/test/resources/application-test.yml`). Flyway migrations run against H2 too, so keep SQL portable or the tests break.
- **Real-time:** STOMP over WebSocket at `/ws`; clients subscribe to `/topic/**` and send to `/app/**` (simple in-memory broker).
- CORS origins come from `app.cors.allowed-origins` and are shared by REST (`/api/**`) and WebSocket config.
- OpenAPI spec is served at `/api-docs`, with Swagger UI at `/swagger-ui.html`.

**Frontend (`frontend/src`)**:

- `app/` holds the app shell: providers (`App.tsx`), routes (`router.tsx`) and `Layout`.
- `api/` holds all backend access. `client.ts` is the single fetch wrapper; it prefixes `/api` and throws `ApiError` carrying the problem-detail `detail`. Each resource module (e.g. `meetings.ts`) exports TS types plus TanStack Query hooks; components use these hooks, never `fetch` directly.
- `features/<name>/` holds pages and components for each domain area.
- `@/` is an alias for `src/`.
- In dev, Vite proxies `/api` and `/ws` to `localhost:8080`, so the frontend always uses relative URLs.
- TS types in `api/*.ts` are hand-written mirrors of the backend `*Dtos` records. Keep them in sync until OpenAPI codegen replaces them.
- `tsconfig` enables `erasableSyntaxOnly`, which rules out TS parameter properties, enums and namespaces.

## Not yet implemented

Authentication (Spring Security, OAuth2/OIDC) and LiveKit integration (token issuing via the LiveKit Java server SDK, `@livekit/components-react` on the frontend). The LiveKit container is present in Compose but is not used by any code yet.

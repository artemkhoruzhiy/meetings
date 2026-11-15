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

## Keeping documentation current

After any change to the project's architecture, update the documentation in the same change, before reporting the work as done. Architecture changes include:

- adding, removing or upgrading a framework, library or tool that changes how code is written, built, run or tested (e.g. installing HeroUI, adding Spring Security, replacing H2)
- a new or changed module, top-level package or `src/` folder, or a new layering or code-organisation pattern
- a change to a cross-cutting contract: API shape conventions, error format, auth, URLs and ports, environment variables, time handling
- new infrastructure (a Compose service, a database, a message broker) or a change to how the stack is run
- a new, renamed or removed command (build, test, lint, run)
- implementing anything listed under "Not yet implemented"

Update whichever of these files the change affects:

| File | Covers |
|---|---|
| `CLAUDE.md` (this file) | Monorepo layout, running the stack, cross-cutting contracts, repo conventions, "Not yet implemented" |
| `backend/CLAUDE.md` | Backend commands, package structure, conventions, database, real-time, tests |
| `frontend/CLAUDE.md` | Frontend commands, `src/` structure, conventions, UI library, tests |
| `README.md` | Human-facing stack table, prerequisites, how to run locally |

Edit the existing text so it describes how the project works now; don't add a changelog. Remove anything that is no longer true, including items in "Not yet implemented" once they exist. Check versions and commands against the project (`pom.xml`, `package.json`, a test run) instead of writing them from memory. Routine feature work that follows the existing patterns, such as a new endpoint or page, does not need documentation changes.

## Repository conventions

- The default branch is `main`.
- **Auto-formatting hook.** `.claude/settings.json` has a PostToolUse hook on `Write|Edit|MultiEdit` that runs `.claude/hooks/format.mjs`. It formats each edited file:
  - files under `frontend/` with Prettier, using the binary in `frontend/node_modules` (so run `npm install` first)
  - `.java` files under `backend/` with Spotless, via `mvnw -o spotless:apply` on that one file (about 4–8 seconds, offline, so the Spotless dependencies must already be in `~/.m2`)
  - nothing else

  The hook never blocks an edit. If formatting fails, the error is passed back as context. After an edit, the file on disk may differ from what was written, so re-read it before another edit to a reformatted region.
- `.gitattributes` stores text files with LF line endings and `.cmd`/`.bat` files with CRLF. Keep `mvnw` with LF or it breaks on Unix.
- Project agent skills (e.g. `heroui-react`, `java-springboot`, `git-commit`) are installed into `.agents/skills/`, with sources and hashes pinned in `skills-lock.json`. Each `.claude/skills/<name>` is a local symlink to `.agents/skills/<name>`. Git records the symlinked files as a second copy rather than as links, so a fresh clone has two copies that nothing keeps in sync. Don't edit skill files by hand; reinstall a skill to update it.

## Not yet implemented

- Authentication: Spring Security with OAuth2/OIDC. The identity provider is not chosen yet.
- LiveKit video: the backend will issue room tokens via the LiveKit Java server SDK, and the frontend will use `@livekit/components-react`. The LiveKit container is in Compose but no code uses it.
- HeroUI v3 is the chosen UI library but is not installed yet. The UI currently uses plain Tailwind.

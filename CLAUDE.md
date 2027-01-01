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

Backend and frontend unit tests do not need Docker, but running the backend does (it needs Postgres), and so do the frontend's Playwright e2e tests (`npm run test:e2e`). To start only the database: `docker compose up -d postgres`.

## Cross-cutting contracts

- **API contract.** The backend `*Dtos` records are the source of truth. The frontend mirrors them by hand in `frontend/src/api/*.ts`, so any change to a request or response shape must update both sides in the same change. OpenAPI codegen from `/api-docs` is planned and will replace the hand-written types.
- **Errors.** The backend returns RFC 9457 problem details. The frontend `ApiError` reads the `detail` field, so new backend error handling should keep using `ProblemDetail`. A 400 from Bean Validation also carries `errors`, a map of request field name to message (`{"login": "Enter a login"}`). A field that a service refuses, such as a wrong current password, is answered the same way. The frontend exposes the map as `ApiError.fieldErrors` and shows each message under its form field, so validation messages must be written for end users.
- **URLs.** The frontend always calls relative `/api/...` and `/ws`. The Vite dev proxy forwards them to :8080. The backend's allowed CORS origins (`CORS_ALLOWED_ORIGINS`, default `http://localhost:5173`) must include wherever the frontend is served from.
- **Auth.** `POST /api/auth/register` (`{login, password}`) returns 201 with the user, or 409 if the login is taken. The backend strips surrounding whitespace from `login` on register and login. `POST /api/auth/login` returns `{token, tokenType: "Bearer", expiresAt}`. The token is an HS256 JWT with `sub` = login, `uid` = user id and `ver` = the user's token version, signed with `JWT_SECRET` and valid for `JWT_TTL` (default `1h`). Bad credentials return 401 with the same `detail` whether the login exists or not. Every other `/api/**` call needs `Authorization: Bearer <token>` and otherwise gets 401 with a problem-details body. `GET /api/auth/me` returns the token's owner. `PUT /api/profile/password` (`{currentPassword, newPassword}`) changes the password, raises the token version and returns a new token in the same shape as login. Every token issued before, including the caller's, then gets 401, so the client must store the returned one. A refused change is a 400 with a field error, never a 401, and changes nothing. A token without `ver` counts as version 0, the one every account starts with. Public without a token: `POST /api/auth/register`, `POST /api/auth/login`, `/actuator/health`, `/api-docs`, Swagger UI and the `/ws` handshake. The frontend stores the token in localStorage and drops it on any 401, unless a password change has replaced it since that request was sent.
- **Ownership.** User data is scoped to the token's `uid`. `/api/meetings` lists, fetches and creates only the caller's meetings, and `/api/meetings/{id}/files/**` works only on files of the caller's meetings. Another user's resource answers 404, exactly like a missing one, so ids can't be probed.
- **Time.** The API exchanges ISO-8601 UTC instants (`Instant` on the backend, ISO strings on the frontend). Converting to and from wall-clock time is the frontend's job. The account stores how the user wants to see and enter times: `PUT /api/profile/preferences` (`{timeZone, timeFormat}`) replaces both settings, and every user response returns them. `timeZone` is an IANA id, or null for "Automatic" (the device's zone, the default); `timeFormat` is `TWENTY_FOUR_HOUR` (the default) or `TWELVE_HOUR`. They never change a stored or exchanged instant.

## Feature design documents

- **Meeting file upload.** When working on file upload functionality (uploading, listing, downloading, deleting and processing meeting files, file counts, or deleting a meeting with its files), use `docs/meeting-file-upload-research.md` for implementation guidance. Read it together with the PRD (`docs/meeting-file-upload.md`) and the plan (`docs/meeting-file-upload-plan.md`). Items marked "⚠ verify" are unconfirmed and need a test before you rely on them.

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
- **Git pre-commit hook.** [lefthook](https://lefthook.dev) runs the `pre-commit` jobs in the root `lefthook.yml`. It is a devDependency of `frontend/`, and `npm install` there installs the hook into `.git/hooks` (via the `prepare` script). Each job fixes the staged files and re-stages them (`stage_fixed`); unstaged changes in the same file are left out of the commit.
  - `frontend/`: `oxlint --fix`, then Prettier, on staged files.
  - `backend/src/**/*.java`: Spotless `apply` on just the staged files, via `.lefthook/spotless-apply.mjs` (a few seconds; uses `mvnw`).

  The commit fails only on problems that can't be fixed automatically: an oxlint error (warnings pass) or Java Spotless can't parse. To skip the hook once, use `LEFTHOOK=0 git commit`. To run it without committing, use `npx --prefix frontend lefthook run pre-commit`.
- **Browser-closing hook.** A `Stop` hook (`.claude/hooks/close-browser.mjs`) reads the session transcript when Claude is about to end a turn. If any Playwright MCP tool was called after the last `mcp__playwright__browser_close`, it blocks the stop once and asks Claude to close the browser. The browser stays open between calls within a turn, so multi-step checks keep their page state. Playwright calls made by a subagent land in the subagent's own transcript, which this hook doesn't read, so a subagent that uses the browser must close it itself.
- **Ralph loop hook.** A second `Stop` hook (`.claude/hooks/stop.js`, needs `node`, `gh` and `claude` on PATH; timeout 4 hours) reads `.claude/ralph.config.json` (`active`, `prompt`, `maxTurns`, `maxIterations`, optional `reviewModel` (default `opus`), and either `phases`, a list of `{milestone, branch}`, or a single `milestone` and `branch`); the prompt points Claude to the working rules in `.claude/ralph.md`. It does nothing unless `active` is `true` and the current branch equals the current phase's `branch`. On that branch it starts `claude -p` with the prompt while the milestone has open issues. After that it has `claude -p --model <reviewModel>` push the branch and create a PR (unless an open or merged one exists), then review it and comment on it (the hook is skipped inside those two runs via `RALPH_REVIEW`), and moves on to the next phase. `maxTurns` is passed to each run as `--max-turns`, and `maxIterations` caps the number of issue runs per phase (counted, with the phase index, in the git-ignored `.claude/ralph.iterations.json`). A milestone with no open issues counts as completed. The phase index outlives config edits, so run `ralph-start.js` after changing `phases`. To start a chain by hand, run `node .claude/ralph-start.js [branch]` (`active` must be `true`): it takes the phase with that branch (the first phase without an argument), checks the branch out (from `origin` if it exists only there, or newly created from `origin/main`), resets the counter and runs the first iteration; it stops if the config on that branch differs, because the hook would read that copy; the hook starts the following ones.
- **End-to-end tests.** `frontend/e2e/` holds Playwright specs that run against the real stack (see `frontend/CLAUDE.md`). Work red-green: write or update the spec first and watch it fail, make it pass, and run the whole suite (`cd frontend && npm run test:e2e`, Postgres must be up) before every commit that touches app code. Nothing enforces this in Git yet; it is a rule for Claude.
- `.gitattributes` stores text files with LF line endings and `.cmd`/`.bat` files with CRLF. Keep `mvnw` with LF or it breaks on Unix.
- Project agent skills (e.g. `heroui-react`, `java-springboot`, `git-commit`) are installed into `.agents/skills/`, with sources and hashes pinned in `skills-lock.json`. Each `.claude/skills/<name>` is a local symlink to `.agents/skills/<name>`. Git records the symlinked files as a second copy rather than as links, so a fresh clone has two copies that nothing keeps in sync. Don't edit skill files by hand; reinstall a skill to update it.

## Not yet implemented

- Controls for the time zone and time format. The API stores both settings and the whole frontend follows them, but they can only be changed through the API: the profile page has no fields for them yet.
- WebSocket authentication. The `/ws` handshake is public and STOMP frames are not checked for a token yet.
- Roles and sharing. Each meeting belongs to the user who created it and only that user can see it; there are no roles, participants or shared meetings yet.
- Token refresh, and revoking a single token. Tokens can't be renewed. A password change revokes all tokens of the account, but logging out only discards the token in the browser.
- LiveKit video: the backend will issue room tokens via the LiveKit Java server SDK, and the frontend will use `@livekit/components-react`. The LiveKit container is in Compose but no code uses it.
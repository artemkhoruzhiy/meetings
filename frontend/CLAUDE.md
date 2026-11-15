# CLAUDE.md (frontend)

React 19 + TypeScript 7 SPA built with Vite 8. See the root `CLAUDE.md` for the API contract shared with the backend.

## Commands

```sh
npm run dev                                              # :5173, proxies /api and /ws to :8080
npm test                                                 # Vitest, single run
npm run test:watch                                       # Vitest watch mode
npx vitest run src/features/meetings/MeetingsPage.test.tsx        # one file
npx vitest run -t "renders meetings returned by the API"          # one test by name
npm run lint                                             # oxlint (config in .oxlintrc.json)
npm run format                                           # Prettier, write
npm run format:check                                     # Prettier, check only
npm run build                                            # tsc -b type check, then production build to dist/
```

`npm run build` is the only command that type-checks; `dev` and `test` do not. Run it before considering a change done.

## Structure (`src/`)

- `app/` holds the app shell: `App.tsx` (providers such as the QueryClient), `router.tsx` (route table) and `Layout.tsx` (nav plus `<Outlet />`).
- `api/` holds all backend communication.
  - `client.ts` provides `api<T>(path, init)`, the only place that calls `fetch`. It prefixes `/api`, sets JSON headers, and throws `ApiError(status, detail)` built from the backend's problem-details body. Auth headers will be added here.
  - `<resource>.ts` holds the TS types mirroring the backend DTOs, a query-key object, and `useX` / `useCreateX` TanStack Query hooks.
- `features/<area>/` holds pages and components for one domain area, with tests next to them (`*.test.tsx`).
- `test/setup.ts` holds Vitest setup (jest-dom matchers).

Import across folders with the `@/` alias (for `src/`), e.g. `@/api/meetings`.

## Conventions

- **Data access.** Components never call `fetch` or `api()` directly. They use hooks from `api/`. Mutations invalidate the matching query keys in `onSuccess`.
- **Server state vs UI state.** Server data lives in TanStack Query; don't copy it into `useState`. Local `useState` is for form and UI state only.
- **Types.** Types in `api/*.ts` mirror the backend `*Dtos` records by hand. If a backend DTO changes, update its mirror in the same change.
- **Dates.** The API sends and receives ISO UTC strings. Convert at the edges: format with `Intl.DateTimeFormat` for display, and use `new Date(local).toISOString()` when sending.
- **Routing.** Use React Router v8 imported from `react-router` (not `react-router-dom`), with a data router built with `createBrowserRouter`. Register new pages in `app/router.tsx` as children of `Layout`.
- **Styling.** Tailwind CSS v4 via `@tailwindcss/vite`. There is no `tailwind.config.js`; configuration lives in CSS (`src/index.css`).
- **TypeScript rules.** `erasableSyntaxOnly` is on, so TS `enum`s, `namespace`s and constructor parameter properties are not allowed. Use union types, `as const` objects and explicit fields instead. `noUnusedLocals` and `noUnusedParameters` are also on.
- **Named exports** for components and hooks; no default exports.
- **Formatting.** Prettier (`.prettierrc.json`: no semicolons, single quotes, width 120). The Claude Code hook runs it on every edited file under `frontend/`.

## UI library: HeroUI v3 (planned)

HeroUI v3 (`@heroui/react`) is the chosen component library but is not installed yet. Its requirements (React 19 or newer, Tailwind 4 or newer) are already met. Before writing HeroUI code, use the `heroui-react` project skill, which fetches the current v3 docs. The v3 API differs a lot from v2/NextUI examples found online. Prefer its date and time components (built on `@internationalized/date`) for meeting scheduling over native inputs.

## Tests

Use Vitest with globals (`test`, `expect` and `vi` need no import), jsdom and Testing Library. Mock the network with `vi.stubGlobal('fetch', ...)`. Wrap components that use query hooks in a fresh `QueryClientProvider` per test.

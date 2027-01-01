# CLAUDE.md (frontend)

React 19 + TypeScript 7 SPA built with Vite 8. See the root `CLAUDE.md` for the API contract shared with the backend.

## Commands

```sh
npm run dev                                              # :5173, proxies /api and /ws to :8080
npm test                                                 # Vitest, single run
npm run test:watch                                       # Vitest watch mode
npm run test:e2e                                         # Playwright end-to-end tests against the real stack (see Tests)
npm run test:e2e:ui                                      # the same in Playwright's UI mode
npx vitest run src/features/meetings/MeetingsPage.test.tsx        # one file
npx vitest run -t "renders meetings returned by the API"          # one test by name
npm run lint                                             # oxlint (config in .oxlintrc.json)
npm run format                                           # Prettier, write
npm run format:check                                     # Prettier, check only
npm run build                                            # tsc -b type check, then production build to dist/
```

`npm run build` is the only command that type-checks; `dev` and `test` do not. Run it before considering a change done.

## Structure (`src/`)

- `app/` holds the app shell: `App.tsx` (providers: the QueryClient and HeroUI's `I18nProvider`), `locale.ts` (`LOCALE`), `router.tsx` (route table), `RequireAuth.tsx` (route guard) and `Layout.tsx` (nav with a link to the profile and a log-out button, plus `<Outlet />`; the link shows the avatar, or initials, and the display name, or the login; below `sm` only the avatar or initials).
- `api/` holds all backend communication.
  - `client.ts` provides `api<T>(path, init)` for JSON calls and `apiFetch(path, init)` for raw responses (e.g. a file download as a blob); these are the only places that call `fetch`. They prefix `/api`, add `Authorization: Bearer <token>` when a token is stored (`authHeaders()`), clear the token on a 401, and throw `ApiError(status, detail, fieldErrors)` built from the backend's problem-details body (`fieldErrors` is its `errors` map, empty when absent). `toApiError()` does the 401 and error handling, so requests that can't use `fetch` share it.
  - `meetingFiles.ts` holds meeting files: `useMeetingFiles` (with `{poll: true}` it refetches every 2 s while any file is `PROCESSING`; the dialog's list uses it), `useDeleteMeetingFile`, `useDownloadMeetingFile` (fetches the content as a blob with the token, then saves it under the original name with `saveFile` from `lib/`) and `useFileUploads`. Uploads use `XMLHttpRequest`, because `fetch` has no upload progress events, and send the `File` in a `FormData` so the browser streams it from disk. `useFileUploads(meetingId)` uploads each file in its own request, three at a time, keeps per-file progress in React state and refreshes the file list and the meetings list (which shows each meeting's file count) when one finishes. Call it in a component that outlives the dialog (`MeetingFilesButton`), so progress survives closing and reopening it. It isn't a `useMutation` (one hook can't hold a queue of requests), so it refreshes the list itself after each upload instead of in `onSuccess`. `useDeleteMeetingFile` refreshes both lists in `onSuccess`.
  - `token.ts` stores the JWT and its expiry in localStorage (`getToken`, `setToken`, `clearToken`). `useIsAuthenticated()` re-renders on login, logout or a rejected token, which is how the guard sends users back to `/login`.
  - `auth.ts` holds `useLogin` (drops all cached data first, because a session that expired leaves it behind), `useRegister` (registers only; `RegisterPage` then logs in, and sends the user to `/login` if only that step fails), `useCurrentUser` (`/auth/me`) and `useLogout`, which clears the token and the whole query cache.
  - `profile.ts` holds `useUpdateProfile` (`PUT /profile`), `useUploadAvatar` and `useRemoveAvatar`, which all refetch `/auth/me` after saving, and `useAvatar(avatarId)`, which fetches the picture with the token and returns it as a data URL. The query key contains `User.avatarId`, which changes with every new avatar, so the picture is never invalidated by hand.
  - `<resource>.ts` holds the TS types mirroring the backend DTOs, a query-key object, and `useX` / `useCreateX` TanStack Query hooks.
- `features/<area>/` holds pages and components for one domain area, with tests next to them (`*.test.tsx`).
  - `features/home/` holds `HomePage`, the index route (`/`) and the default destination after login: a greeting, the number of upcoming meetings, the next three, and a "New meeting" link to `/meetings#new-meeting` (the create form focuses its title field on that hash).
  - `features/meetings/` holds `MeetingsPage` and `CreateMeetingForm`. The form picks a date (HeroUI `DatePicker`, no past days), a start time and an end time, both from 15-minute slots (`Select`). The date defaults to today and both times start empty. The end stays disabled until a start is picked, then defaults to one hour later and keeps the meeting's length when the start moves. The slot maths lives in `meetingTime.ts`. `upcoming.ts` picks meetings that haven't ended, soonest first (used here and on the home page). `MeetingsPage` lists only meetings that haven't ended, grouped by the day they start on (`groupByDay`, headed "Today" / "Tomorrow" / weekday plus date via `dayHeading`). Under its day heading each meeting shows just its times (`formatTimeRange`: "19:00–20:00"), plus the end date when it runs past midnight ("23:00 – 22 Nov, 01:00"). These helpers live in `formatMeetingTime.ts`. Each meeting row has a "Files" button (`MeetingFilesButton.tsx`) that opens a dialog with an upload area (file picker and drag and drop), per-file upload progress and the meeting's files; clicking a file downloads it, and each file shows its kind and has a "Delete" action behind a confirmation. Files that are over 100 MB or of an unsupported type are rejected before uploading, with a message each (`validateFile.ts`, which mirrors the backend's size limit and supported extensions, so change both together); the other files still upload. A meeting with files shows its count ("· 2 files") after its times. Each meeting row also has a "Delete" button (`useDeleteMeeting` in `api/meetings.ts`) behind a confirmation that names the meeting's file count, since its files are deleted with it. The row disappears once the meetings list refetches, which also unmounts its "Files" dialog; a failed delete shows the backend's `detail` in the row. Each file shows a status chip; a `FAILED` file shows its `failureReason` and keeps its "Delete" action, and a `READY` file shows its detected type, a recording's duration and a PDF's page count. `formatFile.ts` formats file sizes (1024 steps, like the backend's limit), upload times, durations, page counts and detected content types.
  - `features/auth/` holds `LoginPage` and `RegisterPage`, which share `AuthShell` (page frame, tab title, redirect when already logged in) and `PasswordField` (show/hide toggle).
  - `features/profile/` holds `ProfilePage` (`/profile`): the avatar, the login, read-only, and a form for the display name. `AvatarEditor` uploads, replaces and removes the avatar. A chosen file is checked (`validateAvatar.ts`, which mirrors the backend's size limit and types, so change both together) and decoded with `createImageBitmap`, which fails for content that isn't a picture and applies the EXIF orientation. `CropDialog` then draws the crop on a 512×512 canvas and uploads that canvas as a PNG, so the preview is exactly what is saved. The picture moves by dragging, by arrow keys or by clicking a point to centre it, and zooms with a slider or two fingers. The geometry lives in `crop.ts`, in the picture's own pixels.
- `lib/` holds code shared by several features: `useNow` (the current time, refreshed every minute, so time-based views such as "Now" badges and today's free slots stay current) `toFormErrors`, which turns a failed request into field-level and form-level messages for HeroUI's `Form validationErrors`, `saveFile`, which saves a blob through the browser's download prompt under a given name, `UserAvatar`, the user's avatar or initials (header and profile page), and `ConfirmDialog`, which asks before something is deleted for good. Features import from `lib/`, `api/` and `app/`; when a helper is needed by a second feature, move it here instead of importing across `features/` folders (`home` may read `meetings`, which owns the meeting helpers).
- `test/setup.ts` holds Vitest setup (jest-dom matchers). `test/fakeXhr.ts` is a fake `XMLHttpRequest` for upload tests, `test/download.ts` has `stubBlobDownload()` for tests that save a file, `test/pictures.ts` has `stubPictures()` for tests that show or crop pictures (jsdom decodes no images and has no canvas), and `test/token.ts` has `inAnHour()` for token expiries.

Import across folders with the `@/` alias (for `src/`), e.g. `@/api/meetings`.

## Conventions

- **Data access.** Components never call `fetch` or `api()` directly. They use hooks from `api/`. Mutations invalidate the matching query keys in `onSuccess`. The exception is `useFileUploads`, which isn't a `useMutation` and refreshes the file list after each upload itself.
- **Server state vs UI state.** Server data lives in TanStack Query; don't copy it into `useState`. Local `useState` is for form and UI state only.
- **Types.** Types in `api/*.ts` mirror the backend `*Dtos` records by hand. If a backend DTO changes, update its mirror in the same change.
- **Dates.** The API sends and receives ISO UTC strings. Convert at the edges: format with `Intl.DateTimeFormat(LOCALE, …)` for display (never `undefined`, which follows the browser's language; `LOCALE` from `app/locale.ts` is `en-GB`, so the UI is always English with a 24-hour clock), and turn local wall-clock values into instants with `Date(...).toISOString()` when sending. Date pickers work with `CalendarDate` from `@internationalized/date` (a direct dependency, shared with HeroUI's date components).
- **Routing.** Use React Router v8 imported from `react-router` (not `react-router-dom`), with a data router built with `createBrowserRouter`. Register new pages in `app/router.tsx` as children of `Layout`, which sits inside `RequireAuth`, so pages require login by default. `/login` and `/register` are the only routes outside the guard. They pass `{from, notice, login}` to each other in router state (`authLocationState.ts`).
- **Styling.** Tailwind CSS v4 via `@tailwindcss/vite`. There is no `tailwind.config.js`; configuration lives in CSS (`src/index.css`), which imports `tailwindcss` and then `@heroui/styles`. Keep that order.
- **TypeScript rules.** `erasableSyntaxOnly` is on, so TS `enum`s, `namespace`s and constructor parameter properties are not allowed. Use union types, `as const` objects and explicit fields instead. `noUnusedLocals` and `noUnusedParameters` are also on.
- **Named exports** for components and hooks; no default exports.
- **Formatting.** Prettier (`.prettierrc.json`: no semicolons, single quotes, width 120). The Claude Code hook runs it on every edited file under `frontend/`, and the Git pre-commit hook (lefthook, see the root `CLAUDE.md`) runs `oxlint --fix` and Prettier on staged files.

## UI library: HeroUI v3

HeroUI v3 (`@heroui/react` and `@heroui/styles`, 3.2) is installed and its styles are loaded globally from `src/index.css`. No provider is needed. Existing pages still use plain Tailwind elements; use HeroUI components for new UI and when touching old UI. Components are compound (`<Card><Card.Header>…`), use semantic variants (`primary`, `secondary`, `danger`, …) rather than raw colours, and take `onPress` rather than `onClick`. Theme colours are `oklch` CSS variables (`--accent`, `--background`, …) that can be overridden in `src/index.css`. It already overrides the light theme's `--field-border`, `--field-border-width`, `--accent`, `--danger` and `--muted`, because HeroUI's defaults fail WCAG AA contrast (invisible field borders; white-on-accent, danger text and muted text on the page background below 4.5:1); keep new overrides at AA. Form fields use `TextField` + `Label` + `Input` + `Description` + `FieldError` inside a `Form`, with `validate` for client-side messages and `validationErrors` for server ones (see `features/auth/`). Before writing HeroUI code, use the `heroui-react` project skill, which fetches the current v3 docs. The v3 API differs a lot from v2/NextUI examples found online. Prefer its date and time components (built on `@internationalized/date`) for meeting scheduling over native inputs.

HeroUI has no file picker or drop zone, so those come from `react-aria-components` (the React Aria library HeroUI is built on, a direct dependency pinned to the exact version `@heroui/react` pins, so npm keeps one copy; bump both together): `FileTrigger` wraps a HeroUI `Button`, and `DropZone` takes a `className` function for its drop-target state. Use it only for components HeroUI doesn't have.

## Checking UI changes

After any change that affects how the UI looks or behaves (a page, component, style, theme variable or form), check it visually with the `ui-ux-pro-max` project skill before reporting the work as done. Passing tests and a clean build are not enough.

Do the check through the Playwright MCP server (configured in `.mcp.json`, tools `mcp__playwright__*`). Don't use other browsers (Claude in Chrome, the built-in browser pane) or ad-hoc Playwright scripts for it. If the Playwright MCP server isn't available, say so in your report instead of skipping the check silently.

1. Start the app (`npm run dev`; start the backend too if the screen needs data) and open the changed screens with `browser_navigate`. Use `browser_resize` for viewport widths, `browser_snapshot` and `browser_take_screenshot` to look at the screen, `browser_press_key` (Tab) for keyboard focus, and `browser_evaluate` to measure contrast, sizes and scroll width.
2. Look at every changed screen at 375px and 1280px wide, and in each state it can be in: empty, filled, loading, validation errors, server error.
3. Review it against the skill's rules and measure in the browser instead of guessing. At minimum check:
   - text contrast of at least 4.5:1, and 3:1 for field borders and icons
   - touch targets of at least 44×44px on mobile
   - input text of at least 16px on mobile
   - a visible focus ring when moving through the screen with the keyboard
   - errors shown next to the field they belong to
   - no horizontal scroll
4. Fix what fails, look at it again, and say in your report what you checked and what you changed.

## Tests

Use Vitest with globals (`test`, `expect` and `vi` need no import), jsdom and Testing Library. Mock the network with `vi.stubGlobal('fetch', ...)`, and meeting file uploads with `vi.stubGlobal('XMLHttpRequest', FakeXhr)` from `test/fakeXhr.ts` (jsdom fires no upload progress events; the test calls `progress()` and `respond()` on each request in `FakeXhr.requests`). Select files by firing `change` on the `input[type=file]` with a `files` array. Wrap components that use query hooks in a fresh `QueryClientProvider` per test. The token lives in jsdom's localStorage, so tests that touch auth call `localStorage.clear()` in `beforeEach`. To test routing, render `createMemoryRouter` with `RouterProvider` (see `LoginPage.test.tsx`). Select fields with a regex label (`getByLabelText(/^Login/)`), since HeroUI adds a required marker to the label.

### End-to-end tests (Playwright)

`e2e/*.spec.ts` hold Playwright Test specs (`playwright.config.ts`, Chromium only). They drive the real app through the browser: `auth.spec.ts` (register, log in and out, wrong password, taken login, route guard), `meetings.spec.ts` (create, list, delete, per-user isolation), `profile.spec.ts` (profile page and display name), `avatar.spec.ts` (avatar upload, cropping by mouse, touch and keyboard, rejected files and removal) and `files.spec.ts` (upload, download, delete, rejected types, file counts). Vitest does not pick them up (`e2e/**` is excluded in `vite.config.ts`).

- **They need the whole stack.** Start Postgres first (`docker compose up -d postgres`). Playwright reuses a backend on :8080 and a Vite server on :5173 if they are running, and otherwise starts them itself (`webServer` in the config). The first run on a machine needs `npx playwright install chromium`.
- **Data.** Tests share one database and never clean it up. Each test makes its own user with a unique login (`uniqueLogin()` in `e2e/helpers.ts`), so tests are independent and can run in parallel. `loginAsNewUser(page)` registers through the API and puts the token in localStorage (same key as `api/token.ts`), so only the auth specs go through the forms.
- **Selectors.** Use roles and accessible names, e.g. `getByLabel(/^Login/)` (HeroUI adds a required marker to labels) and `getByRole('button', { name: /Starts/ })` (a select's button is named "Select time Starts*"). A meeting's title is a heading; the confirmation dialogs repeat the title in text, so match meetings by heading.
- **Red-green flow.** For a change to user-facing behaviour, add or update the e2e spec first and run it to see it fail (red), then implement the change and run it again until it passes (green). Before committing any change that touches `frontend/src`, `frontend/e2e` or `backend/src`, run the whole suite (`npm run test:e2e`) and fix what fails; don't commit on red. Restart the backend first after backend changes, because the tests reuse a backend that is already running and would otherwise test old code. Say in the report if the suite couldn't run (for example Postgres is down) instead of skipping it silently.
- Reports and traces go to `playwright-report/` and `test-results/` (git-ignored). Open a trace with `npx playwright show-trace <trace.zip>`.

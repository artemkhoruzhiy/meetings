# Plan: User profile

- **PRD:** [User profile](user-profile.md)
- **Date:** 2026-12-21

Within each part the API comes first, then the UI. Phases 1 and 2 are the tracer bullet: a profile page that saves one value end to end. After them come the avatar (3–4), the password (5–6) and the time settings (7–9). Every phase leaves a working app. Response fields are only ever added, never changed, so earlier UI keeps working.

The profile endpoints live under `/api/profile` and take no user id, so they can only ever act on the token's owner.

## Phase 1: Display name (API)

**Goal:** A signed-in user can set and clear their display name through the API.

**Affects:** backend (`auth` package or a new `profile` package), database (migration on `users`).

**Tasks:**

1. Add a Flyway migration with a nullable `display_name` column on `users`.
2. Add `PUT /api/profile` with `{displayName}`. Strip surrounding whitespace, store an empty value as null, and reject more than 50 characters with a 400 that has a field error.
3. Add `displayName` to `UserResponse`, so `GET /api/auth/me` returns it.
4. Add tests: set, clear with whitespace only, 51 characters, 401 without a token, and another user's name is unaffected.

**Done when:** With curl, a saved name is returned by `/api/auth/me` after a new login, a whitespace-only value removes it, and 51 characters get 400. Tests pass. (AC 3 at the API level.)

## Phase 2: Profile page and header (UI)

**Goal:** A user opens their profile from the header, sees their login and changes their display name.

**Affects:** frontend (`src/api`, new `src/features/profile`, `src/app`), e2e tests, frontend docs.

**Tasks:**

1. Write the e2e spec for opening the profile and changing the name, and see it fail.
2. Add a `/profile` route inside the route guard, with a page that shows the login (read-only) and a display name form with field errors.
3. Make the name in the header a link to the profile, reachable at 375px too (today it is hidden there). Show the display name, or the login, with initials next to it.
4. Show the display name everywhere else the login is shown as the user's name (e.g. the home page greeting), and refresh `me` after saving.
5. Add component tests and update `frontend/CLAUDE.md`.

**Done when:** In the running app, the header link opens the profile, a saved name appears in the header without a reload and survives a new login, and clearing it brings back the login. Signed out, `/profile` redirects to the login page. Unit and e2e tests pass. (AC 1, 2, 3.)

## Phase 3: Avatar storage (API)

**Goal:** A user can upload, read, replace and delete their avatar through the API.

**Affects:** backend, database (migration on `users`), file storage, an image library for WebP, docs.

**Tasks:**

1. Add a migration for the avatar reference on `users`, and add to `UserResponse` a field that changes whenever the avatar changes and is null without one.
2. Add `PUT /api/profile/avatar` (multipart). Accept JPEG, PNG and WebP up to 5 MB, judged by content: 413 over the limit, 415 otherwise. Check the pixel dimensions before decoding, so a small file can't exhaust the memory.
3. Re-encode the image before storing it: apply the EXIF orientation, scale to at most 512×512 and drop all metadata. Java can't decode WebP by itself, so add a library for it.
4. Add `GET` and `DELETE /api/profile/avatar`. Keep avatars in the storage directory, apart from meeting files, and delete the old image on replace and on delete.
5. Add tests (formats, size, a non-image renamed to `.jpg`, a rotated JPEG with GPS data, replace, delete, 401) and update `backend/CLAUDE.md`.

**Done when:** With curl, a JPEG, a PNG and a WebP each upload and come back at most 512×512 without EXIF. A rejected upload leaves the previous avatar. Replace and delete leave no old image on disk, and the avatar survives a restart. Tests pass. (AC 6–10 at the API level.)

## Phase 4: Avatar with crop (UI)

**Goal:** A user picks an image, crops it, saves it and sees it in the header. They can remove it.

**Affects:** frontend (`src/api`, `src/features/profile`, `src/app`), e2e tests.

**Tasks:**

1. Write the e2e spec for upload, rejected file and removal, and see it fail.
2. Add avatar hooks in `api/` that load the image with the token, and show it (or initials) on the profile page and in the header.
3. Add file selection that rejects files over 5 MB or of another type with a message naming the limit or the accepted types.
4. Add a square crop dialog with move and zoom that works with mouse, touch and keyboard, and upload the cropped result.
5. Add "Remove" with a confirmation, component tests, and the visual check at 375px and 1280px.

**Done when:** In the running app, the saved avatar matches the cropped area and appears on the page and in the header without a reload. The crop works with the keyboard alone and by touch at 375px. After removal, initials are shown. Tests pass. (AC 4, 5, 6, 8.)

## Phase 5: Password change and session revocation (API)

**Goal:** A user can change their password through the API, which invalidates every other token of the account.

**Affects:** backend (`auth`, `config/SecurityConfig`), database (migration on `users`), docs.

**Tasks:**

1. Add a token version to `users` (migration) and as a JWT claim. Reject a token with an outdated version with 401. A token without the claim counts as the initial version, so nobody is signed out by the deployment.
2. Add `PUT /api/profile/password` with `{currentPassword, newPassword}`. A wrong current password, a new password outside 8–72 characters or one equal to the current password get 400 with a field error, never 401.
3. On success, raise the version and return a new token for the caller's session.
4. Add tests: old and new password at login, the old token gets 401, the new one works, and a failed change leaves everything as it was.
5. Update the auth contract in the root `CLAUDE.md` (including "Not yet implemented") and `backend/CLAUDE.md`.

**Done when:** With curl and two tokens for one account, a change with one returns a new token that works, while both old ones get 401. Only the new password signs in. Tests pass. (AC 11–14 at the API level.)

## Phase 6: Password form (UI)

**Goal:** A user changes their password on the profile page and stays signed in.

**Affects:** frontend (`src/api`, `src/features/profile`), e2e tests.

**Tasks:**

1. Write the e2e spec with two browser contexts, and see it fail.
2. Add a form with the current password, the new password and its repetition, with field errors for length, mismatch and the backend's messages.
3. On success, store the returned token, clear the fields and show a success message.
4. Add component tests and the visual check.

**Done when:** In the running app, after a change the current browser keeps working and a second one lands on the login page at its next request. A wrong current password shows an error under its field without signing out. Tests pass. (AC 11–14.)

## Phase 7: Time settings (API)

**Goal:** The account stores a time zone and a time format.

**Affects:** backend, database (migration on `users`).

**Tasks:**

1. Add a migration for a nullable time zone (null means "Automatic") and a time format that defaults to 24-hour, so existing accounts need no action.
2. Add `PUT /api/profile/preferences`, rejecting an unknown IANA zone or format with a field error.
3. Add both values to `UserResponse`.
4. Add tests for the defaults, saving, invalid values and 401.

**Done when:** With curl, `/api/auth/me` returns the defaults for an existing account and the saved values after a new login. An unknown zone gets 400. Tests pass. (AC 19 at the API level.)

## Phase 8: Show and enter times in the stored settings (UI)

**Goal:** Everything that shows or takes a date or time follows the account's zone and format. There are no controls yet, so with the defaults nothing looks different.

**Affects:** frontend (`src/lib`, `src/features/home`, `src/features/meetings`, `src/app`).

**Tasks:**

1. Add the two settings to the `User` type and one shared source of the effective zone and format, so times aren't shown in the wrong zone while `me` loads.
2. Format all times through it: the home page, the meetings list and file upload times.
3. Compute calendar days in the chosen zone: grouping, "Today" / "Tomorrow" and the home page dates.
4. Use the zone and format in the meeting creation form: past days, start and end slots, and conversion to UTC.
5. Add unit tests with a chosen zone different from the device's, including a day boundary and a daylight saving change.

**Done when:** With `Asia/Tokyo` and 12-hour set through the API, a 12:00 UTC meeting shows 9:00 pm, creating one at 10:00 saves 01:00 UTC, and headings and slots follow Tokyo's date. With the defaults, the existing unit and e2e tests pass unchanged. (AC 15–18.)

## Phase 9: Time settings on the profile page (UI)

**Goal:** A user chooses their time zone and format in the profile.

**Affects:** frontend (`src/api`, `src/features/profile`), e2e tests.

**Tasks:**

1. Write the e2e spec for changing the zone and format, and see it fail.
2. Add a time zone selector with search, "Automatic" first, and a 24-hour / 12-hour choice.
3. Save them and apply them across the app without a reload.
4. Add component tests and the visual check.

**Done when:** In the running app, a saved choice changes the times on the home page and meetings list at once, and is still applied after signing in on another browser. Unit and e2e tests pass. (AC 15, 19.)

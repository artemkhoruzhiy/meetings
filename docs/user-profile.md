# PRD: User profile

- **Date:** 2026-12-21
- **Status:** draft

## Goal

A user is known to the app only by their login, cannot change their password, and sees meeting times in whatever zone the current device is set to. They need one place to set how they appear, keep their account secure, and see meeting times the way they expect.

## User scenarios

1. **Open the profile**
   - **User:** a signed-in user.
   - **Action:** clicks their avatar or name in the header.
   - **Result:** the profile page opens with their login (read-only), display name, avatar, time zone, time format and a password change form.

2. **Set a display name**
   - **User:** a signed-in user.
   - **Action:** enters a display name and saves.
   - **Result:** the app shows the display name wherever it showed the login as the user's name. Signing in still uses the login.

3. **Upload or replace an avatar**
   - **User:** a signed-in user.
   - **Action:** selects an image → moves and zooms it inside the crop area → saves.
   - **Result:** the cropped picture appears on the profile page and in the header. A previous avatar is replaced.

4. **Remove the avatar**
   - **User:** a signed-in user with an avatar.
   - **Action:** clicks "Remove" and confirms.
   - **Result:** the app shows the user's initials instead.

5. **Change the password**
   - **User:** a signed-in user.
   - **Action:** enters the current password, a new password and the new password again → saves.
   - **Result:** a success message appears. This session stays signed in. Every other session of the account is signed out on its next request. Only the new password works for signing in.

6. **Change the time zone and time format**
   - **User:** a signed-in user.
   - **Action:** selects a time zone and a 24-hour or 12-hour clock → saves.
   - **Result:** all dates and times in the app are shown and entered in that zone and format, on every device the user signs in on.

## Scope

### In scope

- A profile page, opened from the header, available only to signed-in users.
- The header shows the user's avatar (or initials) and display name (or login).
- Display name: optional, up to 50 characters, surrounding whitespace removed, not unique. Clearing it brings back the login.
- Avatar:
  - upload, replace and remove;
  - JPEG, PNG or WebP, up to 5 MB;
  - manual square crop with move and zoom before saving, usable with mouse, touch and keyboard;
  - initials when there is no avatar.
- Password change: requires the current password; the new one is 8 to 72 characters and differs from the current one; signs out all other sessions.
- Time zone: "Automatic" (the device's zone, the default) or a chosen IANA zone.
- Time format: 24-hour (the default) or 12-hour.
- Time zone and format apply to the home page, the meetings list, the meeting creation form and file upload times.

### Out of scope

- Changing the login.
- Deleting the account.
- Email addresses, password recovery and two-factor authentication.
- A list of active sessions, or a "sign out everywhere" action separate from password change.
- Token refresh. Sessions still expire as they do now.
- Interface language and date format choice. The UI stays in English.
- Dark theme and other appearance settings, notification settings.
- Seeing other users' profiles or avatars (there is no sharing or participants yet).
- Animated avatars, filters, rotation controls, and avatars from a URL or a third-party service.
- A cloud object store or a separate image service.

## Technical constraints

- No new infrastructure: PostgreSQL and the backend server's local disk, run with `docker compose up -d` plus the existing commands. Avatars must survive backend restarts.
- Signing out other sessions needs issued tokens to become invalid before they expire, which the app cannot do today. This changes the auth contract in `CLAUDE.md`.
- A wrong current password must not answer 401: the frontend treats any 401 as a lost session and signs the user out.
- The API follows the existing contracts: JWT bearer auth, RFC 9457 problem details with field errors, ISO-8601 UTC instants. A user can read and change only their own profile and avatar.
- The backend checks the avatar's real content, not only its extension or declared type, and does not rely on the frontend for size and type limits.
- The stored avatar is small (at most 512×512 pixels), keeps the orientation the user saw while cropping, and carries none of the original photo's metadata (e.g. GPS location).
- Times are still stored and exchanged as UTC instants. Changing the time zone does not move any meeting.
- Existing accounts work without any action: no display name, no avatar, automatic zone, 24-hour clock.

## Acceptance criteria

### Profile and display name

1. Clicking the avatar or name in the header opens the profile page. Opening it while signed out redirects to the login page.
2. After saving a display name, the header shows it without a page reload, and it is still there after signing in again.
3. Saving an empty or whitespace-only display name removes it and the header shows the login. A 51-character name is rejected with a message under the field.

### Avatar

4. A user can select a JPEG, PNG or WebP image, move and zoom it in the crop area, and save. The saved avatar shows the selected area and appears on the profile page and in the header without a page reload.
5. The crop area can be moved and zoomed with the keyboard alone, and with touch at 375px width.
6. A file over 5 MB or of another type is rejected with a message naming the limit or the accepted types. The backend also rejects it when the frontend check is bypassed, including a non-image renamed to `.jpg`. The previous avatar stays.
7. The stored avatar is at most 512×512 pixels and has no EXIF metadata.
8. Replacing or removing an avatar deletes the old image from storage. After removal, initials are shown.
9. No request lets one user read or change another user's avatar. Avatar requests without a token get 401.
10. The avatar is still shown after a backend restart.

### Password

11. After a password change, signing in with the new password succeeds and with the old one fails.
12. A wrong current password shows an error under that field, the user stays signed in, and the password does not change.
13. A new password shorter than 8 or longer than 72 characters, equal to the current one, or not matching its repetition is rejected with a message under the field.
14. With the same account signed in on two browsers, after a change in the first, the first keeps working and the second is sent to the login page on its next request. A copy of the old token gets 401 from the API.

### Time zone and format

15. A meeting starting at 12:00 UTC is shown as 21:00 when the zone is `Asia/Tokyo`, and as 9:00 pm when the format is also 12-hour, on a device set to another zone.
16. With `Asia/Tokyo` chosen, creating a meeting at 10:00 saves it as 01:00 UTC.
17. Day grouping, "Today" / "Tomorrow" headings, past-day restrictions in the date picker and time slots follow the chosen zone.
18. With "Automatic" and 24-hour, times are shown as they are before this feature.
19. The chosen zone and format apply after signing in on a different browser.

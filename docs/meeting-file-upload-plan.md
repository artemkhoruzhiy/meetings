# Plan: Meeting file upload

- **PRD:** [Meeting file upload](meeting-file-upload.md)
- **Date:** 2026-12-20

The phases go API first, then UI. Phases 1 and 2 are the tracer bullet: a file goes from the browser to the server's disk and comes back, with nothing extra. Later phases add limits, file deletion, the file count and processing. Phases 7 and 8 add meeting deletion, which removes the meeting's files with it. Every phase leaves a working app. Response fields are only ever added, never changed, so earlier UI keeps working.

## Phase 1: Store and download files (API)

**Goal:** A meeting owner can upload a file to their meeting through the API, list the meeting's files and download any file byte for byte. Files are kept on the local disk and survive a backend restart.

**Affects:** backend (new `file` package), database (Flyway migration), configuration (storage directory), backend docs.

**Tasks:**

1. Add a Flyway migration for a `meeting_files` table that holds metadata only: id, meeting id, original name, size, declared content type, status, upload time. Add a configurable storage directory (property plus environment variable, with a default outside the build output), and describe it in `backend/CLAUDE.md` and `README.md`.
2. Add `POST /api/meetings/{meetingId}/files` (multipart, one file per request). Stream the upload to disk under a server-generated name (the file id), never the original name, and don't hold the whole file in memory. Respond 201 with the file. For now, the status is `READY` as soon as the file is stored.
3. Add `GET /api/meetings/{meetingId}/files`, which lists files with name, size, content type, upload time (ISO-8601 UTC) and status.
4. Add `GET /api/meetings/{meetingId}/files/{fileId}/content`, which streams the file from disk with `Content-Disposition` carrying the original name, encoded so spaces and non-Latin characters survive (`filename*`).
5. Reuse the meeting ownership check: another user's meeting or file returns 404, and a missing token returns 401. Add controller tests for upload, list, download, ownership and a `../../etc/passwd` file name.

**Done when:** Using curl, a 90 MB MP4 uploads, appears in the list and downloads with the same SHA-256 and the original name, including names with spaces and Cyrillic. After a backend restart, it is still listed and downloadable. A file named `../../etc/passwd` is stored inside the storage directory and listed under its original name. The heap does not grow by the file size during upload or download. Another user gets 404, and a call without a token gets 401. Tests pass. (AC 7, 10, 11, 12, 13 at the API level.)

## Phase 2: Files dialog with upload and download (UI)

**Goal:** From the meetings list, the owner opens a "Files" dialog, uploads one or more files with per-file progress, sees the meeting's files and downloads them.

**Affects:** frontend (`src/api`, `src/features/meetings`).

**Tasks:**

1. Add `frontend/src/api/meetingFiles.ts` that mirrors the Phase 1 DTOs, with list, upload and download functions. Upload uses `XMLHttpRequest` (or an equivalent) to report upload progress, and sends the `File` object directly so it isn't read into memory.
2. Add a "Files" button to each meeting on the meetings list that opens a HeroUI dialog for that meeting.
3. In the dialog, add an upload area with a file picker (multiple files) and drag and drop. Each selected file uploads in its own request with its own progress indicator.
4. Show the file list (name, size, upload time in local time, status). Refresh it with React Query after each upload finishes.
5. Clicking a file downloads it with the token and saves it under its original name. Add component tests for the dialog, multi-file upload progress and the list.

**Done when:** In the running app, selecting three files at once shows three progress indicators and all three appear in the list. A 90 MB MP4 uploads from the dialog. Clicking a file downloads an identical copy under its original name. Frontend tests pass. (AC 3, AC 7 through the UI.)

## Phase 3: Limits, file kinds, delete and file count (API)

**Goal:** The API enforces the size and type limits with the right status codes, sorts files into recordings and materials, deletes files, and reports each meeting's file count.

**Affects:** backend (`file` and `meeting` packages, `GlobalExceptionHandler`, multipart configuration).

**Tasks:**

1. Set the multipart limit to 100 MB and map the "too large" error to 413 with a problem-details body that names the 100 MB limit.
2. Define the supported types (recordings: MP4, WebM, MOV, MP3, M4A, WAV; materials: PDF, DOCX, PPTX, XLSX, TXT, Markdown, PNG, JPEG). Reject any other extension or declared type with 415 and a problem-details body that lists the supported types.
3. Add `kind` (`RECORDING` or `MATERIAL`) to the file response, taken from the supported-type table.
4. Add `DELETE /api/meetings/{meetingId}/files/{fileId}`, which deletes the database row and the content on disk and returns 204. Another user's file returns 404.
5. Add `fileCount` to `MeetingResponse` for the list and single-meeting endpoints. Add tests for 413, 415, kind, delete (followed by a download that returns 404, with the file gone from disk) and the count.

**Done when:** With the frontend check bypassed (curl), a file over 100 MB gets 413 and an `.exe` gets 415, both with problem details. After `DELETE`, the file is gone from the list, downloading it returns 404, and its content is not on disk. `GET /api/meetings` returns the correct `fileCount`. Tests pass. The Phase 2 UI still works. (AC 4, 5 and 8 at the API level; AC 10 for delete.)

## Phase 4: Validation messages, delete and file count (UI)

**Goal:** The dialog rejects files that are too large or of the wrong type before uploading them, lets the owner delete files, and the meetings list shows a file count that stays current.

**Affects:** frontend (`src/api`, `src/features/meetings`).

**Tasks:**

1. Add `kind` and `fileCount` to the hand-written types, plus a delete function in `meetingFiles.ts`.
2. Check each selected file's size and type before uploading it. Show a message for each rejected file: the 100 MB limit, or the list of supported types. The other selected files still upload. Show the backend's `detail` if a 413 or 415 comes back anyway.
3. Add a "Delete" action with a confirmation step to each file. The file leaves the list after the delete.
4. Show the file count on each meeting in the list, and show the kind in the dialog. Invalidate the meetings query after an upload or delete so the count updates without a reload.
5. Add component tests for rejected files mixed with accepted ones, deletion with confirmation and the count update.

**Done when:** In the running app, selecting a 120 MB file, an `.exe` and a PDF shows a size-limit message, a supported-types message and an upload of the PDF only. Deleting a file removes it from the list after confirmation. The meeting's file count changes after an upload and after a delete without a page reload. Frontend tests pass. (AC 4, 5, 8, 9.)

## Phase 5: Background processing and metadata (API)

**Goal:** After an upload, the backend checks the real content type and extracts metadata in the background. A file moves from `PROCESSING` to `READY` or `FAILED` with an understandable reason.

**Affects:** backend (`file` package, async execution, a content-detection library such as Apache Tika), database (migration for the new columns), backend docs.

**Tasks:**

1. Add a migration for the processing fields: detected content type, duration, page count and failure reason. Uploads now answer with status `PROCESSING` as soon as the file is stored.
2. Run processing asynchronously after the upload transaction commits, so the upload request doesn't wait for it.
3. Detect the content type from the file's bytes. If it isn't a supported type, or doesn't match the extension's kind, set `FAILED` with a reason such as "The file's content does not match a supported format". Otherwise, set `kind` from the detected type.
4. Extract metadata: size and content type for every file, duration for recordings and page count for PDFs. A damaged file (for example a truncated recording) becomes `FAILED` with a readable reason, not an unhandled error. Expose the new fields in the file response.
5. Add tests for a real MP4 (duration), a PDF (page count), a ZIP renamed to `.mp4` (`FAILED` with the reason) and a truncated file. Document the new library in `backend/CLAUDE.md`.

**Done when:** With curl, an uploaded 90 MB MP4 is `PROCESSING` in the upload response, then `READY` with its duration in the list. A PDF becomes `READY` with its page count. A ZIP renamed to `.mp4` becomes `FAILED` with the "does not match a supported format" reason and can still be deleted. Tests pass. The Phase 2–4 UI still works. (AC 1, 2 and 6 at the API level.)

## Phase 6: Status and metadata in the dialog (UI)

**Goal:** The dialog shows each file going from upload progress to "Processing" to "Ready" or "Failed" without a manual reload, along with its metadata.

**Affects:** frontend (`src/api`, `src/features/meetings`).

**Tasks:**

1. Add the processing fields (detected type, duration, page count, failure reason) to the hand-written file type.
2. Show the status for each file: "Processing", "Ready", or "Failed" with its reason. A failed file keeps its "Delete" action.
3. Show metadata for "Ready" files: type, size, plus duration for recordings and page count for PDFs, formatted for people.
4. While any file in the open dialog is `PROCESSING`, poll the file list with React Query and stop once none is. (Polling, not WebSocket, because the `/ws` handshake has no authentication yet.)
5. Add component tests for the status transitions, the failure reason and the metadata formatting.

**Done when:** In the running app, a 90 MB MP4 uploaded from the dialog shows progress, then "Processing", then "Ready" with its duration, with no page reload. A PDF shows its page count. A ZIP renamed to `.mp4` shows "Failed" with a reason the user can understand and can be deleted. Frontend tests pass. (AC 1, 2, 6; together with the earlier phases, every criterion about a single file is covered.)

## Phase 7: Delete a meeting with its files (API)

**Goal:** A meeting owner can delete a meeting through the API. Its files are deleted with it: the database rows and the content on disk.

**Affects:** backend (`meeting` and `file` packages), database (foreign key from `meeting_files` to `meetings`).

**Tasks:**

1. Add `DELETE /api/meetings/{id}`, which returns 204. Another user's meeting or a missing one returns 404, and a call without a token returns 401.
2. In the same transaction, delete the meeting's `meeting_files` rows, either explicitly or through an `ON DELETE CASCADE` foreign key added by a migration.
3. After the transaction commits, delete the meeting's file content from disk. If a file can't be removed, log it and don't fail the request, since the meeting is already gone.
4. Make sure background processing (Phase 5) doesn't fail or bring a row back when a file's meeting is deleted while the file is still `PROCESSING`.
5. Add tests: deleting a meeting removes its files from the database and the disk, every file endpoint of that meeting then returns 404, another user's meeting returns 404, and other meetings' files are untouched.

**Done when:** With curl, deleting a meeting that has several files returns 204. After that, the meeting and its files are gone from the API, downloading any of its files returns 404, and none of their content is left in the storage directory. Another user's delete gets 404 and changes nothing. Tests pass. The UI from earlier phases still works. (AC 15, 16.)

## Phase 8: Delete a meeting from the meetings list (UI)

**Goal:** The owner can delete a meeting from the meetings list, and is told that its files will be deleted too.

**Affects:** frontend (`src/api`, `src/features/meetings`).

**Tasks:**

1. Add `deleteMeeting` to `frontend/src/api/meetings.ts`.
2. Add a "Delete" action to each meeting on the meetings list.
3. Before deleting, show a confirmation dialog that says how many files will be deleted with the meeting (from `fileCount`).
4. After the delete, invalidate the meetings query so the meeting leaves the list without a page reload, and close its "Files" dialog if it is open. Show the backend's `detail` if the delete fails.
5. Add component tests for the confirmation (with and without files), the list update and an error.

**Done when:** In the running app, deleting a meeting that has files shows a confirmation that mentions its file count. After confirming, the meeting leaves the list without a page reload, and its files can no longer be downloaded. Cancelling changes nothing. Frontend tests pass. (AC 14, AC 15 through the UI.)

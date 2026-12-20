# PRD: Meeting file upload

- **Date:** 2026-12-20
- **Status:** draft

## Goal

A meeting's recording and its materials (agenda, slides, notes) are scattered across the user's disk and chat apps. The user needs to attach these files to the meeting itself, so everything about a meeting is kept in one place and can be found later from the meetings list.

## User scenarios

1. **Upload a file**
   - **User:** a signed-in meeting owner.
   - **Action:** opens the meetings list → clicks "Files" on a meeting → in the dialog, selects one or more files or drops them onto the upload area.
   - **Result:** each file shows upload progress, then "Processing", then "Ready" with its metadata (type, size, and duration or page count where it applies).

2. **Upload a file that is not accepted**
   - **User:** a signed-in meeting owner.
   - **Action:** selects a file of an unsupported type, or one larger than 100 MB.
   - **Result:** the file is not uploaded. The dialog shows a message for that file explaining why (unsupported type or too large). The other selected files still upload.

3. **File fails processing**
   - **User:** a signed-in meeting owner.
   - **Action:** uploads a file whose extension is allowed but whose content is not, or which is damaged (e.g. a `.mp4` that is actually a ZIP, a truncated recording).
   - **Result:** the file shows status "Failed" with a reason the user can understand. The user can delete it.

4. **View a meeting's files**
   - **User:** a signed-in meeting owner.
   - **Action:** opens the meetings list.
   - **Result:** each meeting shows how many files it has. Opening "Files" lists them with name, kind (recording or material), size, upload time, status and metadata.

5. **Download a file**
   - **User:** a signed-in meeting owner.
   - **Action:** clicks a file in the dialog.
   - **Result:** the browser downloads the file with its original name and content, byte for byte.

6. **Delete a file**
   - **User:** a signed-in meeting owner.
   - **Action:** clicks "Delete" on a file and confirms.
   - **Result:** the file disappears from the list and can no longer be downloaded. Its stored content is removed.

7. **Another user's meeting**
   - **User:** a signed-in user who does not own the meeting.
   - **Action:** calls any file endpoint of that meeting with its id.
   - **Result:** gets 404, the same as for a meeting that does not exist.

8. **Delete a meeting with its files**
   - **User:** a signed-in meeting owner.
   - **Action:** clicks "Delete" on a meeting in the meetings list. The confirmation says how many files will be deleted with it. The user confirms.
   - **Result:** the meeting disappears from the list. All its files are deleted with it: they can no longer be downloaded and their stored content is removed.

## Scope

### In scope

- Uploading files to an existing meeting owned by the caller, several files per meeting, several files in one selection.
- Two kinds of file, decided by the detected content type:
  - **Recording:** MP4, WebM, MOV, MP3, M4A, WAV.
  - **Material:** PDF, DOCX, PPTX, XLSX, TXT, Markdown, PNG, JPEG.
- A limit of 100 MB per file.
- Processing after upload:
  - checking the real content type from the file's content, not only its extension or the browser's declared type;
  - extracting metadata: size and content type for every file, duration for recordings, page count for PDFs;
  - statuses `PROCESSING`, `READY`, `FAILED`, with a failure reason for `FAILED`.
- Listing a meeting's files, downloading a file, deleting a file.
- A file count on each meeting in the meetings list.
- A "Files" dialog opened from the meetings list: upload area (file picker and drag and drop), per-file upload progress, file list with status and metadata, download and delete actions.
- Deleting a meeting owned by the caller: a `DELETE /api/meetings/{id}` endpoint and a "Delete" action with confirmation on the meetings list. Deleting a meeting also deletes all its files, both their metadata and their stored content.

### Out of scope

- Our own storage service or a cloud object store (S3, MinIO). Files are stored on the backend server's local disk.
- Transcription, summaries, action items or any other analysis of file content.
- Video or audio transcoding, thumbnails, previews and in-browser playback.
- Resumable or chunked uploads, and files over 100 MB.
- Virus scanning.
- A meeting detail page. The dialog on the meetings list is the only UI.
- Sharing files with other users or by public link, and file access for meeting participants (there are no participants yet).
- Renaming files, replacing a file in place, versioning, folders or tags.
- A total storage quota per user or per meeting.
- Recording meetings from LiveKit automatically.

## Technical constraints

- Files are stored on the local disk of the server running the backend. The storage directory is configurable and must survive backend restarts. Only file metadata goes into PostgreSQL, not file content.
- A 100 MB upload must not be held in memory in full, on the backend or the frontend.
- The API follows the existing contracts: endpoints under `/api/meetings/{meetingId}/files`, JWT bearer auth, RFC 9457 problem details for errors, ISO-8601 UTC instants, 404 for another user's meeting or file.
- The file's original name is kept for display and download, but it is never used as a path on disk.
- Processing must not block the upload request for long: the upload answers once the file is stored, and the status changes to `READY` or `FAILED` afterwards. The frontend learns the new status without a manual page reload.
- The backend and frontend must keep running locally with `docker compose up -d` plus the existing run commands. No new infrastructure is added.

## Acceptance criteria

1. A meeting owner can upload a 90 MB MP4 to their meeting from the "Files" dialog. It reaches status "Ready" and shows its duration.
2. A meeting owner can upload a PDF and see its page count once it is "Ready".
3. Selecting three files at once uploads all three, each with its own progress indicator.
4. A file over 100 MB is rejected with a message that says the size limit is 100 MB. The backend also rejects it with 413 and a problem-details body when the frontend check is bypassed.
5. A file of an unsupported type (e.g. `.exe`) is rejected with a message naming the supported types. The backend also rejects it with 415 when the frontend check is bypassed.
6. A ZIP archive renamed to `.mp4` ends in status "Failed" with a reason saying its content does not match a supported format.
7. A downloaded file is identical to the uploaded one (same SHA-256) and is saved under its original name, including names with spaces and non-Latin characters.
8. After a file is deleted, it is gone from the list, downloading it returns 404, and its content is no longer on disk.
9. Each meeting in the meetings list shows its current file count, which updates after an upload or delete without reloading the page.
10. All file endpoints return 404 for another user's meeting or file, and 401 without a token.
11. After a backend restart, previously uploaded files are still listed and downloadable.
12. The backend's heap usage does not grow by the size of the file while uploading or downloading a 90 MB file.
13. A file uploaded with the name `../../etc/passwd.txt` is stored inside the storage directory and is shown with its original name.
14. A meeting owner can delete a meeting from the meetings list after a confirmation that shows its file count. The meeting leaves the list without reloading the page.
15. After a meeting is deleted, its files are gone from the database and their content is no longer on disk. The meeting's file endpoints and downloads of its files return 404. Other meetings' files are untouched.
16. `DELETE /api/meetings/{id}` returns 404 for another user's meeting or a missing one, and 401 without a token. It does not change anything in those cases.

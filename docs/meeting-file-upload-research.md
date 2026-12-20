# Research: Meeting file upload

- **PRD:** [Meeting file upload](meeting-file-upload.md)
- **Plan:** [Plan: Meeting file upload](meeting-file-upload-plan.md)
- **Date:** 2026-12-20

How to implement the plan in this codebase. This is based on the plan, the PRD, the current backend (`meeting`, `common`, `config`, `application.yml`, migrations) and frontend (`api/`, `MeetingsPage`) code, the installed HeroUI and React Aria packages, and library documentation. Items marked **⚠ verify** could not be confirmed from documentation. Each needs a short test before you rely on it.

## 1. Design decisions to make before Phase 1

**Storage layout: use `{root}/{meetingId}/{fileId}`, not a flat `{root}/{fileId}`.**

- Phase 7 then becomes "delete one folder after the transaction commits". The file package doesn't need to collect file ids before the cascade deletes the rows.
- Build each path as `root.resolve(meetingId.toString()).resolve(fileId.toString())`, both UUIDs, then check `normalize().startsWith(root)` as a guard.
- The original name only goes into the database. That covers AC 13 by construction.

**Storage configuration.**

- Add `@ConfigurationProperties("app.storage")` as a record with `Path directory`, following the `JwtProperties` pattern.
- In `application.yml`: `directory: ${STORAGE_DIR:${user.home}/.meetings/files}`, or `./data/files` added to `.gitignore`. Either is outside `target/`, so `mvn clean` doesn't wipe it.
- At startup, create the directory and fail fast if it isn't writable.
- Tests: put `${java.io.tmpdir}/meetings-test-files` in `application-test.yml`, or use `@DynamicPropertySource` with `@TempDir`.

**Package dependencies (`file` and `meeting` would otherwise depend on each other).**

- `file` → `meeting`: the ownership check calls `MeetingRepository.existsByIdAndOwnerId(meetingId, ownerId)`, and a missing meeting throws `NotFoundException`.
- `meeting` → `file` (for `fileCount`): avoid the import with a native query in `MeetingRepository`: `select meeting_id, count(*) from meeting_files where meeting_id in (:ids) group by meeting_id`. That's one query for the whole list, with no N+1.
- Meeting deletion: `MeetingService.delete` publishes a `MeetingDeletedEvent(meetingId)`. In the `file` package, a `@TransactionalEventListener(phase = AFTER_COMMIT)` deletes the folder and logs a warning if that fails.

**Database.** Use `meeting_files.meeting_id ... REFERENCES meetings(id) ON DELETE CASCADE` from Phase 1. It works on both H2 and Postgres, so Phase 7 needs no extra migration. Add an index on `meeting_id`. Make `original_name` `VARCHAR(255)` and reject longer names with a 400.

## 2. Backend upload (Phases 1 and 3)

**Streaming without filling the heap.** The servlet multipart resolver Spring Boot uses with Tomcat already writes each part to a temp file on disk, because `file-size-threshold` defaults to 0.

- Take `@RequestParam("file") MultipartFile file` and call `file.transferTo(targetPath)`.
- Never call `getBytes()`, and don't read the whole `getInputStream()` into memory.
- Set `spring.servlet.multipart.location` to a `tmp/` folder inside the storage directory. The temp file and the target are then on the same disk, so Tomcat can rename the file instead of copying 90 MB. **⚠ verify:** that Tomcat's `Part.write` renames when given an absolute path.

**Order of operations for an upload.**

1. Check that the caller owns the meeting.
2. Write the file to disk under its final path.
3. Insert the database row.
4. If the transaction rolls back, delete the file, using `TransactionSynchronization.afterCompletion`.

A crash between steps 2 and 3 leaves a stray file on disk but never a row without content. That's the safer of the two failures. A startup job that removes stray files is optional.

**413 (Phase 3).** There are two traps here:

- **Tomcat resets the connection.** When an upload is over the limit, Tomcat stops reading at its default 2 MB swallow limit and closes the connection, so curl or the browser may see "connection reset" instead of the 413. Set `server.tomcat.max-swallow-size` to about the largest request you expect (e.g. `200MB`) or to `-1`. Add a test with curl, because MockMvc can't catch this.
- **`GlobalExceptionHandler` doesn't map it yet.** In Spring 6.1+, `MaxUploadSizeExceededException` implements `ErrorResponse`. But `GlobalExceptionHandler` doesn't extend `ResponseEntityExceptionHandler`, so add an explicit `@ExceptionHandler(MaxUploadSizeExceededException.class)` that returns a 413 `ProblemDetail` with the message "File exceeds the 100 MB limit".
- Settings: `max-file-size: 100MB` and `max-request-size: 101MB`, which leaves room for the multipart boundaries.

**415 and supported types (Phase 3).**

- Check mainly the extension. Check the declared type only when it's present and specific.
- Browsers aren't consistent here. `.md` often arrives with an empty type or `application/octet-stream`. `.m4a` can be `audio/mp4` or `audio/x-m4a`. `.wav` can be `audio/wav`, `audio/x-wav` or `audio/vnd.wave`. Windows sends an empty type for unknown files.
- Keep one `SupportedType` table (extension, kind, accepted declared types, canonical type) and use it for 415, for `kind`, and later in Phase 5.
- Add an `UnsupportedFileTypeException` that maps to a 415 `ProblemDetail`.

**Original names with Cyrillic and spaces.** Spring Boot's `CharacterEncodingFilter` forces UTF-8 on requests, so Tomcat should decode the multipart `filename` correctly. **⚠ verify** with `curl -F "file=@имя файла.mp4"` as part of the Phase 1 "Done when" check.

## 3. Backend download

- Return `ResponseEntity<Resource>` with a `FileSystemResource`. Spring streams it and also supports `Range` requests for free.
- Build the header with `ContentDisposition.attachment().filename(name, StandardCharsets.UTF_8).build()`. It emits `filename*=UTF-8''…` plus an ASCII `filename` fallback, which earlier versions built with RFC 2047 and which had round-trip bugs. Browsers prefer `filename*`, so that's fine. **⚠ verify** the exact header in a test with a Cyrillic name, a name with spaces, and one with `"` or `?`.
- Content type: send `application/octet-stream` in Phase 1, and the detected type from Phase 5 on. Never echo the client's declared type, because `text/html` would be an XSS risk. Spring Security already sends `X-Content-Type-Options: nosniff`.

## 4. Background processing (Phase 5)

**Running it.**

- Use `@TransactionalEventListener(AFTER_COMMIT)` together with `@Async` on a dedicated executor bean (`@EnableAsync`).
- Keep concurrency small (2–4) so ten uploads at once don't saturate the disk.
- Java 25 virtual threads work, but put a limit on them.

**Gap in the plan: files left in `PROCESSING` after a restart.** If the backend stops mid-processing, those files stay `PROCESSING` forever, and the frontend keeps polling. On `ApplicationReadyEvent`, queue every `PROCESSING` row again. Add that as a Phase 5 task.

**The Phase 7 race, solved in Phase 5.** Write the result with a bulk update: `UPDATE MeetingFile f SET status = …, … WHERE f.id = :id AND f.status = 'PROCESSING'`. If the meeting was deleted meanwhile, 0 rows change. Don't use `repository.save(detachedEntity)`: with app-assigned UUIDs, `merge` **inserts the row again**, which is exactly the bug in Phase 7 task 4. Also treat `NoSuchFileException` as "deleted, skip".

**Detection and metadata with Apache Tika** (current 3.3.x; 4.0 is in beta).

- Content type: use `tika.detect(InputStream)` on the bytes alone, without passing the name. Passing the name lets the extension sway the result, which defeats the ZIP-renamed-to-`.mp4` check.
- **DOCX, PPTX, XLSX:** these are ZIP containers. Telling them apart needs `OPCPackageDetector` from the microsoft module, which depends on Apache POI. With `tika-core` alone they most likely come out as `application/zip`, so they'd fail the same check as a renamed ZIP. There are two options:
  - (a) Add `tika-parser-microsoft-module`. POI makes it heavy.
  - (b) Use `tika-core` plus a small check of your own: open the file with `java.util.zip.ZipFile`, which reads the entry directory without loading the file into memory, and look for `[Content_Types].xml` with `word/`, `ppt/` or `xl/` entries. **Recommended.**
- **Duration:**
  - `tika-parser-audiovideo-module` gives `xmpDM:duration` for MP4, MOV, M4A and MP3. **⚠ verify** each format with a sample file.
  - **WebM: no Tika parser was found that extracts its duration**, only `MatroskaDetector` for the type. Tika can call ffmpeg or exiftool when they're installed, but the PRD forbids new infrastructure. Either read the duration yourself (the Segment `Duration` element × `TimestampScale`, about 80 lines), or accept "no duration for WebM". MediaRecorder WebM files often have no Duration element at all, so decide this now.
  - WAV: compute the duration from the header (data size ÷ byte rate). That's trivial.
- **Page count:** use PDFBox 3 directly, either with `Loader.loadPDF(file)` (which reads from a file, not a byte array) or through `tika-parser-pdf-module`.
- **Damaged files:** catch `TikaException`, `IOException` and `RuntimeException` and turn them into `FAILED` with a fixed, human-readable reason. Never store the exception message as the reason.
- Txt and Markdown both detect as `text/plain`, so accept that for both extensions.
- Budget a half-day spike with one sample file per format before committing to a library mix.

## 5. Frontend (Phases 2, 4, 6 and 8)

**Upload progress needs `XMLHttpRequest`.** Use `xhr.upload.onprogress` and send a `FormData` that holds the `File` itself, which the browser streams from disk. `fetch` has no upload progress events.

- Write `uploadMeetingFile(meetingId, file, {onProgress, signal})` in `api/meetingFiles.ts`. It must do what `client.ts` does: add the bearer header, call `clearToken()` on a 401, and turn the problem-details body into an `ApiError`.
- Don't set `Content-Type` yourself; the browser adds the multipart boundary.
- Move the auth header and the error parsing out of `client.ts` into exported helpers, so `api()`, the upload and the download share them.

**Upload state.**

- Keep each file's progress in local state: `useState` or `useReducer` holding `{id, file, progress, error}`. That counts as UI state under the frontend conventions.
- When an upload finishes, invalidate the `meetingFiles(meetingId)` query and, from Phase 4, the meetings query.
- Limit parallel uploads to about 3.
- Decide what closing the dialog does: abort with `xhr.abort()`, or keep uploading in the background. Recommended: keep uploading and show the progress again when the dialog reopens. That means the upload state has to live above the dialog.

**Download.**

- Option A, the plan as written: `fetch` with the bearer token → `blob()` → `URL.createObjectURL` → click an `<a download={originalName}>`. It's simple and works everywhere, but the browser holds up to 100 MB in memory. The PRD's memory rule only covers uploads, so this is acceptable.
- Option B: a short-lived signed URL, e.g. `POST …/content-link` returns `?t=<60 s token>`. The browser then downloads straight to disk. It's more work, puts a token in the URL, and changes the security rules. Leave it out for now.
- Use the file name from the list response rather than parsing `Content-Disposition`.

**Components.**

- HeroUI 3.2.8 has `Modal`, `AlertDialog` (for the delete confirmations), `ProgressBar`, `Chip` and `Toast`.
- It has **no** `DropZone` or `FileTrigger`. Those come from `react-aria-components` (1.23 is already installed as a dependency of HeroUI). Add it as a direct dependency and update `frontend/CLAUDE.md`, as the documentation rule requires.
- Write `accept` from the same extension list as the client-side check in Phase 4.

**Polling (Phase 6).** Use `useQuery({ queryKey, queryFn, refetchInterval: (q) => q.state.data?.some(f => f.status === 'PROCESSING') ? 2000 : false })`, and enable it only while the dialog is open.

**Tests.** jsdom has no upload progress events, so stub `XMLHttpRequest` with a small fake class (`vi.stubGlobal`) that fires `upload.onprogress` and `onload` when the test tells it to. Keep stubbing `fetch` for everything else.

## 6. Checking the "Done when" criteria

- **Heap (AC 12):** run the backend with `-Xmx256m` and `-XX:+HeapDumpOnOutOfMemoryError`. Upload two 90 MB files at once and download them again. Watch `jvm.memory.used` through `/actuator/metrics` (needs `metrics` exposed) or with `jcmd <pid> GC.heap_info`. MockMvc keeps everything in memory, so it can't prove streaming.
- **SHA-256 (AC 7):** `curl -o out --remote-header-name …`, then `sha256sum`. On Windows, use `certutil -hashfile`.
- **413:** test with curl against the real Tomcat, not MockMvc (see section 2).

## 7. Suggested changes to the plan

1. Phase 1: use the `{root}/{meetingId}/{fileId}` layout and add the `ON DELETE CASCADE` foreign key now.
2. Phase 3: add `server.tomcat.max-swallow-size` and an explicit 413 handler.
3. Phase 5: add re-queuing of `PROCESSING` files at startup, use the conditional bulk update, decide what to do about WebM duration, and handle DOCX/PPTX/XLSX detection.
4. Phase 2: add `react-aria-components` as a direct dependency for `DropZone` and `FileTrigger`, and update the docs.

## Sources

- [Tika MatroskaDetector](https://tika.apache.org/3.3.2/api/org/apache/tika/detect/MatroskaDetector.html)
- [Tika 4.0.0-beta-1 changes](https://apache.cs.uu.nl/tika/4.0.0-beta-1/CHANGES-4.0.0-beta-1.txt)
- [Tika OPCPackageDetector](https://tika.apache.org/3.3.2/api/org/apache/tika/detect/microsoft/ooxml/OPCPackageDetector.html)
- [Spring MaxUploadSizeExceededException (7.0.3)](https://docs.spring.io/spring-framework/docs/7.0.3/javadoc-api/org/springframework/web/multipart/MaxUploadSizeExceededException.html)
- [Spring Error Responses](https://docs.spring.io/spring-framework/reference/web/webmvc/mvc-ann-rest-exceptions.html)
- [Spring ContentDisposition #29861](https://github-redirect.dependabot.com/spring-projects/spring-framework/issues/29861)
- [Spring PR 30252](https://redirect.github.com/spring-projects/spring-framework/pull/30252)
- [mkyong: maxSwallowSize](https://mkyong.com/spring-boot/spring-boot-configure-maxswallowsize-in-embedded-tomcat/)
- [What does maxSwallowSize do (SO)](https://kiwix.lema.org/stackoverflow.com_en_all_2023-11/questions/68998529/what-does-maxswallowsize-really-do)

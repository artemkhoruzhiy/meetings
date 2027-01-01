# CLAUDE.md (backend)

Spring Boot 4.1.2 on Java 25, built with the Maven wrapper. See the root `CLAUDE.md` for the API contract shared with the frontend.

## Commands

```sh
./mvnw spring-boot:run                                   # :8080, needs Postgres (docker compose up -d at repo root)
./mvnw test                                              # all tests, uses H2, no Docker needed
./mvnw test -Dtest=MeetingControllerTest                 # one class
./mvnw test -Dtest=AuthorizationTest#rejectsExpiredToken            # one method
./mvnw test -Dtest='MeetingControllerTest$GetById'                   # one @Nested group
./mvnw clean test                                        # after renaming or moving resources
./mvnw package                                           # jar in target/
./mvnw spotless:apply                                    # format all Java (palantir-java-format, unused imports removed, imports ordered)
./mvnw spotless:check                                    # fail if anything is unformatted
```

Formatting is handled by Spotless, configured in `pom.xml`. The Claude Code hook formats each `.java` file after it is edited (see the root `CLAUDE.md`), so don't hand-format code or argue with its output. The Git pre-commit hook (lefthook, see the root `CLAUDE.md`) also runs `spotless:apply` on staged Java files.

Run `clean` after renaming or deleting files under `src/*/resources`. Stale copies in `target/` stay on the classpath and cause confusing failures; for example, an old test `application.yml` once shadowed the main config.

Useful endpoints while the app runs: `/swagger-ui.html`, `/api-docs` (OpenAPI JSON), `/actuator/health`.

## Structure

Code is in `org.example.meetings`, organised by feature:

- `<feature>/` (e.g. `meeting/`) holds the entity, `*Repository`, `*Service`, `*Controller` and a `*Dtos` final class containing nested request/response `record`s.
- `file/` holds meeting files: the `MeetingFile` metadata entity, `SupportedFileType` (the accepted types and their kind), `FileStorage` (content on disk), `StorageProperties` (`app.storage.*`), and the background check: `FileProcessor`, `FileInspector` and `MediaDurations`. It depends on `meeting/` only through `MeetingService.requireOwned`. In the other direction, `MeetingRepository.countFilesByMeetingIds` counts files for `fileCount` with a JPQL query that names the `MeetingFile` entity, so `meeting/` doesn't import `file/`.
- `auth/` holds the `User` entity, registration, login and `/me` (`AuthService`), and the tokens: `TokenIssuer` creates the JWTs, `CurrentUser` reads their claims, `TokenVersionValidator` rejects revoked ones, and `JwtProperties` holds `app.jwt.*`.
- `profile/` holds the signed-in user's own settings (`PUT /api/profile`, which sets or clears the display name, `PUT /api/profile/preferences` for the time zone and format, `PUT /api/profile/password`, and `GET`, `PUT` and `DELETE /api/profile/avatar`; see Avatars below). It has no entity of its own: it changes `auth/`'s `User` through `UserRepository` and answers with `auth/`'s `UserResponse`, or with a `TokenResponse` from `TokenIssuer` after a password change. Its endpoints take no user id.
- `config/` holds framework config: `WebConfig` (CORS for `/api/**`), `WebSocketConfig` (STOMP), `SecurityConfig` (filter chain, BCrypt `PasswordEncoder`, HS256 `JwtEncoder`/`JwtDecoder`), `StorageConfig` (creates the storage directory, multipart settings) and `ProblemDetailAuthenticationEntryPoint`.
- `common/` holds shared exceptions and `GlobalExceptionHandler`.

## Auth

Spring Security runs as a stateless OAuth2 resource server (`spring-boot-starter-security` + `spring-boot-starter-oauth2-resource-server`). The app issues its own HS256 JWTs on login and after a password change, and validates them on every request, checking the signature, expiry, issuer and token version, with no external identity provider. CSRF, sessions, form login and HTTP Basic are off.

- **Public routes** are listed in `SecurityConfig.securityFilterChain`; everything else requires a valid token. When adding a public endpoint, add it there and cover it in `AuthorizationTest`.
- **Current user.** In a controller, take `@AuthenticationPrincipal Jwt jwt` and pass `CurrentUser.id(jwt)` (the `uid` claim) to the service. The `sub` claim is the login.
- **Ownership.** Owned entities store an `ownerId` UUID column (a foreign key to `users`, not a JPA relation). Services take the owner id as a parameter and query by it (`findByIdAndOwnerId`), so another user's row is a `NotFoundException`, never a 403. Data that hangs off a meeting (files) calls `MeetingService.requireOwned(ownerId, meetingId)` first, then looks the child up by its id and the meeting id.
- **Revocation.** `users.token_version` is copied into each token as the `ver` claim. `User.changePassword` raises it, and `TokenVersionValidator` (wired into the `JwtDecoder` in `SecurityConfig`) answers 401 to a token whose version isn't the user's current one, or whose user no longer exists. A token without the claim counts as version 0. The check is one primary-key query per authenticated request, made only after the other checks pass. To revoke a user's tokens for another reason, raise the version the same way.
- **Password change.** `ProfileService.changePassword` locks the user row (`findByIdForUpdate`), so two simultaneous changes can't both pass the check of the current password. It returns a token with the new version for the caller.
- **401s.** Errors raised in the filter chain never reach `GlobalExceptionHandler`. `ProblemDetailAuthenticationEntryPoint` writes their problem-details body and the `WWW-Authenticate: Bearer` header, with fixed messages that don't leak why a token was rejected.

Passwords are 8 to 72 characters, and at most 72 bytes in UTF-8 (40 Cyrillic letters are 80), because BCrypt refuses to encode more. Put the `@NewPassword` constraint from `auth/` on every request field where a user chooses a password. The signing key comes from `JWT_SECRET`, must be at least 32 bytes, and is checked at startup.

When adding a feature, copy the `meeting/` layout instead of creating layer-wide packages (`controllers/`, `services/`).

## Conventions

- **DTO boundary.** Controllers accept and return only DTO records. Services map entities to DTOs (`MeetingResponse.from(entity)`). Entities never reach the web layer, and `spring.jpa.open-in-view` is off, so lazy loading outside a transaction fails.
- **Transactions.** Services are `@Transactional(readOnly = true)` at class level. Write methods are annotated `@Transactional`.
- **Entities.** Each entity has a protected no-arg constructor for JPA and a public constructor that enforces invariants (e.g. the end must be after the start). IDs are app-generated `UUID`s and timestamps are `Instant`. There are no public setters; add intention-revealing methods instead.
- **Validation.** Shape checks use Bean Validation annotations on the request records, with `@Valid` in the controller. Give each annotation a user-facing `message` (e.g. `@NotBlank(message = "Enter a login")`): `GlobalExceptionHandler` returns a 400 whose `errors` property maps each invalid field to its first message, and the frontend shows it under that field. Business rules are enforced in entities and services and throw `IllegalArgumentException`, or `InvalidFieldException` when the message belongs under one request field. The handler turns both into a 400.
- **Errors.** Throw `NotFoundException` (404), `ConflictException` (409), `UnauthorizedException` (401), `UnsupportedFileTypeException` (415), `ContentTooLargeException` (413, for an endpoint's own limit), `InvalidFieldException` (400 with the message in `errors` under the request field's name, for a field only the service can judge) or `IllegalArgumentException` (400). For new error types, add a handler in `GlobalExceptionHandler` that returns a `ProblemDetail`. Don't build error bodies in controllers.
- **Dependency injection.** Use constructor injection only, with no `@Autowired` on fields (tests excepted).
- **POST** endpoints return `201` with a `Location` header (see `MeetingController.create`). The exception is `/api/auth/register`, which has no user resource to point to.

## Database

- Flyway owns the schema: `src/main/resources/db/migration/V<n>__<description>.sql`. Hibernate runs with `ddl-auto: validate`, so every entity change needs a new migration or startup fails. Never modify a migration that has already been applied.
- Migrations also run on H2 (in PostgreSQL mode) in tests. Stick to SQL that both support, or tests break even though Postgres would accept it.
- Connection settings come from the environment: `DB_URL`, `DB_USER`, `DB_PASSWORD` (the defaults match `docker-compose.yml`).
- Tests share one in-memory H2 database for the whole run, so tests must not depend on a clean table. Use unique values instead, e.g. `AuthTestSupport.uniqueLogin()`.

## File storage

- Uploaded content lives on the local disk under `app.storage.directory` (env `STORAGE_DIR`, default `~/.meetings/files`, outside `target/`), laid out as `{directory}/{meetingId}/{fileId}`. Only metadata is in the `meeting_files` table. Paths are built only from UUIDs; the original name is stored in the database and never touches the file system.
- `StorageConfig` creates the directory at startup and fails if it isn't writable. It also replaces Boot's `MultipartConfigElement` to put multipart temp files in `{directory}/.tmp`, so storing an upload is a rename on the same disk. The other `spring.servlet.multipart.*` settings still apply (limit: 100 MB per file). An upload over the limit gets 413 with a problem-details body from `GlobalExceptionHandler`. `server.tomcat.max-swallow-size` is 200 MB: after rejecting an upload, Tomcat reads at most that much of the rest of the body before it closes the connection, and at its 2 MB default a client sending a 120 MB file would see a reset connection instead of the 413.
- `SupportedFileType` is the one table of accepted types: recordings (MP4, WebM, MOV, MP3, M4A, WAV) and materials (PDF, DOCX, PPTX, XLSX, TXT, Markdown, PNG, JPEG). An upload is judged by its extension. The declared type is checked only when it's specific: an empty type or `application/octet-stream` passes, but a type that doesn't fit the extension (`talk.mp4` as `application/x-msdownload`) doesn't. Anything else gets 415 with a detail that lists the supported types, before the content is stored. (Tomcat has already spooled the part to `{directory}/.tmp` by then, and deletes it after the request.) The file's `kind` (`RECORDING` or `MATERIAL`) comes from the same table and is stored on the row. It is null only for files uploaded before types were checked. This checks only what the client claims; the content is checked afterwards (see below).
- `DELETE /api/meetings/{id}` deletes the meeting with a bulk delete (`MeetingRepository.deleteByIdAndOwnerId`; another user's or a missing meeting is 404). Its `meeting_files` rows go in the same transaction through the `ON DELETE CASCADE` foreign key. `MeetingService.delete` publishes a `MeetingDeletedEvent`, and `file/MeetingDeletedListener` (`AFTER_COMMIT`) removes the meeting's folder with `FileStorage.deleteMeeting`; a failure is logged, not reported. A file still `PROCESSING` when its meeting is deleted is harmless: the check ends in a conditional update that matches no row.
- `DELETE /api/meetings/{meetingId}/files/{fileId}` deletes the row with a bulk delete (a second delete finds 0 rows and answers 404), then removes the content after the transaction commits. Content that can't be removed is logged, not reported, since nothing can reach it without its row.
- Uploads take a `MultipartFile` and call `FileStorage.store`, which uses `transferTo`. Never call `getBytes()` or read the whole stream into memory: files are up to 100 MB. Downloads return a `FileSystemResource`, which Spring streams.
- An upload writes the content first and then saves the row. `MeetingFileService.upload` runs without a surrounding transaction (`Propagation.NOT_SUPPORTED`), so no database connection is held while the content is moved. The ownership check and the insert each run in their own short transaction, and the content is deleted if the insert fails. `FileStorage.store` deletes a partly written file on any failure.
- **Background processing.** An upload answers 201 with status `PROCESSING` once the row is committed, then `MeetingFileService` hands the file to `FileProcessor`, which runs a 2-thread executor. `FileInspector` detects the content type from the bytes alone with Apache Tika (`tika-core`; the name is not passed, so a ZIP renamed to `.mp4` is caught) and checks it against `SupportedFileType.detectedTypes()`. DOCX/PPTX/XLSX are told apart from other ZIPs by their entries, since `tika-core` can't. Page counts of PDFs come from PDFBox. Durations come from `MediaDurations`, which reads only the headers (MP4/MOV/M4A `mvhd`, WAV `fmt`/`data`, WebM `Info`, MP3 Xing header or first-frame bitrate), so memory use doesn't depend on file size. A recording whose length isn't in the file (typical for browser-made WebM) is `READY` with a null `durationMs`.
  - Result: `READY` with `detectedContentType`, `kind`, `durationMs` or `pageCount`; or `FAILED` with a plain `failureReason` (`InvalidFileException` constants, e.g. "The file's content does not match a supported format"). Never store an exception message as the reason; unexpected errors are logged and give a generic reason. A file is never left `PROCESSING` by an error.
  - Results are written with conditional bulk updates (`MeetingFileRepository.markReady/markFailed`, `where status = PROCESSING`), not `save`: with app-assigned ids, saving a detached entity would insert a deleted file's row again. If the file or its meeting was deleted meanwhile, 0 rows change.
  - On `ApplicationReadyEvent`, files still `PROCESSING` (the backend stopped mid-check) are queued again. Clients learn the result by polling the list or `GET .../files/{id}`.
  - Tests build real sample files in `SampleFiles` (no encoder in the build) and wait with Awaitility.
- Downloads are always `application/octet-stream`, never the client's declared type, and carry the original name in `Content-Disposition` (`filename*` UTF-8).
- Tests use `${java.io.tmpdir}/meetings-test-files` (set in `application-test.yml`). MockMvc keeps multipart bodies in memory and skips Tomcat's multipart parsing, so `MeetingFileUploadOverHttpTest` runs on a real port for the size limit and file-name decoding. Check streaming and memory use against the real server with curl.

## Avatars

- `PUT /api/profile/avatar` takes a multipart `file` part and answers with `UserResponse`. `AvatarImages` judges it by content alone: at most 5 MB (413), JPEG, PNG or WebP (415), and at most 64 megapixels and 16,384 pixels on a side (413). The dimensions come from the headers and are checked before anything decodes pixels. For WebP that means every frame as well as the canvas (`checkWebpFrames`), because the decoder allocates for the frame.
- The upload itself is never stored. `AvatarImages.reencode` decodes it (content that can't be decoded is 415), scales it to fit 512×512 without enlarging, applies the EXIF orientation and writes a new PNG, so no metadata survives. The stored file is always a PNG.
- Never parse an upload's PNG metadata as a whole: compressed chunks (`zTXt`, `iTXt`) inflate to many times the file size. The ImageIO reader is set to ignore metadata, and the orientation of a PNG comes from its `eXIf` chunk alone.
- ImageIO reads JPEG and PNG itself; WebP comes from the TwelveMonkeys `imageio-webp` plugin. The orientation is read with `metadata-extractor`. An upload is at most 5 MB, so reading it into memory is fine here, unlike meeting files.
- Test images with EXIF data (camera make, orientation, GPS position) and WebPs of any size are built by hand in `AvatarSamples` (ImageIO writes neither). `AvatarReadAndDeleteTest` checks the whole round trip: a rotated photo of each format goes in through `PUT` and comes back from `GET` upright, scaled and without metadata.
- `AvatarStorage` keeps images at `{directory}/avatars/{avatarId}`, apart from the meeting folders. Every upload gets a new id, stored in `users.avatar_id`. As with meeting files, the content is written before the transaction and deleted if the update fails.
- `GET /api/profile/avatar` returns the PNG (`image/png`), or 404 without one. `DELETE` answers 204, also when there is nothing to delete. The old image is deleted after the replacing or deleting transaction commits.
- Changing the avatar locks the user row (`UserRepository.findByIdForUpdate`), so concurrent uploads each delete the image they replaced. `User` is `@DynamicUpdate`, so a concurrent change to another column can't write a deleted image's id back. Keep both.

## Real-time

STOMP over WebSocket at `/ws`, using the in-memory simple broker. Clients subscribe to `/topic/**` and send to `/app/**`. Server-side pushes go through `SimpMessagingTemplate`. It shares allowed origins with CORS (`app.cors.allowed-origins`).

## Tests

- Integration tests use `@SpringBootTest` + `@AutoConfigureMockMvc` + `@ActiveProfiles("test")`. Every Spring context test needs the `test` profile, because without it the app tries to connect to Postgres.
- Calls to protected endpoints need a token. Get a real one with `AuthTestSupport.obtainToken(mvc)`, which registers and logs in, and attach it with `.with(bearer(token))` (see `MeetingControllerTest`).
- In Spring Boot 4 the test auto-config packages have moved. For example, `AutoConfigureMockMvc` is now in `org.springframework.boot.webmvc.test.autoconfigure`, and each starter has a matching `*-test` starter.

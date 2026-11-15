# CLAUDE.md (backend)

Spring Boot 4.1.2 on Java 25, built with the Maven wrapper. See the root `CLAUDE.md` for the API contract shared with the frontend.

## Commands

```sh
./mvnw spring-boot:run                                   # :8080, needs Postgres (docker compose up -d at repo root)
./mvnw test                                              # all tests, uses H2, no Docker needed
./mvnw test -Dtest=MeetingControllerTest                 # one class
./mvnw test -Dtest=MeetingControllerTest#createsAndFetchesMeeting   # one method
./mvnw clean test                                        # after renaming or moving resources
./mvnw package                                           # jar in target/
./mvnw spotless:apply                                    # format all Java (palantir-java-format, unused imports removed, imports ordered)
./mvnw spotless:check                                    # fail if anything is unformatted
```

Formatting is handled by Spotless, configured in `pom.xml`. The Claude Code hook formats each `.java` file after it is edited (see the root `CLAUDE.md`), so don't hand-format code or argue with its output.

Run `clean` after renaming or deleting files under `src/*/resources`. Stale copies in `target/` stay on the classpath and cause confusing failures; for example, an old test `application.yml` once shadowed the main config.

Useful endpoints while the app runs: `/swagger-ui.html`, `/api-docs` (OpenAPI JSON), `/actuator/health`.

## Structure

Code is in `org.example.meetings`, organised by feature:

- `<feature>/` (e.g. `meeting/`) holds the entity, `*Repository`, `*Service`, `*Controller` and a `*Dtos` final class containing nested request/response `record`s.
- `config/` holds framework config: `WebConfig` (CORS for `/api/**`) and `WebSocketConfig` (STOMP).
- `common/` holds shared exceptions and `GlobalExceptionHandler`.

When adding a feature, copy the `meeting/` layout instead of creating layer-wide packages (`controllers/`, `services/`).

## Conventions

- **DTO boundary.** Controllers accept and return only DTO records. Services map entities to DTOs (`MeetingResponse.from(entity)`). Entities never reach the web layer, and `spring.jpa.open-in-view` is off, so lazy loading outside a transaction fails.
- **Transactions.** Services are `@Transactional(readOnly = true)` at class level. Write methods are annotated `@Transactional`.
- **Entities.** Each entity has a protected no-arg constructor for JPA and a public constructor that enforces invariants (e.g. the end must be after the start). IDs are app-generated `UUID`s and timestamps are `Instant`. There are no public setters; add intention-revealing methods instead.
- **Validation.** Shape checks use Bean Validation annotations on the request records, with `@Valid` in the controller. Business rules are enforced in entities and services and throw `IllegalArgumentException`, which the handler turns into a 400.
- **Errors.** Throw `NotFoundException` (404) or `IllegalArgumentException` (400). For new error types, add a handler in `GlobalExceptionHandler` that returns a `ProblemDetail`. Don't build error bodies in controllers.
- **Dependency injection.** Use constructor injection only, with no `@Autowired` on fields (tests excepted).
- **POST** endpoints return `201` with a `Location` header (see `MeetingController.create`).

## Database

- Flyway owns the schema: `src/main/resources/db/migration/V<n>__<description>.sql`. Hibernate runs with `ddl-auto: validate`, so every entity change needs a new migration or startup fails. Never modify a migration that has already been applied.
- Migrations also run on H2 (in PostgreSQL mode) in tests. Stick to SQL that both support, or tests break even though Postgres would accept it.
- Connection settings come from the environment: `DB_URL`, `DB_USER`, `DB_PASSWORD` (the defaults match `docker-compose.yml`).

## Real-time

STOMP over WebSocket at `/ws`, using the in-memory simple broker. Clients subscribe to `/topic/**` and send to `/app/**`. Server-side pushes go through `SimpMessagingTemplate`. It shares allowed origins with CORS (`app.cors.allowed-origins`).

## Tests

- Integration tests use `@SpringBootTest` + `@AutoConfigureMockMvc` + `@ActiveProfiles("test")`. Every Spring context test needs the `test` profile, because without it the app tries to connect to Postgres.
- In Spring Boot 4 the test auto-config packages have moved. For example, `AutoConfigureMockMvc` is now in `org.springframework.boot.webmvc.test.autoconfigure`, and each starter has a matching `*-test` starter.

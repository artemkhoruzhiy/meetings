package org.example.meetings.file;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.example.meetings.auth.CurrentUser;
import org.example.meetings.file.MeetingFileDtos.MeetingFileResponse;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

/** Files attached to one of the caller's meetings. */
@RestController
@RequestMapping("/api/meetings/{meetingId}/files")
public class MeetingFileController {

    private final MeetingFileService service;

    public MeetingFileController(MeetingFileService service) {
        this.service = service;
    }

    /** One file per request, as the multipart part {@code file}. */
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<MeetingFileResponse> upload(
            @AuthenticationPrincipal Jwt jwt, @PathVariable UUID meetingId, @RequestParam("file") MultipartFile file) {
        var created = service.upload(CurrentUser.id(jwt), meetingId, file);
        var location = ServletUriComponentsBuilder.fromCurrentRequest()
                .path("/{id}")
                .buildAndExpand(created.id())
                .toUri();
        return ResponseEntity.created(location).body(created);
    }

    /** Newest first. */
    @GetMapping
    public List<MeetingFileResponse> list(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID meetingId) {
        return service.list(CurrentUser.id(jwt), meetingId);
    }

    @GetMapping("/{fileId}")
    public MeetingFileResponse get(
            @AuthenticationPrincipal Jwt jwt, @PathVariable UUID meetingId, @PathVariable UUID fileId) {
        return service.get(CurrentUser.id(jwt), meetingId, fileId);
    }

    /** Removes the file and its content. */
    @DeleteMapping("/{fileId}")
    public ResponseEntity<Void> delete(
            @AuthenticationPrincipal Jwt jwt, @PathVariable UUID meetingId, @PathVariable UUID fileId) {
        service.delete(CurrentUser.id(jwt), meetingId, fileId);
        return ResponseEntity.noContent().build();
    }

    /**
     * Streams the content from disk. The original name goes into {@code Content-Disposition} both as {@code
     * filename*} (UTF-8, so spaces and non-Latin characters survive) and as an ASCII {@code filename} fallback. The
     * content type is always {@code application/octet-stream}: the client's declared type is never echoed back.
     */
    @GetMapping("/{fileId}/content")
    public ResponseEntity<Resource> download(
            @AuthenticationPrincipal Jwt jwt, @PathVariable UUID meetingId, @PathVariable UUID fileId) {
        var stored = service.content(CurrentUser.id(jwt), meetingId, fileId);
        var disposition = ContentDisposition.attachment()
                .filename(stored.file().name(), StandardCharsets.UTF_8)
                .build();
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .body(new FileSystemResource(stored.path()));
    }
}

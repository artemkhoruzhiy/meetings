package org.example.meetings.profile;

import org.example.meetings.auth.AuthDtos.UserResponse;
import org.example.meetings.auth.CurrentUser;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** The caller's own avatar. Like the rest of the profile, it takes no user id. */
@RestController
@RequestMapping("/api/profile/avatar")
public class AvatarController {

    private final AvatarService service;

    public AvatarController(AvatarService service) {
        this.service = service;
    }

    @GetMapping(produces = MediaType.IMAGE_PNG_VALUE)
    public byte[] read(@AuthenticationPrincipal Jwt jwt) {
        return service.read(CurrentUser.id(jwt));
    }

    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal Jwt jwt) {
        service.delete(CurrentUser.id(jwt));
    }

    @PutMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public UserResponse replace(@AuthenticationPrincipal Jwt jwt, @RequestPart("file") MultipartFile file) {
        return service.replace(CurrentUser.id(jwt), file);
    }
}

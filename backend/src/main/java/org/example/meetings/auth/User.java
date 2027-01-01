package org.example.meetings.auth;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.DynamicUpdate;

/**
 * Only changed columns are written, so saving one setting can't put back an avatar id that was replaced meanwhile, whose
 * image is already deleted.
 */
@Entity
@Table(name = "users")
@DynamicUpdate
public class User {

    static final int INITIAL_TOKEN_VERSION = 0;

    @Id
    private UUID id;

    @Column(nullable = false, unique = true, length = 50)
    private String login;

    @Column(name = "password_hash", nullable = false, length = 100)
    private String passwordHash;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    /** Null when none is set. */
    @Column(name = "display_name", length = 50)
    private String displayName;

    /** Id of the stored avatar image, new for every image. Null when there is none. */
    @Column(name = "avatar_id")
    private UUID avatarId;

    /** Copied into every token issued for the user. Tokens with another version are rejected. */
    @Column(name = "token_version", nullable = false)
    private int tokenVersion = INITIAL_TOKEN_VERSION;

    /** Id of the IANA zone the user sees times in. Null means "Automatic", the zone of the device. */
    @Column(name = "time_zone", length = 50)
    private String timeZone;

    @Enumerated(EnumType.STRING)
    @Column(name = "time_format", nullable = false, length = 20)
    private TimeFormat timeFormat = TimeFormat.TWENTY_FOUR_HOUR;

    protected User() {}

    /** Takes an already-encoded password; the raw password never reaches the entity. */
    public User(String login, String passwordHash) {
        if (login == null || login.isBlank()) {
            throw new IllegalArgumentException("Login must not be blank");
        }
        this.id = UUID.randomUUID();
        this.login = login;
        this.passwordHash = requireHash(passwordHash);
        this.createdAt = Instant.now();
    }

    public UUID getId() {
        return id;
    }

    public String getLogin() {
        return login;
    }

    public String getPasswordHash() {
        return passwordHash;
    }

    /** Takes an already-encoded password. Every token issued so far stops working. */
    public void changePassword(String passwordHash) {
        this.passwordHash = requireHash(passwordHash);
        this.tokenVersion++;
    }

    public int getTokenVersion() {
        return tokenVersion;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public String getDisplayName() {
        return displayName;
    }

    /** Strips surrounding whitespace; a null or blank name removes the current one. */
    public void changeDisplayName(String displayName) {
        var name = displayName == null ? "" : displayName.strip();
        if (name.length() > 50) {
            throw new IllegalArgumentException("Display name must be at most 50 characters");
        }
        this.displayName = name.isEmpty() ? null : name;
    }

    public UUID getAvatarId() {
        return avatarId;
    }

    /** Points the user at a newly stored image; null removes the avatar. */
    public void changeAvatar(UUID avatarId) {
        this.avatarId = avatarId;
    }

    public String getTimeZone() {
        return timeZone;
    }

    public TimeFormat getTimeFormat() {
        return timeFormat;
    }

    /** A null zone means "Automatic". The format is required. */
    public void changeTimeSettings(String timeZone, TimeFormat timeFormat) {
        if (timeFormat == null) {
            throw new IllegalArgumentException("Time format must not be null");
        }
        this.timeZone = timeZone;
        this.timeFormat = timeFormat;
    }

    private static String requireHash(String passwordHash) {
        if (passwordHash == null || passwordHash.isBlank()) {
            throw new IllegalArgumentException("Password hash must not be blank");
        }
        return passwordHash;
    }
}

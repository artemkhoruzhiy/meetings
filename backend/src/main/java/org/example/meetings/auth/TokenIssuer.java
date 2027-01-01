package org.example.meetings.auth;

import java.time.Instant;
import org.example.meetings.auth.AuthDtos.TokenResponse;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Component;

/** Issues the JWTs that clients send as bearer tokens. {@link CurrentUser} reads them back. */
@Component
public class TokenIssuer {

    /** JWT claim holding the user's id; {@code sub} holds the login. */
    static final String USER_ID_CLAIM = "uid";

    /** JWT claim holding the user's token version at the time of issue. */
    static final String VERSION_CLAIM = "ver";

    private final JwtEncoder encoder;
    private final JwtProperties properties;

    TokenIssuer(JwtEncoder encoder, JwtProperties properties) {
        this.encoder = encoder;
        this.properties = properties;
    }

    public TokenResponse issue(User user) {
        var now = Instant.now();
        var expiresAt = now.plus(properties.ttl());
        var claims = JwtClaimsSet.builder()
                .issuer(properties.issuer())
                .subject(user.getLogin())
                .issuedAt(now)
                .expiresAt(expiresAt)
                .claim(USER_ID_CLAIM, user.getId().toString())
                .claim(VERSION_CLAIM, user.getTokenVersion())
                .build();
        var header = JwsHeader.with(MacAlgorithm.HS256).build();
        var token = encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
        return new TokenResponse(token, "Bearer", expiresAt);
    }
}

package org.example.meetings.auth;

import java.time.Instant;
import java.util.UUID;
import org.example.meetings.auth.AuthDtos.LoginRequest;
import org.example.meetings.auth.AuthDtos.RegisterRequest;
import org.example.meetings.auth.AuthDtos.TokenResponse;
import org.example.meetings.auth.AuthDtos.UserResponse;
import org.example.meetings.common.ConflictException;
import org.example.meetings.common.NotFoundException;
import org.example.meetings.common.UnauthorizedException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class AuthService {

    /** Same message for unknown login and wrong password, so the API doesn't reveal which logins exist. */
    static final String INVALID_CREDENTIALS = "Invalid login or password";

    /** JWT claim holding the user's id; {@code sub} holds the login. */
    static final String USER_ID_CLAIM = "uid";

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final JwtEncoder jwtEncoder;
    private final JwtProperties jwt;

    /** Compared against when the login is unknown, so both failure paths take about as long. */
    private final String dummyHash;

    public AuthService(
            UserRepository users, PasswordEncoder passwordEncoder, JwtEncoder jwtEncoder, JwtProperties jwt) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.jwtEncoder = jwtEncoder;
        this.jwt = jwt;
        this.dummyHash = passwordEncoder.encode("timing-equaliser-not-a-real-password");
    }

    @Transactional
    public UserResponse register(RegisterRequest request) {
        if (users.existsByLogin(request.login())) {
            throw new ConflictException("Login '" + request.login() + "' is already taken");
        }
        var user = new User(request.login(), passwordEncoder.encode(request.password()));
        return UserResponse.from(users.save(user));
    }

    public UserResponse get(UUID id) {
        return users.findById(id)
                .map(UserResponse::from)
                .orElseThrow(() -> new NotFoundException("User " + id + " not found"));
    }

    public TokenResponse login(LoginRequest request) {
        var user = users.findByLogin(request.login());
        var hash = user.map(User::getPasswordHash).orElse(dummyHash);
        if (!passwordEncoder.matches(request.password(), hash) || user.isEmpty()) {
            throw new UnauthorizedException(INVALID_CREDENTIALS);
        }
        return issueToken(user.get());
    }

    private TokenResponse issueToken(User user) {
        var now = Instant.now();
        var expiresAt = now.plus(jwt.ttl());
        var claims = JwtClaimsSet.builder()
                .issuer(jwt.issuer())
                .subject(user.getLogin())
                .issuedAt(now)
                .expiresAt(expiresAt)
                .claim(USER_ID_CLAIM, user.getId().toString())
                .build();
        var header = JwsHeader.with(MacAlgorithm.HS256).build();
        var token = jwtEncoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
        return new TokenResponse(token, "Bearer", expiresAt);
    }
}

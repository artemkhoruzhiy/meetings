package org.example.meetings.auth;

import java.util.UUID;
import org.example.meetings.auth.AuthDtos.LoginRequest;
import org.example.meetings.auth.AuthDtos.RegisterRequest;
import org.example.meetings.auth.AuthDtos.TokenResponse;
import org.example.meetings.auth.AuthDtos.UserResponse;
import org.example.meetings.common.ConflictException;
import org.example.meetings.common.NotFoundException;
import org.example.meetings.common.UnauthorizedException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class AuthService {

    /** Same message for unknown login and wrong password, so the API doesn't reveal which logins exist. */
    static final String INVALID_CREDENTIALS = "Invalid login or password";

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final TokenIssuer tokens;

    /** Compared against when the login is unknown, so both failure paths take about as long. */
    private final String dummyHash;

    public AuthService(UserRepository users, PasswordEncoder passwordEncoder, TokenIssuer tokens) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.tokens = tokens;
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
        return tokens.issue(user.get());
    }
}

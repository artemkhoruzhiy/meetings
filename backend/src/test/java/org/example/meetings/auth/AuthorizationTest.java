package org.example.meetings.auth;

import static org.example.meetings.AuthTestSupport.bearer;
import static org.example.meetings.AuthTestSupport.obtainToken;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import javax.crypto.spec.SecretKeySpec;
import org.example.meetings.AuthTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** Only a valid bearer token from login opens protected endpoints; auth, health and API docs stay public. */
@SpringBootTest
@ActiveProfiles("test")
@AutoConfigureMockMvc
class AuthorizationTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JwtEncoder appEncoder;

    @Autowired
    JwtProperties jwt;

    @Autowired
    UserRepository users;

    @Test
    void protectedEndpointRequiresToken() throws Exception {
        mvc.perform(get("/api/meetings"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, startsWith("Bearer")))
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.detail").value("Authentication required"));
    }

    @Test
    void writesAreProtectedToo() throws Exception {
        mvc.perform(post("/api/meetings")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"x","startsAt":"2030-01-01T09:00:00Z","endsAt":"2030-01-01T09:15:00Z"}
                                """))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void validTokenOpensProtectedEndpoint() throws Exception {
        mvc.perform(get("/api/meetings").with(bearer(obtainToken(mvc)))).andExpect(status().isOk());
    }

    @Test
    void meReturnsTheTokenOwner() throws Exception {
        var login = AuthTestSupport.uniqueLogin();
        mvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(AuthTestSupport.credentials(login, AuthTestSupport.PASSWORD)))
                .andExpect(status().isCreated());
        var body = mvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(AuthTestSupport.credentials(login, AuthTestSupport.PASSWORD)))
                .andReturn()
                .getResponse()
                .getContentAsString();
        String token = JsonPath.read(body, "$.token");

        mvc.perform(get("/api/auth/me").with(bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.login").value(login))
                .andExpect(jsonPath("$.id").isNotEmpty());
    }

    @Test
    void rejectsMalformedToken() throws Exception {
        mvc.perform(get("/api/meetings").with(bearer("not.a.jwt")))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.detail").value("Invalid or expired bearer token"));
    }

    @Test
    void rejectsTokenSignedWithAnotherKey() throws Exception {
        var foreignKey = new SecretKeySpec(
                "some-other-secret-that-is-32-bytes-long!".getBytes(StandardCharsets.UTF_8), "HmacSHA256");
        var foreignEncoder = NimbusJwtEncoder.withSecretKey(foreignKey).build();
        var now = Instant.now();

        var token = encode(foreignEncoder, claims(now, now.plus(1, ChronoUnit.HOURS), jwt.issuer(), savedUser()));

        mvc.perform(get("/api/meetings").with(bearer(token))).andExpect(status().isUnauthorized());
    }

    @Test
    void rejectsExpiredToken() throws Exception {
        // Further in the past than the validator's 60-second clock skew allowance.
        var issued = Instant.now().minus(2, ChronoUnit.HOURS);
        var token = encode(appEncoder, claims(issued, issued.plus(1, ChronoUnit.HOURS), jwt.issuer(), savedUser()));

        mvc.perform(get("/api/meetings").with(bearer(token)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.detail").value("Invalid or expired bearer token"));
    }

    @Test
    void rejectsTokenFromAnotherIssuer() throws Exception {
        var now = Instant.now();
        var token = encode(appEncoder, claims(now, now.plus(1, ChronoUnit.HOURS), "someone-else", savedUser()));

        mvc.perform(get("/api/meetings").with(bearer(token))).andExpect(status().isUnauthorized());
    }

    /** Tokens issued before versions existed have no claim. They keep working until the first password change. */
    @Test
    void tokenWithoutAVersionCountsAsTheInitialOne() throws Exception {
        var user = savedUser();
        var now = Instant.now();
        var token = encode(appEncoder, claims(now, now.plus(1, ChronoUnit.HOURS), jwt.issuer(), user));

        mvc.perform(get("/api/auth/me").with(bearer(token))).andExpect(status().isOk());

        user.changePassword("another-hash");
        users.save(user);

        mvc.perform(get("/api/auth/me").with(bearer(token)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.detail").value("Invalid or expired bearer token"));
    }

    @Test
    void rejectsTokenOfAUserThatDoesNotExist() throws Exception {
        var now = Instant.now();
        var neverSaved = new User("nobody", "hash");
        var token = encode(appEncoder, claims(now, now.plus(1, ChronoUnit.HOURS), jwt.issuer(), neverSaved));

        mvc.perform(get("/api/meetings").with(bearer(token))).andExpect(status().isUnauthorized());
    }

    /** Another app may share the key without using our claims. That is a 401, not a failure to read the claim. */
    @Test
    void rejectsTokenFromAnotherIssuerWithoutAUserId() throws Exception {
        var now = Instant.now();
        var claims = JwtClaimsSet.builder()
                .issuer("someone-else")
                .issuedAt(now)
                .expiresAt(now.plus(1, ChronoUnit.HOURS))
                .build();

        mvc.perform(get("/api/meetings").with(bearer(encode(appEncoder, claims))))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void publicEndpointsNeedNoToken() throws Exception {
        mvc.perform(get("/actuator/health")).andExpect(status().isOk());
        mvc.perform(get("/api-docs")).andExpect(status().isOk());
    }

    /** Forged tokens name an existing user, so that only the flaw under test can get them rejected. */
    private User savedUser() {
        return users.save(new User(AuthTestSupport.uniqueLogin(), "hash"));
    }

    static JwtClaimsSet claims(Instant issuedAt, Instant expiresAt, String issuer, User user) {
        return JwtClaimsSet.builder()
                .issuer(issuer)
                .subject("intruder")
                .issuedAt(issuedAt)
                .expiresAt(expiresAt)
                .claim("uid", user.getId().toString())
                .build();
    }

    static String encode(JwtEncoder encoder, JwtClaimsSet claims) {
        var header = JwsHeader.with(MacAlgorithm.HS256).build();
        return encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
    }
}

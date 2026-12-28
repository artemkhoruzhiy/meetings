package org.example.meetings;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Gets real tokens through the public register and login endpoints, the way a client would. */
public final class AuthTestSupport {

    public static final String PASSWORD = "correct-horse-battery";

    private AuthTestSupport() {}

    /** Unique per call: the H2 database is shared across all tests in a run. */
    public static String uniqueLogin() {
        return "user-" + UUID.randomUUID().toString().substring(0, 8);
    }

    public static String credentials(String login, String password) {
        return """
                {"login":"%s","password":"%s"}
                """.formatted(login, password);
    }

    /** Registers a new user, logs in, and returns the JWT. */
    public static String obtainToken(MockMvc mvc) throws Exception {
        var login = uniqueLogin();
        mvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(credentials(login, PASSWORD)))
                .andExpect(status().isCreated());
        return logIn(mvc, login);
    }

    /** Logs in a user registered with {@link #PASSWORD} and returns a new JWT. */
    public static String logIn(MockMvc mvc, String login) throws Exception {
        var body = mvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(credentials(login, PASSWORD)))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return JsonPath.read(body, "$.token");
    }

    public static RequestPostProcessor bearer(String token) {
        return request -> {
            request.addHeader(HttpHeaders.AUTHORIZATION, "Bearer " + token);
            return request;
        };
    }
}

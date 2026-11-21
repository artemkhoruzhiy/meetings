package org.example.meetings.config;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.http.MediaType;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;
import org.springframework.security.oauth2.server.resource.web.BearerTokenAuthenticationEntryPoint;
import org.springframework.security.web.AuthenticationEntryPoint;

/**
 * Answers unauthenticated requests with 401 and an RFC 9457 body, like the rest of the API. Security failures happen
 * in the filter chain before any controller runs, so {@code GlobalExceptionHandler} never sees them.
 */
class ProblemDetailAuthenticationEntryPoint implements AuthenticationEntryPoint {

    /** Sets the 401 status and the RFC 6750 {@code WWW-Authenticate: Bearer ...} header. */
    private final BearerTokenAuthenticationEntryPoint bearer = new BearerTokenAuthenticationEntryPoint();

    @Override
    public void commence(HttpServletRequest request, HttpServletResponse response, AuthenticationException ex)
            throws IOException {
        bearer.commence(request, response, ex);
        // Fixed messages: the decoder's own messages describe why a token was rejected, which callers don't need.
        var detail = ex instanceof InvalidBearerTokenException
                ? "Invalid or expired bearer token"
                : "Authentication required";
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        response.getWriter().write("""
                {"type":"about:blank","title":"Unauthorized","status":401,"detail":"%s"}""".formatted(detail));
    }
}

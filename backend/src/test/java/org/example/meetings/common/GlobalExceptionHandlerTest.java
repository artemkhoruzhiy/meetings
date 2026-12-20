package org.example.meetings.common;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

/**
 * The real upload limit, read from {@code application.yml}. The over-HTTP upload test lowers the limit to keep its
 * bodies small, so it can't show the message users actually get.
 */
@SpringBootTest
@ActiveProfiles("test")
class GlobalExceptionHandlerTest {

    @Autowired
    GlobalExceptionHandler handler;

    @Test
    void namesThe100MegabyteLimitWhenAnUploadIsTooLarge() {
        var problem = handler.handleTooLarge(new MaxUploadSizeExceededException(-1));

        assertThat(problem.getStatus()).isEqualTo(413);
        assertThat(problem.getDetail()).isEqualTo("The file is too large. The limit is 100 MB");
    }
}

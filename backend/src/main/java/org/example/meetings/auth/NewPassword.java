package org.example.meetings.auth;

import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;
import jakarta.validation.constraints.Size;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import java.nio.charset.StandardCharsets;

/**
 * The limits of a password a user chooses: 8 to 72 characters that also fit in 72 bytes of UTF-8, because BCrypt encodes
 * no more. A missing password is valid here; add {@code @NotBlank} with the message that suits the field.
 */
@Size(min = 8, max = NewPassword.MAX_LENGTH, message = "Password must be 8 to 72 characters")
@Constraint(validatedBy = NewPassword.FitsInBCrypt.class)
@Target(ElementType.FIELD)
@Retention(RetentionPolicy.RUNTIME)
public @interface NewPassword {

    /** In characters and in bytes. */
    int MAX_LENGTH = 72;

    String message() default "Password is too long. Accented and non-Latin letters count as more than one character";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};

    class FitsInBCrypt implements ConstraintValidator<NewPassword, String> {

        /** Leaves a password with too many characters to {@code @Size}, so only one message is reported. */
        @Override
        public boolean isValid(String password, ConstraintValidatorContext context) {
            return password == null
                    || password.length() > MAX_LENGTH
                    || password.getBytes(StandardCharsets.UTF_8).length <= MAX_LENGTH;
        }
    }
}

package org.example.meetings.profile;

import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import java.time.ZoneId;

/**
 * The id of a zone in the IANA database, such as {@code Europe/Warsaw}, as far as Java lists it: a few old names, such as
 * {@code EST}, are refused. Offsets such as {@code +02:00}, which {@link ZoneId#of} takes as well, are not zones. Null is
 * valid here.
 */
@Constraint(validatedBy = IanaTimeZone.IsKnown.class)
@Target(ElementType.FIELD)
@Retention(RetentionPolicy.RUNTIME)
@interface IanaTimeZone {

    String message() default "Choose a time zone from the list";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};

    class IsKnown implements ConstraintValidator<IanaTimeZone, String> {

        /** Java also lists {@code SystemV/...} ids, which aren't in the IANA database and which a browser may refuse. */
        @Override
        public boolean isValid(String id, ConstraintValidatorContext context) {
            return id == null || ZoneId.getAvailableZoneIds().contains(id) && !id.startsWith("SystemV/");
        }
    }
}

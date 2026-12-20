package org.example.meetings.config;

import jakarta.servlet.MultipartConfigElement;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.example.meetings.file.StorageProperties;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.servlet.autoconfigure.MultipartProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Prepares the file storage directory at startup, failing fast if it can't be written, and buffers multipart uploads
 * in a temp folder inside it. Keeping the temp files on the same disk lets an upload be stored with a rename instead
 * of a second copy.
 */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(StorageProperties.class)
public class StorageConfig {

    /**
     * Replaces Boot's own {@code MultipartConfigElement} (it backs off when one exists), keeping every {@code
     * spring.servlet.multipart.*} setting except the location.
     */
    @Bean
    MultipartConfigElement multipartConfigElement(MultipartProperties multipart, StorageProperties storage) {
        prepare(storage.directory());
        prepare(storage.tempDirectory());
        multipart.setLocation(storage.tempDirectory().toString());
        return multipart.createMultipartConfig();
    }

    private static void prepare(Path directory) {
        try {
            Files.createDirectories(directory);
        } catch (IOException e) {
            throw new UncheckedIOException("Could not create storage directory " + directory, e);
        }
        if (!Files.isWritable(directory)) {
            throw new IllegalStateException("Storage directory " + directory + " is not writable");
        }
    }
}

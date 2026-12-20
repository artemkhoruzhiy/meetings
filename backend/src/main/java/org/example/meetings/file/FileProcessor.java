package org.example.meetings.file;

import jakarta.annotation.PreDestroy;
import java.nio.file.NoSuchFileException;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Checks stored files in the background, so an upload answers as soon as its content is on disk. A file leaves
 * {@code PROCESSING} for {@code READY} or {@code FAILED}, never anything else: an unexpected error is logged and
 * becomes a {@code FAILED} file with a plain reason.
 *
 * <p>Only a few files are checked at a time, so a burst of uploads doesn't saturate the disk. A file still
 * {@code PROCESSING} when the application started (it stopped while the file was being checked) is queued again at
 * startup.
 *
 * <p>The result is written with a conditional update, so a file or meeting deleted in the meantime stays deleted.
 */
@Component
public class FileProcessor {

    private static final Logger log = LoggerFactory.getLogger(FileProcessor.class);
    private static final int THREADS = 2;

    private final MeetingFileRepository repository;
    private final FileStorage storage;
    private final FileInspector inspector;
    private final ExecutorService executor;

    public FileProcessor(MeetingFileRepository repository, FileStorage storage, FileInspector inspector) {
        this.repository = repository;
        this.storage = storage;
        this.inspector = inspector;
        var counter = new AtomicInteger();
        this.executor = Executors.newFixedThreadPool(THREADS, task -> {
            var thread = new Thread(task, "file-processing-" + counter.incrementAndGet());
            thread.setDaemon(true);
            return thread;
        });
    }

    /** Queues a file and returns at once. */
    public void submit(MeetingFile file) {
        var id = file.getId();
        var meetingId = file.getMeetingId();
        var name = file.getOriginalName();
        var declaredType = file.getContentType();
        executor.execute(() -> process(meetingId, id, name, declaredType));
    }

    @EventListener(ApplicationReadyEvent.class)
    void resumeUnfinished() {
        var unfinished = repository.findAllByStatus(MeetingFileStatus.PROCESSING);
        if (!unfinished.isEmpty()) {
            log.info("Resuming the processing of {} file(s)", unfinished.size());
        }
        unfinished.forEach(this::submit);
    }

    /** Runs on the calling thread; {@link #submit} is what the application uses. */
    void process(UUID meetingId, UUID fileId, String name, String declaredType) {
        try {
            var found = inspector.inspect(storage.pathOf(meetingId, fileId), name, declaredType);
            if (!repository.markReady(
                    fileId, found.kind(), found.contentType(), found.durationMs(), found.pageCount())) {
                log.debug("File {} was deleted or finished while it was being processed", fileId);
            }
        } catch (Exception e) {
            if (Thread.currentThread().isInterrupted()) {
                // The application is stopping (shutdownNow) and cut the check short: the file isn't bad, so it stays
                // PROCESSING and is queued again at the next startup. Whatever the read reported is a symptom.
                log.info("Processing of file {} was interrupted; it will resume at the next startup", fileId);
                return;
            }
            fail(fileId, e);
        }
    }

    private void fail(UUID fileId, Exception e) {
        if (e instanceof InvalidFileException) {
            fail(fileId, e.getMessage());
        } else if (e instanceof NoSuchFileException) {
            fail(fileId, InvalidFileException.MISSING);
        } else {
            log.error("Processing of file {} failed", fileId, e);
            fail(fileId, InvalidFileException.UNEXPECTED);
        }
    }

    private void fail(UUID fileId, String reason) {
        try {
            repository.markFailed(fileId, reason);
        } catch (RuntimeException e) {
            log.error("Could not mark file {} as failed", fileId, e);
        }
    }

    @PreDestroy
    void shutdown() {
        executor.shutdownNow();
    }
}

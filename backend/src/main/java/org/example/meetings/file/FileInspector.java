package org.example.meetings.file;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.zip.ZipFile;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.encryption.InvalidPasswordException;
import org.apache.tika.Tika;
import org.springframework.stereotype.Component;

/**
 * Looks at the bytes of a stored file: what it really is, and for recordings and PDFs how long it is. Nothing here
 * trusts the file's name or the type the client declared, except to know what the file is supposed to be.
 *
 * <p>Types are detected with Tika from the content alone: giving it the name would let a ZIP renamed to {@code .mp4}
 * pass. Tika's core module can't tell DOCX, PPTX and XLSX from any other ZIP, so those are checked from the archive's
 * entries here. Durations come from {@link MediaDurations}, page counts from PDFBox. All of it reads from the file
 * on disk, not from memory, so a 100 MB file costs no more heap than a small one.
 */
@Component
public class FileInspector {

    private final Tika tika = new Tika();

    /** What was found out about a file that is what it claims to be. */
    public record Inspection(MeetingFileKind kind, String contentType, Long durationMs, Integer pageCount) {}

    /**
     * @param name the original file name, which says what the file claims to be
     * @param declaredType the type the client declared, possibly {@code null}
     * @throws InvalidFileException if the content isn't what the name says, or is damaged. Its message is fit to show
     *     to the user.
     * @throws IOException if the file can't be read at all
     */
    public Inspection inspect(Path path, String name, String declaredType) throws IOException {
        var type = SupportedFileType.of(name, declaredType)
                .orElseThrow(() -> new InvalidFileException(InvalidFileException.WRONG_FORMAT));
        if (type == SupportedFileType.TXT || type == SupportedFileType.MARKDOWN) {
            return text(type, path);
        }
        String detected;
        try (var in = Files.newInputStream(path)) {
            detected = tika.detect(in);
        }
        if (!type.detectedTypes().contains(detected)) {
            throw new InvalidFileException(InvalidFileException.WRONG_FORMAT);
        }
        return switch (type) {
            case MP4, MOV, M4A -> recording(type, isoBaseMediaType(path, detected), MediaDurations.isoBaseMedia(path));
            case WEBM -> recording(type, detected, MediaDurations.webm(path));
            case MP3 -> recording(type, detected, MediaDurations.mp3(path));
            case WAV -> recording(type, detected, MediaDurations.wav(path));
            case PDF -> new Inspection(type.kind(), detected, null, pageCount(path));
            case DOCX ->
                office(type, path, "word/", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
            case PPTX ->
                office(type, path, "ppt/", "application/vnd.openxmlformats-officedocument.presentationml.presentation");
            case XLSX -> office(type, path, "xl/", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
            case TXT, MARKDOWN -> text(type, path);
            case PNG, JPEG -> new Inspection(type.kind(), detected, null, null);
        };
    }

    /**
     * Plain text has no signature, and Tika reports notes that happen to start with {@code <html}, {@code <?xml} or
     * {@code #!} as other types (and an empty file as a binary one). So text isn't matched by type: it is accepted if
     * the start of the file has no NUL or other control bytes, which every real text file lacks and every program,
     * archive or image has.
     */
    private static Inspection text(SupportedFileType type, Path path) throws IOException {
        byte[] head;
        try (var in = Files.newInputStream(path)) {
            head = in.readNBytes(8192);
        }
        for (byte b : head) {
            boolean control = b >= 0 && b < 0x20 && b != '\t' && b != '\n' && b != '\r' && b != '\f' && b != 0x1B;
            if (control) {
                throw new InvalidFileException(InvalidFileException.WRONG_FORMAT);
            }
        }
        var contentType = type == SupportedFileType.MARKDOWN ? "text/markdown" : "text/plain";
        return new Inspection(type.kind(), contentType, null, null);
    }

    /**
     * Tika's core module is loose about the members of the MP4 family (it reports many MP4s as QuickTime), so the type
     * is taken from the {@code ftyp} brand instead: {@code qt  } is QuickTime, {@code M4A } audio, anything else video.
     */
    private static String isoBaseMediaType(Path path, String detected) throws IOException {
        var head = new byte[12];
        try (var in = Files.newInputStream(path)) {
            if (in.readNBytes(head, 0, 12) < 12
                    || head[4] != 'f'
                    || head[5] != 't'
                    || head[6] != 'y'
                    || head[7] != 'p') {
                return detected;
            }
        }
        var brand = new String(head, 8, 4, StandardCharsets.US_ASCII);
        return switch (brand) {
            case "qt  " -> "video/quicktime";
            case "M4A ", "M4B " -> "audio/mp4";
            default -> "video/mp4";
        };
    }

    private static Inspection recording(SupportedFileType type, String detected, Long durationMs) {
        return new Inspection(type.kind(), detected, durationMs, null);
    }

    private static int pageCount(Path path) throws IOException {
        try (var document = Loader.loadPDF(path.toFile())) {
            return document.getNumberOfPages();
        } catch (InvalidPasswordException e) {
            throw new InvalidFileException(InvalidFileException.PASSWORD_PROTECTED);
        } catch (IOException | RuntimeException e) {
            // A PDF that can't be parsed. Not the exception's message: it is for developers, not for the user.
            throw new InvalidFileException(InvalidFileException.DAMAGED);
        }
    }

    /** An Office Open XML file is a ZIP with {@code [Content_Types].xml} and a folder named for its application. */
    private static Inspection office(SupportedFileType type, Path path, String folder, String contentType)
            throws IOException {
        try (var zip = new ZipFile(path.toFile())) {
            boolean ok = zip.getEntry("[Content_Types].xml") != null
                    && zip.stream().anyMatch(e -> e.getName().startsWith(folder));
            if (!ok) {
                throw new InvalidFileException(InvalidFileException.WRONG_FORMAT);
            }
        } catch (java.util.zip.ZipException e) {
            throw new InvalidFileException(InvalidFileException.DAMAGED);
        }
        return new Inspection(type.kind(), contentType, null, null);
    }
}

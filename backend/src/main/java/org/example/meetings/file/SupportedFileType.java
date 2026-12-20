package org.example.meetings.file;

import static org.example.meetings.file.MeetingFileKind.MATERIAL;
import static org.example.meetings.file.MeetingFileKind.RECORDING;

import java.util.Arrays;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * The file types a meeting accepts, and the kind each one is. An upload is judged by its extension first. The type the
 * client declared is checked only when it is specific: browsers send nothing or {@code application/octet-stream} for
 * types they don't know (often {@code .md}), and use several names for some types ({@code .wav}, {@code .m4a}).
 *
 * <p>This is only a check of what the client claims. The content itself is not inspected here.
 */
public enum SupportedFileType {
    MP4(RECORDING, "MP4", Set.of("mp4"), Set.of("video/mp4", "audio/mp4", "application/mp4")),
    WEBM(RECORDING, "WebM", Set.of("webm"), Set.of("video/webm", "audio/webm")),
    MOV(RECORDING, "MOV", Set.of("mov"), Set.of("video/quicktime")),
    MP3(RECORDING, "MP3", Set.of("mp3"), Set.of("audio/mpeg", "audio/mp3", "audio/mpeg3", "audio/x-mpeg-3")),
    M4A(RECORDING, "M4A", Set.of("m4a"), Set.of("audio/mp4", "audio/x-m4a", "audio/m4a", "audio/aac")),
    WAV(RECORDING, "WAV", Set.of("wav"), Set.of("audio/wav", "audio/x-wav", "audio/wave", "audio/vnd.wave")),
    PDF(MATERIAL, "PDF", Set.of("pdf"), Set.of("application/pdf", "application/x-pdf")),
    DOCX(
            MATERIAL,
            "DOCX",
            Set.of("docx"),
            Set.of("application/vnd.openxmlformats-officedocument.wordprocessingml.document")),
    PPTX(
            MATERIAL,
            "PPTX",
            Set.of("pptx"),
            Set.of("application/vnd.openxmlformats-officedocument.presentationml.presentation")),
    XLSX(MATERIAL, "XLSX", Set.of("xlsx"), Set.of("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")),
    TXT(MATERIAL, "TXT", Set.of("txt"), Set.of("text/plain")),
    MARKDOWN(MATERIAL, "Markdown", Set.of("md", "markdown"), Set.of("text/markdown", "text/x-markdown", "text/plain")),
    PNG(MATERIAL, "PNG", Set.of("png"), Set.of("image/png", "image/x-png")),
    JPEG(MATERIAL, "JPEG", Set.of("jpg", "jpeg"), Set.of("image/jpeg", "image/pjpeg"));

    /** Declared types that say nothing about the content, so they never cause a rejection. */
    private static final Set<String> UNSPECIFIC_TYPES = Set.of("application/octet-stream", "binary/octet-stream");

    /** For messages, e.g. "MP4, WebM, …, JPEG". */
    public static final String SUPPORTED_LIST =
            Arrays.stream(values()).map(t -> t.label).collect(Collectors.joining(", "));

    private final MeetingFileKind kind;
    private final String label;
    private final Set<String> extensions;
    private final Set<String> declaredTypes;

    SupportedFileType(MeetingFileKind kind, String label, Set<String> extensions, Set<String> declaredTypes) {
        this.kind = kind;
        this.label = label;
        this.extensions = extensions;
        this.declaredTypes = declaredTypes;
    }

    public MeetingFileKind kind() {
        return kind;
    }

    public String label() {
        return label;
    }

    /**
     * The supported type an upload claims to be, judged by its name and declared content type.
     *
     * @return empty if the extension isn't supported, or the declared type is specific and doesn't fit the extension
     */
    public static Optional<SupportedFileType> of(String fileName, String declaredType) {
        var extension = extensionOf(fileName);
        var declared = normalise(declaredType);
        return Arrays.stream(values())
                .filter(t -> t.extensions.contains(extension))
                .filter(t -> declared == null || t.declaredTypes.contains(declared))
                .findFirst();
    }

    private static String extensionOf(String fileName) {
        if (fileName == null) {
            return "";
        }
        int dot = fileName.lastIndexOf('.');
        return dot < 0 ? "" : fileName.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    /** The bare media type in lower case, without parameters; {@code null} if it says nothing about the content. */
    private static String normalise(String declaredType) {
        if (declaredType == null) {
            return null;
        }
        int semicolon = declaredType.indexOf(';');
        var bare = (semicolon < 0 ? declaredType : declaredType.substring(0, semicolon))
                .strip()
                .toLowerCase(Locale.ROOT);
        return bare.isEmpty() || UNSPECIFIC_TYPES.contains(bare) ? null : bare;
    }
}

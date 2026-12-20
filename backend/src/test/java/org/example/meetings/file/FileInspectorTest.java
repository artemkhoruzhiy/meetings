package org.example.meetings.file;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** The inspector on real bytes of each format, with no mocks: what it says is what the background job stores. */
class FileInspectorTest {

    @TempDir
    Path dir;

    final FileInspector inspector = new FileInspector();

    FileInspector.Inspection inspect(String name, byte[] content) throws IOException {
        var path = dir.resolve("stored");
        Files.write(path, content);
        return inspector.inspect(path, name, null);
    }

    void assertFails(String name, byte[] content, String reason) {
        assertThatThrownBy(() -> inspect(name, content))
                .isInstanceOf(InvalidFileException.class)
                .hasMessage(reason);
    }

    @Nested
    class Recordings {

        @Test
        void mp4HasItsDuration() throws IOException {
            var found = inspect("talk.mp4", SampleFiles.mp4(5400, 1000));

            assertThat(found.kind()).isEqualTo(MeetingFileKind.RECORDING);
            assertThat(found.contentType()).isEqualTo("video/mp4");
            assertThat(found.durationMs()).isEqualTo(5_400_000L);
            assertThat(found.pageCount()).isNull();
        }

        @Test
        void aRecordingCutOffInTheMediaDataFails() {
            var whole = SampleFiles.mp4(60, 5000);

            assertFails("talk.mp4", Arrays.copyOf(whole, whole.length - 100), InvalidFileException.DAMAGED);
        }

        @Test
        void aRecordingCutOffBeforeTheMovieHeaderFails() {
            var whole = SampleFiles.mp4(60, 5000);

            assertFails("talk.mp4", Arrays.copyOf(whole, 30), InvalidFileException.DAMAGED);
        }

        @Test
        void aZipRenamedToMp4FailsWithTheFormatReason() throws IOException {
            assertFails("talk.mp4", SampleFiles.zip("a.txt"), InvalidFileException.WRONG_FORMAT);
        }

        @Test
        void textRenamedToMp4Fails() {
            assertFails("talk.mp4", "just words".getBytes(StandardCharsets.UTF_8), InvalidFileException.WRONG_FORMAT);
        }

        @Test
        void wavHasItsDuration() throws IOException {
            var found = inspect("note.wav", SampleFiles.wav(3));

            assertThat(found.durationMs()).isEqualTo(3000L);
        }

        @Test
        void aCutOffWavFails() {
            var whole = SampleFiles.wav(3);

            assertFails("note.wav", Arrays.copyOf(whole, whole.length - 10), InvalidFileException.DAMAGED);
        }

        @Test
        void webmHasItsDuration() throws IOException {
            var found = inspect("call.webm", SampleFiles.webm(12_500));

            assertThat(found.kind()).isEqualTo(MeetingFileKind.RECORDING);
            assertThat(found.durationMs()).isEqualTo(12_500L);
        }

        @Test
        void mp3HasItsDurationFromItsBitrate() throws IOException {
            var found = inspect("song.mp3", SampleFiles.mp3(10));

            assertThat(found.contentType()).isEqualTo("audio/mpeg");
            assertThat(found.durationMs()).isBetween(9_900L, 10_100L);
        }
    }

    @Nested
    class Materials {

        @Test
        void pdfHasItsPageCount() throws IOException {
            var found = inspect("agenda.pdf", SampleFiles.pdf(3));

            assertThat(found.kind()).isEqualTo(MeetingFileKind.MATERIAL);
            assertThat(found.contentType()).isEqualTo("application/pdf");
            assertThat(found.pageCount()).isEqualTo(3);
            assertThat(found.durationMs()).isNull();
        }

        @Test
        void aGarbledPdfFails() {
            assertFails(
                    "agenda.pdf",
                    ("%PDF-1.7\n" + "garbage".repeat(50)).getBytes(StandardCharsets.UTF_8),
                    InvalidFileException.DAMAGED);
        }

        @Test
        void aZipRenamedToPdfFails() throws IOException {
            assertFails("agenda.pdf", SampleFiles.zip("a.txt"), InvalidFileException.WRONG_FORMAT);
        }

        @Test
        void docxPptxAndXlsxAreToldApartByTheirEntries() throws IOException {
            assertThat(inspect("a.docx", SampleFiles.zip("[Content_Types].xml", "word/document.xml"))
                            .contentType())
                    .contains("wordprocessingml");
            assertThat(inspect("a.pptx", SampleFiles.zip("[Content_Types].xml", "ppt/presentation.xml"))
                            .contentType())
                    .contains("presentationml");
            assertThat(inspect("a.xlsx", SampleFiles.zip("[Content_Types].xml", "xl/workbook.xml"))
                            .contentType())
                    .contains("spreadsheetml");
        }

        @Test
        void aPlainZipRenamedToDocxFails() throws IOException {
            assertFails("a.docx", SampleFiles.zip("a.txt"), InvalidFileException.WRONG_FORMAT);
            assertFails(
                    "a.xlsx",
                    SampleFiles.zip("[Content_Types].xml", "word/document.xml"),
                    InvalidFileException.WRONG_FORMAT);
        }

        @Test
        void textAndMarkdownAreText() throws IOException {
            assertThat(inspect("notes.txt", "Hello".getBytes(StandardCharsets.UTF_8))
                            .kind())
                    .isEqualTo(MeetingFileKind.MATERIAL);
            assertThat(inspect("notes.md", "# Hello\n\n- one".getBytes(StandardCharsets.UTF_8))
                            .kind())
                    .isEqualTo(MeetingFileKind.MATERIAL);
        }

        @Test
        void textThatLooksLikeOtherFormatsIsStillText() throws IOException {
            for (var content : new String[] {
                "",
                "<html><body>notes</body></html>",
                "<?xml version=\"1.0\"?><a/>",
                "#!/bin/sh\necho hi\n",
                "{\"a\":1}"
            }) {
                assertThat(inspect("notes.txt", content.getBytes(StandardCharsets.UTF_8))
                                .contentType())
                        .isEqualTo("text/plain");
                assertThat(inspect("notes.md", content.getBytes(StandardCharsets.UTF_8))
                                .contentType())
                        .isEqualTo("text/markdown");
            }
        }

        @Test
        void aProgramRenamedToTxtFails() {
            assertFails(
                    "notes.txt",
                    new byte[] {'M', 'Z', 0, 0, 0, 3, 0, 0, 0, 4, 0, 0},
                    InvalidFileException.WRONG_FORMAT);
        }

        @Test
        void imagesAreChecked() throws IOException {
            assertThat(inspect("slide.png", SampleFiles.png()).contentType()).isEqualTo("image/png");
            assertFails("slide.jpg", SampleFiles.png(), InvalidFileException.WRONG_FORMAT);
        }
    }
}

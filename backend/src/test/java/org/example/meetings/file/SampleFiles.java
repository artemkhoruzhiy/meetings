package org.example.meetings.file;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;

/** Small, real files of each format, built in memory: there is no encoder or sample library in the build. */
final class SampleFiles {

    private SampleFiles() {}

    /** A valid MP4 layout: ftyp, moov with an mvhd of the given length, and some media data. */
    static byte[] mp4(long durationSeconds, int mediaBytes) {
        var mvhd = ByteBuffer.allocate(108);
        mvhd.putInt(108).put("mvhd".getBytes(StandardCharsets.US_ASCII));
        mvhd.putInt(0); // version and flags
        mvhd.putInt(0).putInt(0); // creation, modification
        mvhd.putInt(1000); // timescale
        mvhd.putInt((int) (durationSeconds * 1000));
        var moov = ByteBuffer.allocate(8 + 108);
        moov.putInt(8 + 108).put("moov".getBytes(StandardCharsets.US_ASCII)).put(mvhd.array());
        var ftyp = ByteBuffer.allocate(24);
        ftyp.putInt(24).put("ftyp".getBytes(StandardCharsets.US_ASCII));
        ftyp.put("isom".getBytes(StandardCharsets.US_ASCII)).putInt(512);
        ftyp.put("isom".getBytes(StandardCharsets.US_ASCII)).put("mp42".getBytes(StandardCharsets.US_ASCII));
        var mdat = ByteBuffer.allocate(8 + mediaBytes);
        mdat.putInt(8 + mediaBytes).put("mdat".getBytes(StandardCharsets.US_ASCII));
        return concat(ftyp.array(), moov.array(), mdat.array());
    }

    static byte[] wav(int seconds) {
        int sampleRate = 8000;
        int dataSize = seconds * sampleRate; // 8-bit mono
        var b = ByteBuffer.allocate(44 + dataSize).order(ByteOrder.LITTLE_ENDIAN);
        b.put("RIFF".getBytes(StandardCharsets.US_ASCII)).putInt(36 + dataSize);
        b.put("WAVE".getBytes(StandardCharsets.US_ASCII));
        b.put("fmt ".getBytes(StandardCharsets.US_ASCII)).putInt(16);
        b.putShort((short) 1)
                .putShort((short) 1)
                .putInt(sampleRate)
                .putInt(sampleRate)
                .putShort((short) 1);
        b.putShort((short) 8);
        b.put("data".getBytes(StandardCharsets.US_ASCII)).putInt(dataSize);
        return b.array();
    }

    /** EBML header, then a segment with an Info holding a duration in the default timecode scale (1 ms). */
    static byte[] webm(double durationMs) {
        var info = concat(
                element(new byte[] {0x2A, (byte) 0xD7, (byte) 0xB1}, new byte[] {0x0F, 0x42, 0x40}), // 1 000 000 ns
                element(
                        new byte[] {0x44, (byte) 0x89},
                        ByteBuffer.allocate(8).putDouble(durationMs).array()));
        var segment = element(
                new byte[] {0x18, 0x53, (byte) 0x80, 0x67},
                concat(element(new byte[] {0x15, 0x49, (byte) 0xA9, 0x66}, info)));
        var header = element(
                new byte[] {0x1A, 0x45, (byte) 0xDF, (byte) 0xA3},
                element(new byte[] {0x42, (byte) 0x82}, "webm".getBytes(StandardCharsets.US_ASCII)));
        return concat(header, segment);
    }

    private static byte[] element(byte[] id, byte[] content) {
        // An 8-byte size keeps this simple: 0x01 followed by 7 bytes.
        var size = ByteBuffer.allocate(8).putLong((1L << 56) | content.length).array();
        return concat(id, size, content);
    }

    /** An MPEG 1 layer III file of constant 128 kbit/s, 44.1 kHz, stereo: 1 second is 16000 bytes. */
    static byte[] mp3(int seconds) {
        int frameSize = 417;
        int frames = seconds * 16000 / frameSize;
        var out = new ByteArrayOutputStream();
        for (int i = 0; i < frames; i++) {
            var frame = new byte[frameSize];
            frame[0] = (byte) 0xFF;
            frame[1] = (byte) 0xFB;
            frame[2] = (byte) 0x90;
            frame[3] = 0x00;
            out.writeBytes(frame);
        }
        return out.toByteArray();
    }

    static byte[] pdf(int pages) throws IOException {
        try (var doc = new PDDocument();
                var out = new ByteArrayOutputStream()) {
            for (int i = 0; i < pages; i++) {
                doc.addPage(new PDPage());
            }
            doc.save(out);
            return out.toByteArray();
        }
    }

    static byte[] zip(String... entryNames) throws IOException {
        var out = new ByteArrayOutputStream();
        try (var zip = new ZipOutputStream(out)) {
            for (var name : entryNames) {
                zip.putNextEntry(new ZipEntry(name));
                zip.write("<x/>".getBytes(StandardCharsets.UTF_8));
                zip.closeEntry();
            }
        }
        return out.toByteArray();
    }

    static byte[] png() {
        return new byte[] {
            (byte) 0x89,
            'P',
            'N',
            'G',
            0x0D,
            0x0A,
            0x1A,
            0x0A,
            0,
            0,
            0,
            0x0D,
            'I',
            'H',
            'D',
            'R',
            0,
            0,
            0,
            1,
            0,
            0,
            0,
            1,
            8,
            6,
            0,
            0,
            0
        };
    }

    static byte[] concat(byte[]... parts) {
        var out = new ByteArrayOutputStream();
        for (var p : parts) {
            out.writeBytes(p);
        }
        return out.toByteArray();
    }
}

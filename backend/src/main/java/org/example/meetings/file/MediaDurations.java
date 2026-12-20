package org.example.meetings.file;

import java.io.EOFException;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;

/**
 * Reads the length of a recording from its headers, without decoding it. Only a few bytes of a file are read, however
 * big it is. Each method returns the duration in milliseconds, {@code null} if the file is fine but doesn't say how
 * long it is, and throws {@link InvalidFileException} if the structure is broken or cut short.
 */
final class MediaDurations {

    private MediaDurations() {}

    /** MP4, MOV and M4A: the {@code mvhd} box inside {@code moov}. A box that runs past the end means a cut file. */
    static Long isoBaseMedia(Path path) throws IOException {
        try (var f = new RandomAccessFile(path.toFile(), "r")) {
            long length = f.length();
            long pos = 0;
            Long duration = null;
            while (pos < length) {
                var box = readBox(f, pos, length);
                if (box.type == fourCc("moov")) {
                    duration = movieDuration(f, box.contentStart, pos + box.size);
                }
                pos += box.size;
            }
            if (duration == null) {
                // No moov box: for a recording that was cut off, it's usually the part at the end that is missing.
                throw new InvalidFileException(InvalidFileException.DAMAGED);
            }
            return duration < 0 ? null : duration;
        }
    }

    private record Box(int type, long size, long contentStart) {}

    private static Box readBox(RandomAccessFile f, long pos, long end) throws IOException {
        if (end - pos < 8) {
            throw new InvalidFileException(InvalidFileException.DAMAGED);
        }
        f.seek(pos);
        long size = f.readInt() & 0xFFFFFFFFL;
        int type = f.readInt();
        long header = 8;
        if (size == 1) {
            if (end - pos < 16) {
                throw new InvalidFileException(InvalidFileException.DAMAGED);
            }
            size = f.readLong();
            header = 16;
        } else if (size == 0) {
            size = end - pos;
        }
        if (size < header || size > end - pos) {
            throw new InvalidFileException(InvalidFileException.DAMAGED);
        }
        return new Box(type, size, pos + header);
    }

    /** @return the duration, or -1 if the header says it is unknown */
    private static long movieDuration(RandomAccessFile f, long start, long end) throws IOException {
        long pos = start;
        while (pos < end) {
            var box = readBox(f, pos, end);
            if (box.type == fourCc("mvhd")) {
                f.seek(box.contentStart);
                int version = f.readUnsignedByte();
                f.skipBytes(3);
                long timescale;
                long duration;
                if (version == 1) {
                    f.skipBytes(16);
                    timescale = f.readInt() & 0xFFFFFFFFL;
                    duration = f.readLong();
                } else {
                    f.skipBytes(8);
                    timescale = f.readInt() & 0xFFFFFFFFL;
                    duration = f.readInt() & 0xFFFFFFFFL;
                    if (duration == 0xFFFFFFFFL) {
                        return -1;
                    }
                }
                if (timescale == 0 || duration < 0) {
                    throw new InvalidFileException(InvalidFileException.DAMAGED);
                }
                return Math.round(duration * 1000.0 / timescale);
            }
            pos += box.size;
        }
        throw new InvalidFileException(InvalidFileException.DAMAGED);
    }

    private static int fourCc(String s) {
        var b = s.getBytes(StandardCharsets.US_ASCII);
        return (b[0] & 0xFF) << 24 | (b[1] & 0xFF) << 16 | (b[2] & 0xFF) << 8 | (b[3] & 0xFF);
    }

    /** WAV: size of the {@code data} chunk divided by the byte rate in {@code fmt }. */
    static Long wav(Path path) throws IOException {
        try (var f = new RandomAccessFile(path.toFile(), "r")) {
            long length = f.length();
            if (length < 12) {
                throw new InvalidFileException(InvalidFileException.DAMAGED);
            }
            f.seek(8);
            long pos = 12;
            long byteRate = -1;
            long dataSize = -1;
            while (pos + 8 <= length && (byteRate < 0 || dataSize < 0)) {
                f.seek(pos);
                var id = new byte[4];
                f.readFully(id);
                long size = Integer.reverseBytes(f.readInt()) & 0xFFFFFFFFL;
                long content = pos + 8;
                var name = new String(id, StandardCharsets.US_ASCII);
                if (name.equals("fmt ")) {
                    if (size < 16 || content + 16 > length) {
                        throw new InvalidFileException(InvalidFileException.DAMAGED);
                    }
                    f.seek(content + 8);
                    byteRate = Integer.reverseBytes(f.readInt()) & 0xFFFFFFFFL;
                } else if (name.equals("data")) {
                    if (size > length - content) {
                        // A writer that streams doesn't know the size yet and leaves 0 or all ones.
                        if (size != 0xFFFFFFFFL && size != 0) {
                            throw new InvalidFileException(InvalidFileException.DAMAGED);
                        }
                        size = length - content;
                    }
                    dataSize = size;
                } else if (size > length - content) {
                    throw new InvalidFileException(InvalidFileException.DAMAGED);
                }
                pos = content + size + (size & 1);
            }
            if (byteRate <= 0 || dataSize < 0) {
                throw new InvalidFileException(InvalidFileException.DAMAGED);
            }
            return Math.round(dataSize * 1000.0 / byteRate);
        }
    }

    private static final long EBML = 0x1A45DFA3L;
    private static final long SEGMENT = 0x18538067L;
    private static final long INFO = 0x1549A966L;
    private static final long CLUSTER = 0x1F43B675L;
    private static final long TIMECODE_SCALE = 0x2AD7B1L;
    private static final long DURATION = 0x4489L;

    /**
     * WebM: {@code Duration} times {@code TimecodeScale} from the segment's {@code Info}. A recorder that writes the
     * file while recording leaves the duration out, and the file is fine, so that gives {@code null}, not a failure.
     */
    static Long webm(Path path) throws IOException {
        try (var f = new RandomAccessFile(path.toFile(), "r")) {
            long length = f.length();
            try {
                var header = readElement(f);
                if (header.id != EBML) {
                    throw new InvalidFileException(InvalidFileException.WRONG_FORMAT);
                }
                long pos = header.contentStart + header.size;
                f.seek(pos);
                var segment = readElement(f);
                if (segment.id != SEGMENT) {
                    throw new InvalidFileException(InvalidFileException.DAMAGED);
                }
                long segmentEnd = segment.size < 0 ? length : Math.min(length, segment.contentStart + segment.size);
                pos = segment.contentStart;
                while (pos < segmentEnd) {
                    f.seek(pos);
                    var child = readElement(f);
                    if (child.id == INFO) {
                        long end = Math.min(segmentEnd, child.contentStart + Math.max(child.size, 0));
                        return infoDuration(f, child.contentStart, end);
                    }
                    if (child.id == CLUSTER || child.size < 0) {
                        return null; // the info always comes before the media data
                    }
                    pos = child.contentStart + child.size;
                }
                return null;
            } catch (EOFException e) {
                throw new InvalidFileException(InvalidFileException.DAMAGED);
            }
        }
    }

    private static Long infoDuration(RandomAccessFile f, long start, long end) throws IOException {
        long scale = 1_000_000;
        Double duration = null;
        long pos = start;
        while (pos < end) {
            f.seek(pos);
            var e = readElement(f);
            if (e.size < 0) {
                break;
            }
            if (e.id == TIMECODE_SCALE && e.size <= 8) {
                long v = 0;
                for (int i = 0; i < e.size; i++) {
                    v = v << 8 | f.readUnsignedByte();
                }
                scale = v;
            } else if (e.id == DURATION && (e.size == 4 || e.size == 8)) {
                duration = e.size == 4 ? (double) f.readFloat() : f.readDouble();
            }
            pos = e.contentStart + e.size;
        }
        if (duration == null || duration <= 0 || scale <= 0) {
            return null;
        }
        return Math.round(duration * scale / 1_000_000.0);
    }

    /** @param size {@code -1} when the element's size is "unknown" (all ones) */
    private record Element(long id, long size, long contentStart) {}

    private static Element readElement(RandomAccessFile f) throws IOException {
        int first = f.readUnsignedByte();
        int idLength = Integer.numberOfLeadingZeros(first) - 23;
        if (first == 0 || idLength > 4) {
            throw new InvalidFileException(InvalidFileException.DAMAGED);
        }
        long id = first;
        for (int i = 1; i < idLength; i++) {
            id = id << 8 | f.readUnsignedByte();
        }
        int sizeFirst = f.readUnsignedByte();
        if (sizeFirst == 0) {
            throw new InvalidFileException(InvalidFileException.DAMAGED);
        }
        int sizeLength = Integer.numberOfLeadingZeros(sizeFirst) - 23;
        long size = sizeFirst & ((1 << (8 - sizeLength)) - 1);
        for (int i = 1; i < sizeLength; i++) {
            size = size << 8 | f.readUnsignedByte();
        }
        if (size == (1L << (7 * sizeLength)) - 1) {
            size = -1;
        }
        return new Element(id, size, f.getFilePointer());
    }

    private static final int[] MPEG1_L3_KBPS = {0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320};
    private static final int[] MPEG2_L3_KBPS = {0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160};
    private static final int[][] SAMPLE_RATES = {{44100, 48000, 32000}, {22050, 24000, 16000}, {11025, 12000, 8000}};

    /**
     * MP3: the frame count of a Xing/Info header if there is one, otherwise the audio's size divided by the bitrate of
     * the first frame (exact for constant bitrate). Only layer III, which is what an MP3 file is.
     */
    static Long mp3(Path path) throws IOException {
        try (var f = new RandomAccessFile(path.toFile(), "r")) {
            long length = f.length();
            long pos = 0;
            if (length >= 10) {
                var tag = new byte[10];
                f.readFully(tag);
                if (tag[0] == 'I' && tag[1] == 'D' && tag[2] == '3') {
                    long size =
                            (tag[6] & 0x7FL) << 21 | (tag[7] & 0x7FL) << 14 | (tag[8] & 0x7FL) << 7 | (tag[9] & 0x7FL);
                    pos = 10 + size + ((tag[5] & 0x10) != 0 ? 10 : 0);
                }
            }
            long scanEnd = Math.min(length - 4, pos + 65536);
            for (; pos <= scanEnd; pos++) {
                f.seek(pos);
                int header = f.readInt();
                var duration = fromFrameHeader(f, header, pos, length);
                if (duration != null) {
                    return duration;
                }
            }
            throw new InvalidFileException(InvalidFileException.DAMAGED);
        }
    }

    /** @return the duration if {@code header} is a valid layer III frame header, otherwise {@code null} */
    private static Long fromFrameHeader(RandomAccessFile f, int header, long pos, long length) throws IOException {
        if ((header & 0xFFE00000) != 0xFFE00000) {
            return null;
        }
        int version = header >> 19 & 3; // 3 = MPEG 1, 2 = MPEG 2, 0 = MPEG 2.5
        int layer = header >> 17 & 3; // 1 = layer III
        int bitrateIndex = header >> 12 & 15;
        int rateIndex = header >> 10 & 3;
        if (version == 1 || layer != 1 || bitrateIndex == 0 || bitrateIndex == 15 || rateIndex == 3) {
            return null;
        }
        boolean mpeg1 = version == 3;
        int bitrate = (mpeg1 ? MPEG1_L3_KBPS : MPEG2_L3_KBPS)[bitrateIndex] * 1000;
        int sampleRate = SAMPLE_RATES[mpeg1 ? 0 : version == 2 ? 1 : 2][rateIndex];
        int samplesPerFrame = mpeg1 ? 1152 : 576;
        boolean mono = (header >> 6 & 3) == 3;
        int sideInfo = mpeg1 ? (mono ? 17 : 32) : (mono ? 9 : 17);
        long xing = pos + 4 + ((header >> 16 & 1) == 0 ? 2 : 0) + sideInfo;
        if (xing + 12 <= length) {
            f.seek(xing);
            var id = new byte[4];
            f.readFully(id);
            var name = new String(id, StandardCharsets.US_ASCII);
            if ((name.equals("Xing") || name.equals("Info")) && (f.readInt() & 1) != 0) {
                long frames = f.readInt() & 0xFFFFFFFFL;
                return Math.round(frames * samplesPerFrame * 1000.0 / sampleRate);
            }
        }
        return Math.round((length - pos) * 8 * 1000.0 / bitrate);
    }
}

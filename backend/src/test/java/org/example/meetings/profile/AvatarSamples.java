package org.example.meetings.profile;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.zip.CRC32;
import javax.imageio.ImageIO;

/** Images with four coloured quadrants, so a test can tell which way up one is, with EXIF data where asked for. */
final class AvatarSamples {

    /** Stands for the private data a photo carries. */
    static final String SECRET = "SecretCameraOwner";

    private AvatarSamples() {}

    /** Red top left, green top right, blue bottom left, white bottom right. */
    static BufferedImage quadrants(int width, int height) {
        var image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        var graphics = image.createGraphics();
        graphics.setColor(Color.RED);
        graphics.fillRect(0, 0, width / 2, height / 2);
        graphics.setColor(Color.GREEN);
        graphics.fillRect(width / 2, 0, width - width / 2, height / 2);
        graphics.setColor(Color.BLUE);
        graphics.fillRect(0, height / 2, width / 2, height - height / 2);
        graphics.setColor(Color.WHITE);
        graphics.fillRect(width / 2, height / 2, width - width / 2, height - height / 2);
        graphics.dispose();
        return image;
    }

    static byte[] encode(BufferedImage image, String format) {
        var out = new ByteArrayOutputStream();
        try {
            ImageIO.write(image, format, out);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return out.toByteArray();
    }

    /** A JPEG with an APP1 Exif segment right after the start marker. */
    static byte[] jpegWithExif(BufferedImage image, int orientation) {
        var jpeg = encode(image, "jpeg");
        var tiff = tiff(orientation);
        return ByteBuffer.allocate(jpeg.length + tiff.length + 10)
                .put(jpeg, 0, 2)
                .put(new byte[] {(byte) 0xFF, (byte) 0xE1})
                .putShort((short) (tiff.length + 8))
                .put("Exif\0\0".getBytes(StandardCharsets.US_ASCII))
                .put(tiff)
                .put(jpeg, 2, jpeg.length - 2)
                .array();
    }

    /** A PNG with an eXIf chunk after IHDR, which ends at byte 33. */
    static byte[] pngWithExif(BufferedImage image, int orientation) {
        var png = encode(image, "png");
        var tiff = tiff(orientation);
        var type = "eXIf".getBytes(StandardCharsets.US_ASCII);
        var crc = new CRC32();
        crc.update(type);
        crc.update(tiff);
        return ByteBuffer.allocate(png.length + tiff.length + 12)
                .put(png, 0, 33)
                .putInt(tiff.length)
                .put(type)
                .put(tiff)
                .putInt((int) crc.getValue())
                .put(png, 33, png.length - 33)
                .array();
    }

    /** A lossless WebP of the quadrants: ImageIO can't write the format. */
    static byte[] webp(int width, int height) {
        return riff(chunk("VP8L", vp8l(width, height)));
    }

    /** The extended WebP layout, whose canvas size is stated apart from the frame's. */
    static byte[] extendedWebp(int canvasWidth, int canvasHeight, byte[] frame, byte[] exif) {
        var header = ByteBuffer.allocate(10).order(ByteOrder.LITTLE_ENDIAN);
        header.putInt(exif == null ? 0 : 0x08);
        putInt24(header, canvasWidth - 1);
        putInt24(header, canvasHeight - 1);
        var out = new ByteArrayOutputStream();
        out.writeBytes(chunk("VP8X", header.array()));
        out.writeBytes(chunk("VP8L", frame));
        if (exif != null) {
            out.writeBytes(chunk("EXIF", exif));
        }
        return riff(out.toByteArray());
    }

    /**
     * A VP8L bitstream with no transforms, in which every channel has the two values 0 and 255, so each pixel is one
     * bit for green, red and blue.
     */
    static byte[] vp8l(int width, int height) {
        var bits = new Bits();
        bits.put(0x2F, 8);
        bits.put(width - 1, 14);
        bits.put(height - 1, 14);
        bits.put(0, 4); // no alpha, version 0
        bits.put(0, 3); // no transform, no colour cache, one group of prefix codes
        for (int channel = 0; channel < 3; channel++) {
            bits.put(1, 1); // simple code
            bits.put(1, 1); // of two symbols
            bits.put(1, 1); // the first in 8 bits
            bits.put(0, 8);
            bits.put(255, 8);
        }
        bits.put(1, 1); // alpha: simple code of the one symbol 255
        bits.put(0, 1);
        bits.put(1, 1);
        bits.put(255, 8);
        bits.put(1, 4); // distance: simple code of the one symbol 0
        var image = quadrants(width, height);
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                var color = new Color(image.getRGB(x, y));
                bits.put(color.getGreen() / 255, 1);
                bits.put(color.getRed() / 255, 1);
                bits.put(color.getBlue() / 255, 1);
            }
        }
        return bits.toByteArray();
    }

    /** A little-endian TIFF block: IFD0 with the camera make (the secret), the orientation and a GPS position. */
    static byte[] tiff(int orientation) {
        var make = (SECRET + "\0").getBytes(StandardCharsets.US_ASCII);
        var makeOffset = 8 + 2 + 3 * 12 + 4;
        var gpsSize = 2 + 4 * 12 + 4 + 6 * 8;
        return ByteBuffer.allocate(makeOffset + make.length + gpsSize)
                .order(ByteOrder.LITTLE_ENDIAN)
                .put((byte) 'I')
                .put((byte) 'I')
                .putShort((short) 42)
                .putInt(8)
                .putShort((short) 3)
                .putShort((short) 0x010F) // Make, ASCII
                .putShort((short) 2)
                .putInt(make.length)
                .putInt(makeOffset)
                .putShort((short) 0x0112) // Orientation, SHORT
                .putShort((short) 3)
                .putInt(1)
                .putInt(orientation)
                .putShort((short) 0x8825) // pointer to the GPS IFD, LONG
                .putShort((short) 4)
                .putInt(1)
                .putInt(makeOffset + make.length)
                .putInt(0)
                .put(make)
                .put(gps(makeOffset + make.length))
                .array();
    }

    /** The GPS IFD of a position at the given offset in the TIFF block. */
    private static byte[] gps(int offset) {
        var latitudeOffset = offset + 2 + 4 * 12 + 4;
        var longitudeOffset = latitudeOffset + 3 * 8;
        var gps = ByteBuffer.allocate(longitudeOffset + 3 * 8 - offset).order(ByteOrder.LITTLE_ENDIAN);
        gps.putShort((short) 4);
        putEntry(gps, 1, 2, 2, 'N'); // latitude reference; up to four bytes are stored in place of an offset
        putEntry(gps, 2, 5, 3, latitudeOffset); // degrees, minutes and seconds as RATIONALs
        putEntry(gps, 3, 2, 2, 'E'); // longitude reference
        putEntry(gps, 4, 5, 3, longitudeOffset);
        gps.putInt(0);
        for (int part : new int[] {53, 54, 0, 27, 34, 0}) {
            gps.putInt(part).putInt(1);
        }
        return gps.array();
    }

    private static void putEntry(ByteBuffer ifd, int tag, int type, int count, int value) {
        ifd.putShort((short) tag).putShort((short) type).putInt(count).putInt(value);
    }

    static byte[] riff(byte[] chunks) {
        return ByteBuffer.allocate(12 + chunks.length)
                .order(ByteOrder.LITTLE_ENDIAN)
                .put("RIFF".getBytes(StandardCharsets.US_ASCII))
                .putInt(4 + chunks.length)
                .put("WEBP".getBytes(StandardCharsets.US_ASCII))
                .put(chunks)
                .array();
    }

    /** Chunks are padded to an even length. */
    static byte[] chunk(String type, byte[] payload) {
        return ByteBuffer.allocate(8 + payload.length + payload.length % 2)
                .order(ByteOrder.LITTLE_ENDIAN)
                .put(type.getBytes(StandardCharsets.US_ASCII))
                .putInt(payload.length)
                .put(payload)
                .array();
    }

    private static void putInt24(ByteBuffer buffer, int value) {
        buffer.put((byte) value).put((byte) (value >> 8)).put((byte) (value >> 16));
    }

    /** Least significant bit first, as VP8L reads. */
    private static final class Bits {

        private final ByteArrayOutputStream out = new ByteArrayOutputStream();
        private int current;
        private int used;

        void put(int value, int count) {
            for (int i = 0; i < count; i++) {
                current |= ((value >> i) & 1) << used;
                if (++used == 8) {
                    out.write(current);
                    current = 0;
                    used = 0;
                }
            }
        }

        byte[] toByteArray() {
            if (used > 0) {
                out.write(current);
            }
            return out.toByteArray();
        }
    }
}

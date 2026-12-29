package org.example.meetings.profile;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.example.meetings.profile.AvatarSamples.SECRET;
import static org.example.meetings.profile.AvatarSamples.encode;
import static org.example.meetings.profile.AvatarSamples.quadrants;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.awt.image.IndexColorModel;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.zip.CRC32;
import java.util.zip.DeflaterOutputStream;
import javax.imageio.ImageIO;
import org.example.meetings.common.ContentTooLargeException;
import org.example.meetings.common.UnsupportedFileTypeException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.web.MockMultipartFile;

class AvatarImagesTest {

    private final AvatarImages images = new AvatarImages();

    @ParameterizedTest
    @ValueSource(strings = {"jpeg", "png"})
    void scalesALargeImageToFit512Pixels(String format) throws IOException {
        var result = reencode(encode(quadrants(2000, 1000), format));

        assertSize(result, 512, 256);
        assertCorners(result, "RGBW");
    }

    @Test
    void scalesALargeWebp() throws IOException {
        var result = reencode(AvatarSamples.webp(600, 1200));

        assertSize(result, 256, 512);
        assertCorners(result, "RGBW");
    }

    @Test
    void neverEnlargesAnImage() throws IOException {
        assertSize(reencode(encode(quadrants(40, 20), "png")), 40, 20);
    }

    @Test
    void keepsAtLeastOnePixelOfAVeryNarrowImage() throws IOException {
        assertSize(reencode(encode(quadrants(5000, 2), "png")), 512, 1);
    }

    /** The corners an upright viewer shows for each of the eight EXIF orientations. */
    @ParameterizedTest
    @CsvSource({"1,RGBW", "2,GRWB", "3,WBGR", "4,BWRG", "5,RBGW", "6,BRWG", "7,WGBR", "8,GWRB"})
    void appliesTheExifOrientation(int orientation, String corners) throws IOException {
        var result = reencode(AvatarSamples.jpegWithExif(quadrants(40, 20), orientation));

        assertSize(result, orientation > 4 ? 20 : 40, orientation > 4 ? 40 : 20);
        assertCorners(result, corners);
    }

    @Test
    void appliesTheOrientationOfAPng() throws IOException {
        var result = reencode(AvatarSamples.pngWithExif(quadrants(40, 20), 6));

        assertSize(result, 20, 40);
        assertCorners(result, "BRWG");
    }

    @Test
    void appliesTheOrientationOfAWebp() throws IOException {
        var content = AvatarSamples.extendedWebp(40, 20, AvatarSamples.vp8l(40, 20), AvatarSamples.tiff(6));

        var result = reencode(content);

        assertSize(result, 20, 40);
        assertCorners(result, "BRWG");
    }

    @Test
    void dropsAllMetadata() {
        for (var content : new byte[][] {
            AvatarSamples.jpegWithExif(quadrants(40, 20), 6),
            AvatarSamples.pngWithExif(quadrants(40, 20), 6),
            AvatarSamples.extendedWebp(40, 20, AvatarSamples.vp8l(40, 20), AvatarSamples.tiff(6))
        }) {
            assertThat(text(content)).contains(SECRET);

            assertThat(text(images.reencode(part(content)))).doesNotContain(SECRET, "Exif", "eXIf");
        }
    }

    @Test
    void storesAPngWhateverTheSourceWas() {
        assertThat(images.reencode(part(encode(quadrants(8, 8), "jpeg")))).startsWith(0x89, 'P', 'N', 'G');
    }

    @Test
    void keepsTransparency() throws IOException {
        var source = new BufferedImage(8, 8, BufferedImage.TYPE_INT_ARGB);

        var result = reencode(encode(source, "png"));

        assertThat(new Color(result.getRGB(4, 4), true).getAlpha()).isZero();
    }

    /** A palette keeps its transparency apart from the pixels, in a chunk of its own. */
    @Test
    void keepsTheTransparencyOfAPalette() throws IOException {
        var palette = new byte[] {0, (byte) 255};
        var colors = new IndexColorModel(8, 2, palette, palette, palette, 0);
        var source = new BufferedImage(8, 8, BufferedImage.TYPE_BYTE_INDEXED, colors);

        var result = reencode(encode(source, "png"));

        assertThat(new Color(result.getRGB(4, 4), true).getAlpha()).isZero();
    }

    @ParameterizedTest
    @ValueSource(strings = {"jpeg", "png"})
    void keepsTheShadeOfAGrayscaleImage(String format) throws IOException {
        var source = new BufferedImage(8, 8, BufferedImage.TYPE_BYTE_GRAY);
        for (int x = 0; x < 8; x++) {
            for (int y = 0; y < 8; y++) {
                source.getRaster().setSample(x, y, 0, 128);
            }
        }

        var result = reencode(encode(source, format));

        assertThat(new Color(result.getRGB(4, 4)).getRed()).isBetween(126, 130);
    }

    @Test
    void rejectsAGoodHeaderWithoutPixels() {
        var headerOnly = Arrays.copyOf(encode(quadrants(8, 8), "png"), 33);

        assertThatThrownBy(() -> images.reencode(part(headerOnly))).isInstanceOf(UnsupportedFileTypeException.class);
    }

    /** Compressed metadata chunks can inflate to gigabytes from a file within the size limit. */
    @ParameterizedTest
    @ValueSource(strings = {"zTXt", "iCCP", "iTXt"})
    void doesNotInflateCompressedPngMetadata(String type) throws IOException {
        var content = pngWithBomb(type, 200);
        var threads = (com.sun.management.ThreadMXBean) ManagementFactory.getThreadMXBean();
        var before = threads.getCurrentThreadAllocatedBytes();

        images.reencode(part(content));

        assertThat(threads.getCurrentThreadAllocatedBytes() - before).isLessThan(100 * 1024 * 1024);
    }

    /** A 1x1 PNG with a chunk after IHDR whose compressed text inflates to the given number of megabytes. */
    private static byte[] pngWithBomb(String type, int megabytes) throws IOException {
        var data = new ByteArrayOutputStream();
        // A keyword, then the compression method; iTXt adds a flag before it, and a language and keyword after.
        data.writeBytes(("iTXt".equals(type) ? "k\0\1\0\0\0" : "k\0\0").getBytes(StandardCharsets.US_ASCII));
        try (var zip = new DeflaterOutputStream(data)) {
            var megabyte = new byte[1024 * 1024];
            for (int i = 0; i < megabytes; i++) {
                zip.write(megabyte);
            }
        }
        var png = encode(quadrants(1, 1), "png");
        var name = type.getBytes(StandardCharsets.US_ASCII);
        var crc = new CRC32();
        crc.update(name);
        crc.update(data.toByteArray());
        return ByteBuffer.allocate(png.length + data.size() + 12)
                .put(png, 0, 33)
                .putInt(data.size())
                .put(name)
                .put(data.toByteArray())
                .putInt((int) crc.getValue())
                .put(png, 33, png.length - 33)
                .array();
    }

    /** A decoder holds whole rows, so one enormous side costs far more than the pixel count suggests. */
    @ParameterizedTest
    @CsvSource({"20000,1", "1,20000"})
    void rejectsAnImageWithOneEnormousSide(int width, int height) {
        var content = encode(quadrants(width, height), "png");

        assertThatThrownBy(() -> images.reencode(part(content))).isInstanceOf(ContentTooLargeException.class);
    }

    /** The canvas size is what a reader reports, but the frame is what gets decoded. */
    @Test
    void rejectsAWebpWhoseFrameIsFarLargerThanItsCanvas() {
        var frame = AvatarSamples.vp8l(8, 8);
        // Claim 16383x16383: the two 14-bit sizes follow the signature byte.
        frame[1] = (byte) 0xFE;
        frame[2] = (byte) 0xBF;
        frame[3] = (byte) 0xFF;
        frame[4] = 0x0F;
        var content = AvatarSamples.extendedWebp(1, 1, frame, null);

        assertThatThrownBy(() -> images.reencode(part(content))).isInstanceOf(ContentTooLargeException.class);
    }

    /** A lossy frame, and a frame inside an animation frame, each claiming 16383x16383 behind a 1x1 canvas. */
    @ParameterizedTest
    @ValueSource(
            strings = {
                "5650382010000000" + "0000009d012aff3fff3f000000000000",
                "414e4d4622000000" + "00000000000000000000000000000000" + "565038200a000000" + "0000009d012aff3fff3f"
            })
    void checksTheSizeOfEveryKindOfFrame(String chunk) {
        var canvas = HexFormat.of().parseHex("565038580a000000" + "00000000000000000000");
        var frame = HexFormat.of().parseHex(chunk);
        var chunks =
                ByteBuffer.allocate(canvas.length + frame.length).put(canvas).put(frame);

        assertThatThrownBy(() -> images.reencode(part(AvatarSamples.riff(chunks.array()))))
                .isInstanceOf(ContentTooLargeException.class);
    }

    /** Each animation frame header opens another level: walking them must not use up the stack. */
    @Test
    void survivesAWebpOfDeeplyNestedAnimationFrames() {
        var header = HexFormat.of().parseHex("414e4d46ffffff7f" + "00000000000000000000000000000000");
        var canvas = HexFormat.of().parseHex("565038580a000000" + "00000000000000000000");
        var chunks =
                ByteBuffer.allocate(canvas.length + header.length * 100_000).put(canvas);
        for (int i = 0; i < 100_000; i++) {
            chunks.put(header);
        }

        assertThatThrownBy(() -> images.reencode(part(AvatarSamples.riff(chunks.array()))))
                .isInstanceOf(UnsupportedFileTypeException.class);
    }

    private BufferedImage reencode(byte[] content) throws IOException {
        return ImageIO.read(new ByteArrayInputStream(images.reencode(part(content))));
    }

    private static MockMultipartFile part(byte[] content) {
        return new MockMultipartFile("file", "photo.jpg", "image/jpeg", content);
    }

    private static String text(byte[] content) {
        return new String(content, StandardCharsets.ISO_8859_1);
    }

    private static void assertSize(BufferedImage image, int width, int height) {
        assertThat(image.getWidth()).isEqualTo(width);
        assertThat(image.getHeight()).isEqualTo(height);
    }

    /** Samples the middle of each quadrant: top left, top right, bottom left, bottom right. */
    private static void assertCorners(BufferedImage image, String expected) {
        var actual = new StringBuilder();
        for (int row : new int[] {1, 3}) {
            for (int column : new int[] {1, 3}) {
                var color = new Color(image.getRGB(image.getWidth() * column / 4, image.getHeight() * row / 4));
                boolean red = color.getRed() > 128;
                boolean green = color.getGreen() > 128;
                boolean blue = color.getBlue() > 128;
                actual.append(red && green && blue ? 'W' : red ? 'R' : green ? 'G' : blue ? 'B' : '?');
            }
        }
        assertThat(actual).hasToString(expected);
    }
}

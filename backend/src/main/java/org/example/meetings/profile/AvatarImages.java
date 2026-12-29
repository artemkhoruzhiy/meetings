package org.example.meetings.profile;

import com.drew.imaging.ImageMetadataReader;
import com.drew.imaging.ImageProcessingException;
import com.drew.lang.ByteArrayReader;
import com.drew.metadata.Metadata;
import com.drew.metadata.exif.ExifDirectoryBase;
import com.drew.metadata.exif.ExifIFD0Directory;
import com.drew.metadata.exif.ExifReader;
import java.awt.RenderingHints;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Locale;
import java.util.Set;
import javax.imageio.ImageIO;
import javax.imageio.ImageReadParam;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import org.example.meetings.common.ContentTooLargeException;
import org.example.meetings.common.UnsupportedFileTypeException;
import org.springframework.stereotype.Component;
import org.springframework.util.unit.DataSize;
import org.springframework.web.multipart.MultipartFile;

/**
 * Turns an upload into the image that is stored as an avatar. The file name and the declared type are ignored: the
 * format and the dimensions come from the content, and the dimensions are checked before anything is decoded. The
 * result is a new PNG of the pixels alone, upright and at most 512x512, so none of the original's metadata survives.
 */
@Component
class AvatarImages {

    private static final DataSize MAX_SIZE = DataSize.ofMegabytes(5);

    /** A small file can declare a huge image, and decoding it takes memory per pixel. */
    private static final long MAX_PIXELS = 64_000_000;

    /** A decoder holds whole rows of the source, so a very long side is costly however few pixels there are. */
    private static final int MAX_SOURCE_SIDE = 16_384;

    /** The longer side of a stored avatar. */
    private static final int MAX_SIDE = 512;

    /** Format names as the ImageIO readers report them, lower-cased. */
    private static final Set<String> FORMATS = Set.of("jpeg", "png", "webp");

    private static final byte[] PNG_SIGNATURE = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'};

    static {
        // The first scan may have run with a class loader that can't see the WebP plugin inside the application jar.
        ImageIO.scanForPlugins();
    }

    byte[] reencode(MultipartFile upload) {
        if (upload.getSize() > MAX_SIZE.toBytes()) {
            throw new ContentTooLargeException("The file is too large. The limit is " + MAX_SIZE.toMegabytes() + " MB");
        }
        byte[] content;
        try {
            content = upload.getBytes();
        } catch (IOException e) {
            throw new UncheckedIOException("Could not read the upload", e);
        }
        var decoded = decode(content);
        return toPng(upright(scale(decoded), orientation(content)));
    }

    private BufferedImage decode(byte[] content) {
        try (var image = ImageIO.createImageInputStream(new ByteArrayInputStream(content))) {
            return decode(image, content);
        } catch (IOException | IllegalArgumentException | IndexOutOfBoundsException e) {
            // What a reader throws for content that is cut off or malformed.
            throw unsupported();
        }
    }

    private BufferedImage decode(ImageInputStream image, byte[] content) throws IOException {
        var readers = ImageIO.getImageReaders(image);
        if (!readers.hasNext()) {
            throw unsupported();
        }
        ImageReader reader = readers.next();
        try {
            var format = reader.getFormatName().toLowerCase(Locale.ROOT);
            if (!FORMATS.contains(format)) {
                throw unsupported();
            }
            // Ignoring metadata: compressed PNG chunks can inflate to far more than the pixels take.
            reader.setInput(image, true, true);
            int width = reader.getWidth(0);
            int height = reader.getHeight(0);
            checkPixels(width, height);
            if (format.equals("webp")) {
                checkWebpFrames(
                        ByteBuffer.wrap(content).order(ByteOrder.LITTLE_ENDIAN).position(12));
            }
            ImageReadParam param = reader.getDefaultReadParam();
            // Skips pixels that scaling would only average away, keeping at least twice the final resolution.
            int step = Math.max(1, Math.max(width, height) / (2 * MAX_SIDE));
            step = Math.min(step, Math.min(width, height));
            param.setSourceSubsampling(step, step, 0, 0);
            return reader.read(0, param);
        } finally {
            reader.dispose();
        }
    }

    private static void checkPixels(int width, int height) {
        if ((long) width * height > MAX_PIXELS) {
            throw new ContentTooLargeException(
                    "The image is too large. The limit is " + MAX_PIXELS / 1_000_000 + " megapixels");
        }
        if (Math.max(width, height) > MAX_SOURCE_SIDE) {
            throw new ContentTooLargeException(
                    "The image is too large. The limit is " + MAX_SOURCE_SIDE + " pixels on a side");
        }
    }

    /**
     * A WebP states its canvas size apart from the sizes of the frames on it, and a reader reports the canvas. The
     * decoder allocates for the frame, so each frame is held to the limit too. A file with no frame at all, which a
     * reader would hand back as a blank image, is refused.
     */
    private static void checkWebpFrames(ByteBuffer chunks) {
        boolean hasFrame = false;
        while (chunks.remaining() >= 8) {
            var type = new byte[4];
            chunks.get(type);
            long size = Integer.toUnsignedLong(chunks.getInt());
            int length = (int) Math.min(size, chunks.remaining());
            var payload = chunks.slice(chunks.position(), length).order(ByteOrder.LITTLE_ENDIAN);
            long skip = size + size % 2;
            switch (new String(type, StandardCharsets.US_ASCII)) {
                case "VP8L" -> {
                    int bits = payload.getInt(1);
                    checkPixels((bits & 0x3FFF) + 1, ((bits >>> 14) & 0x3FFF) + 1);
                    hasFrame = true;
                }
                case "VP8 " -> {
                    checkPixels(payload.getShort(6) & 0x3FFF, payload.getShort(8) & 0x3FFF);
                    hasFrame = true;
                }
                // An animation frame: a 16-byte header, then the chunks of the frame, which are walked next.
                case "ANMF" -> skip = 16;
                default -> {}
            }
            chunks.position((int) Math.min(chunks.position() + skip, chunks.limit()));
        }
        if (!hasFrame) {
            throw unsupported();
        }
    }

    /** Fits the image into a square of {@code MAX_SIDE}, halving first so that no detail aliases. */
    private static BufferedImage scale(BufferedImage source) {
        int longer = Math.max(source.getWidth(), source.getHeight());
        double factor = Math.min(1, (double) MAX_SIDE / longer);
        int width = Math.max(1, (int) Math.round(source.getWidth() * factor));
        int height = Math.max(1, (int) Math.round(source.getHeight() * factor));
        var image = source;
        while (image.getWidth() / 2 >= width && image.getHeight() / 2 >= height) {
            image = draw(image, image.getWidth() / 2, image.getHeight() / 2);
        }
        return draw(image, width, height);
    }

    private static BufferedImage draw(BufferedImage source, int width, int height) {
        var target = blank(source, width, height);
        var graphics = target.createGraphics();
        graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
        graphics.drawImage(source, 0, 0, width, height, null);
        graphics.dispose();
        return target;
    }

    private static BufferedImage blank(BufferedImage like, int width, int height) {
        var type = like.getColorModel().hasAlpha() ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB;
        return new BufferedImage(width, height, type);
    }

    /** The EXIF orientation, 1 to 8. An image that has none, or unreadable metadata, is taken as upright. */
    private static int orientation(byte[] content) {
        try {
            var metadata = isPng(content)
                    ? pngExif(content)
                    : ImageMetadataReader.readMetadata(new ByteArrayInputStream(content));
            var exif = metadata.getFirstDirectoryOfType(ExifIFD0Directory.class);
            var orientation = exif == null ? null : exif.getInteger(ExifDirectoryBase.TAG_ORIENTATION);
            return orientation == null ? 1 : orientation;
        } catch (ImageProcessingException | IOException | RuntimeException e) {
            return 1;
        }
    }

    private static boolean isPng(byte[] content) {
        return content.length >= PNG_SIGNATURE.length
                && Arrays.equals(content, 0, PNG_SIGNATURE.length, PNG_SIGNATURE, 0, PNG_SIGNATURE.length);
    }

    /**
     * The EXIF data of a PNG, from its uncompressed {@code eXIf} chunk alone. The metadata library would also inflate
     * every compressed text chunk, however large it turns out to be.
     */
    private static Metadata pngExif(byte[] content) {
        var metadata = new Metadata();
        var chunks = ByteBuffer.wrap(content).position(PNG_SIGNATURE.length);
        // A chunk is its length, its type, the data and a CRC.
        while (chunks.remaining() >= 8) {
            int length = chunks.getInt();
            var type = new byte[4];
            chunks.get(type);
            if (length < 0 || length > chunks.remaining()) {
                break;
            }
            if ("eXIf".equals(new String(type, StandardCharsets.US_ASCII))) {
                var data = Arrays.copyOfRange(content, chunks.position(), chunks.position() + length);
                new ExifReader().extract(new ByteArrayReader(data), metadata, 0);
                break;
            }
            chunks.position((int) Math.min(chunks.position() + length + 4L, chunks.limit()));
        }
        return metadata;
    }

    private static BufferedImage upright(BufferedImage source, int orientation) {
        int width = source.getWidth();
        int height = source.getHeight();
        var transform = switch (orientation) {
            case 2 -> new AffineTransform(-1, 0, 0, 1, width, 0);
            case 3 -> new AffineTransform(-1, 0, 0, -1, width, height);
            case 4 -> new AffineTransform(1, 0, 0, -1, 0, height);
            case 5 -> new AffineTransform(0, 1, 1, 0, 0, 0);
            case 6 -> new AffineTransform(0, 1, -1, 0, height, 0);
            case 7 -> new AffineTransform(0, -1, -1, 0, height, width);
            case 8 -> new AffineTransform(0, -1, 1, 0, 0, width);
            default -> null;
        };
        if (transform == null) {
            return source;
        }
        boolean turned = orientation >= 5;
        var target = blank(source, turned ? height : width, turned ? width : height);
        var graphics = target.createGraphics();
        graphics.drawImage(source, transform, null);
        graphics.dispose();
        return target;
    }

    private static byte[] toPng(BufferedImage image) {
        var out = new ByteArrayOutputStream();
        try {
            ImageIO.write(image, "png", out);
        } catch (IOException e) {
            throw new UncheckedIOException("Could not encode the avatar", e);
        }
        return out.toByteArray();
    }

    private static UnsupportedFileTypeException unsupported() {
        return new UnsupportedFileTypeException("Choose a JPEG, PNG or WebP image");
    }
}

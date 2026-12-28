package org.example.meetings.profile;

import java.io.IOException;
import java.util.Locale;
import java.util.Set;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import org.example.meetings.common.ContentTooLargeException;
import org.example.meetings.common.UnsupportedFileTypeException;
import org.springframework.stereotype.Component;
import org.springframework.util.unit.DataSize;
import org.springframework.web.multipart.MultipartFile;

/**
 * Decides whether an upload can be an avatar. The file name and the declared type are ignored: the format and the
 * dimensions come from the content, and only its header is read, so nothing is decoded here.
 */
@Component
class AvatarImages {

    private static final DataSize MAX_SIZE = DataSize.ofMegabytes(5);

    /** A small file can declare a huge image, and decoding it takes memory per pixel. */
    private static final long MAX_PIXELS = 64_000_000;

    /** Format names as the ImageIO readers report them, lower-cased. */
    private static final Set<String> FORMATS = Set.of("jpeg", "png", "webp");

    static {
        // The first scan may have run with a class loader that can't see the WebP plugin inside the application jar.
        ImageIO.scanForPlugins();
    }

    void check(MultipartFile upload) {
        if (upload.getSize() > MAX_SIZE.toBytes()) {
            throw new ContentTooLargeException("The file is too large. The limit is " + MAX_SIZE.toMegabytes() + " MB");
        }
        try (var content = upload.getInputStream();
                var image = ImageIO.createImageInputStream(content)) {
            checkHeader(image);
        } catch (IOException e) {
            // Also what a reader throws for a header that is cut off or malformed.
            throw unsupported();
        }
    }

    private void checkHeader(ImageInputStream image) throws IOException {
        var readers = ImageIO.getImageReaders(image);
        if (!readers.hasNext()) {
            throw unsupported();
        }
        ImageReader reader = readers.next();
        try {
            if (!FORMATS.contains(reader.getFormatName().toLowerCase(Locale.ROOT))) {
                throw unsupported();
            }
            reader.setInput(image);
            long pixels = (long) reader.getWidth(0) * reader.getHeight(0);
            if (pixels > MAX_PIXELS) {
                throw new ContentTooLargeException(
                        "The image is too large. The limit is " + MAX_PIXELS / 1_000_000 + " megapixels");
            }
        } finally {
            reader.dispose();
        }
    }

    private static UnsupportedFileTypeException unsupported() {
        return new UnsupportedFileTypeException("Choose a JPEG, PNG or WebP image");
    }
}

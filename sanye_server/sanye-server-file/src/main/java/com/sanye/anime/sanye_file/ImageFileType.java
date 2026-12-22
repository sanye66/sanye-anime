package com.sanye.anime.sanye_file;

import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamException;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;

final class ImageFileType {

    private static final String SVG_NAMESPACE = "http://www.w3.org/2000/svg";

    private ImageFileType() {
    }

    static boolean matches(byte[] bytes, String contentType) {
        return switch (contentType) {
            case "image/svg+xml" -> isSvg(bytes);
            case "image/webp" -> isWebp(bytes);
            case "image/jpeg" -> hasRasterHeader(bytes, "JPEG");
            case "image/png" -> hasRasterHeader(bytes, "PNG");
            case "image/gif" -> hasRasterHeader(bytes, "GIF");
            default -> false;
        };
    }

    private static boolean hasRasterHeader(byte[] bytes, String expectedFormat) {
        try (var input = new MemoryCacheImageInputStream(new ByteArrayInputStream(bytes))) {
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) {
                return false;
            }
            var reader = readers.next();
            try {
                if (!expectedFormat.equalsIgnoreCase(reader.getFormatName())) {
                    return false;
                }
                reader.setInput(input, true, true);
                return reader.getWidth(0) > 0 && reader.getHeight(0) > 0;
            } finally {
                reader.dispose();
            }
        } catch (IOException | RuntimeException ex) {
            return false;
        }
    }

    private static boolean isWebp(byte[] bytes) {
        if (bytes.length < 20 || !"RIFF".equals(tag(bytes, 0)) || !"WEBP".equals(tag(bytes, 8))) {
            return false;
        }
        ByteBuffer header = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);
        if (header.getInt(4) != bytes.length - 8) {
            return false;
        }
        int firstChunkSize = header.getInt(16);
        if (firstChunkSize < 0 || firstChunkSize > bytes.length - 20) {
            return false;
        }
        return switch (tag(bytes, 12)) {
            case "VP8 " -> firstChunkSize >= 10 && (bytes[20] & 1) == 0
                    && bytes[23] == (byte) 0x9d && bytes[24] == 1 && bytes[25] == 0x2a;
            case "VP8L" -> firstChunkSize >= 5 && bytes[20] == 0x2f;
            case "VP8X" -> firstChunkSize == 10 && bytes.length > 30;
            default -> false;
        };
    }

    private static String tag(byte[] bytes, int offset) {
        return new String(bytes, offset, 4, StandardCharsets.US_ASCII);
    }

    private static boolean isSvg(byte[] bytes) {
        XMLInputFactory factory = XMLInputFactory.newDefaultFactory();
        factory.setProperty(XMLInputFactory.SUPPORT_DTD, false);
        factory.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
        try {
            var xml = factory.createXMLStreamReader(new ByteArrayInputStream(bytes));
            try {
                boolean hasRoot = false;
                while (xml.hasNext()) {
                    int event = xml.next();
                    if (event == XMLStreamConstants.DTD) {
                        return false;
                    }
                    if (event == XMLStreamConstants.START_ELEMENT && !hasRoot) {
                        if (!"svg".equals(xml.getLocalName()) || !SVG_NAMESPACE.equals(xml.getNamespaceURI())) {
                            return false;
                        }
                        hasRoot = true;
                    }
                }
                return hasRoot;
            } finally {
                xml.close();
            }
        } catch (XMLStreamException ex) {
            return false;
        }
    }
}

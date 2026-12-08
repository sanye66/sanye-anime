package com.sanye.sanye_anime;

import java.net.URI;
import java.util.Locale;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;

final class DlnaProtocol {
    private DlnaProtocol() {}

    static String ssdpLocation(String response) throws IllegalArgumentException {
        if (response == null || response.length() > 8192 || !response.matches("(?s)^HTTP/1\\.[01] 200(?: .*)?$")) {
            throw new IllegalArgumentException("SSDP 响应无效");
        }
        for (String line : response.split("\\r?\\n")) {
            int colon = line.indexOf(':');
            if (colon <= 0 || !line.substring(0, colon).trim().equalsIgnoreCase("LOCATION")) continue;
            String value = line.substring(colon + 1).trim();
            URI uri = URI.create(value);
            if (!("http".equalsIgnoreCase(uri.getScheme()) || "https".equalsIgnoreCase(uri.getScheme()))
                    || uri.getHost() == null || uri.getUserInfo() != null || uri.getFragment() != null) {
                throw new IllegalArgumentException("SSDP 设备地址无效");
            }
            return uri.toString();
        }
        throw new IllegalArgumentException("SSDP 响应缺少设备地址");
    }

    static Renderer renderer(String location, String xml) throws IllegalArgumentException {
        if (xml == null || xml.length() > 256 * 1024) throw new IllegalArgumentException("设备描述过大");
        Document document = Jsoup.parse(xml, location, org.jsoup.parser.Parser.xmlParser());
        Element root = document.selectFirst("root");
        Element device = root == null ? null : root.selectFirst("device");
        if (device == null) throw new IllegalArgumentException("设备描述缺少 device");
        String type = text(device, "deviceType");
        String friendly = text(device, "friendlyName");
        String model = text(device, "modelName");
        String udn = text(device, "UDN");
        if (!type.toLowerCase(Locale.ROOT).contains("mediarenderer") || friendly.isBlank()) {
            throw new IllegalArgumentException("设备不是媒体渲染器");
        }
        Element av = null;
        for (Element service : device.select("serviceList > service")) {
            if (text(service, "serviceType").toLowerCase(Locale.ROOT).contains("avtransport")) {
                av = service; break;
            }
        }
        if (av == null) throw new IllegalArgumentException("设备未提供 AVTransport");
        String control = text(av, "controlURL");
        if (control.isBlank()) throw new IllegalArgumentException("设备缺少控制地址");
        URI base = URI.create(location);
        URI controlUri = base.resolve(control);
        if (controlUri.getHost() == null || controlUri.getUserInfo() != null
                || !controlUri.getHost().equalsIgnoreCase(base.getHost())) {
            throw new IllegalArgumentException("设备控制地址无效");
        }
        Element source = av.selectFirst("sourceProtocolInfo");
        return new Renderer(friendly, model.isBlank() ? friendly : model, udn, type,
                controlUri.toString(), source == null ? "" : source.text());
    }

    static String didl(String title, String url, String mimeType) {
        return "<DIDL-Lite xmlns=\"urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/\""
                + " xmlns:dc=\"http://purl.org/dc/elements/1.1/\""
                + " xmlns:upnp=\"urn:schemas-upnp-org:metadata-1-0/upnp/\">"
                + "<item id=\"sanye-video\" parentID=\"-1\" restricted=\"1\">"
                + "<dc:title>" + xml(title) + "</dc:title>"
                + "<upnp:class>object.item.videoItem</upnp:class>"
                + "<res protocolInfo=\"http-get:*:" + xml(mimeType) + ":*\">" + xml(url) + "</res>"
                + "</item></DIDL-Lite>";
    }

    static String envelope(String action, String arguments) {
        return "<?xml version=\"1.0\" encoding=\"utf-8\"?>"
                + "<s:Envelope xmlns:s=\"http://schemas.xmlsoap.org/soap/envelope/\""
                + " s:encodingStyle=\"http://schemas.xmlsoap.org/soap/encoding/\"><s:Body>"
                + "<u:" + action + " xmlns:u=\"urn:schemas-upnp-org:service:AVTransport:1\">"
                + arguments + "</u:" + action + "></s:Body></s:Envelope>";
    }

    private static String text(Element parent, String selector) {
        Element value = parent.selectFirst(selector);
        return value == null ? "" : value.text().trim();
    }

    static String xml(String value) {
        return value == null ? "" : value.replace("&", "&amp;").replace("<", "&lt;")
                .replace(">", "&gt;").replace("\"", "&quot;").replace("'", "&apos;");
    }

    record Renderer(String name, String model, String udn, String deviceType, String controlUrl,
                    String sourceProtocolInfo) {}
}

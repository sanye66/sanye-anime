package com.sanye.sanye_anime;

import org.junit.Test;
import static org.junit.Assert.*;

public class DlnaProtocolTest {
    @Test public void findsLocationAndMediaRendererControlEndpoint() {
        String ssdp = "HTTP/1.1 200 OK\r\nLOCATION: http://192.168.1.8:49152/device.xml\r\nST: MediaRenderer\r\n\r\n";
        assertEquals("http://192.168.1.8:49152/device.xml", DlnaProtocol.ssdpLocation(ssdp));
        String xml = "<root><device><deviceType>urn:schemas-upnp-org:device:MediaRenderer:1</deviceType>"
                + "<friendlyName>客厅电视</friendlyName><modelName>TV</modelName><UDN>uuid:one</UDN>"
                + "<serviceList><service><serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType>"
                + "<controlURL>/upnp/control/avtransport</controlURL></service></serviceList></device></root>";
        DlnaProtocol.Renderer renderer = DlnaProtocol.renderer("http://192.168.1.8:49152/device.xml", xml);
        assertEquals("客厅电视", renderer.name());
        assertEquals("http://192.168.1.8:49152/upnp/control/avtransport", renderer.controlUrl());
    }

    @Test public void escapesUntrustedMetadataInSoapAndDidl() {
        String didl = DlnaProtocol.didl("A & B <script>", "https://cdn.example/video.m3u8?a=1&b=2",
                "application/x-mpegURL");
        assertTrue(didl.contains("A &amp; B &lt;script&gt;"));
        assertFalse(didl.contains("<script>"));
        String soap = DlnaProtocol.envelope("SetAVTransportURI",
                "<InstanceID>0</InstanceID><CurrentURIMetaData>" + DlnaProtocol.xml(didl) + "</CurrentURIMetaData>");
        assertTrue(soap.contains("SetAVTransportURI"));
        assertTrue(soap.contains("&amp;amp;"));
    }

    @Test public void rejectsNonRendererAndUnsafeSsdpLocation() {
        assertThrows(IllegalArgumentException.class, () -> DlnaProtocol.ssdpLocation(
                "HTTP/1.1 200 OK\r\nLOCATION: file:///tmp/device.xml\r\n\r\n"));
        assertThrows(IllegalArgumentException.class, () -> DlnaProtocol.renderer(
                "http://192.168.1.8/device.xml",
                "<root><device><deviceType>urn:schemas-upnp-org:device:Basic:1</deviceType>"
                        + "<friendlyName>Router</friendlyName></device></root>"));
    }
}

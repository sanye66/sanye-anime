package com.sanye.sanye_anime;

import android.content.Context;
import android.net.wifi.WifiManager;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "SanyeDlna")
public class SanyeDlnaPlugin extends Plugin {
    private final ExecutorService worker = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "sanye-dlna");
        thread.setDaemon(true);
        return thread;
    });
    private final Map<String, DlnaProtocol.Renderer> devices = new ConcurrentHashMap<>();

    @PluginMethod
    public void discover(PluginCall call) {
        worker.execute(() -> {
            WifiManager.MulticastLock lock = null;
            try {
                WifiManager wifi = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wifi != null) {
                    lock = wifi.createMulticastLock("sanye_dlna_discovery");
                    lock.setReferenceCounted(false);
                    lock.acquire();
                }
                Map<String, DlnaProtocol.Renderer> found = scan();
                found.forEach((id, renderer) -> devices.put(id, renderer));
                JSArray values = new JSArray();
                for (var entry : found.entrySet()) values.put(new JSObject().put("id", entry.getKey())
                        .put("name", entry.getValue().name()).put("model", entry.getValue().model()));
                call.resolve(new JSObject().put("devices", values));
            } catch (Exception failure) {
                call.reject("未发现可用的 DLNA 媒体接收方，请确认与手机在同一 Wi-Fi", "E_DLNA_DISCOVERY", failure);
            } finally {
                if (lock != null && lock.isHeld()) lock.release();
            }
        });
    }

    @PluginMethod
    public void cast(PluginCall call) {
        worker.execute(() -> {
            try {
                DlnaProtocol.Renderer renderer = devices.get(call.getString("id", ""));
                if (renderer == null) throw new IOException("DLNA 设备已失效，请重新搜索");
                String url = call.getString("url", "");
                Media3PlaybackPolicy.networkUri(url);
                String mime = call.getString("mimeType", "");
                if (!Media3PlaybackPolicy.supportedMimeType(mime)) throw new IOException("接收方媒体格式无效");
                String title = call.getString("title", "sanye_anime").trim();
                if (title.isEmpty() || title.length() > 120) title = "sanye_anime";
                String metadata = DlnaProtocol.didl(title, url, mime);
                String arguments = "<InstanceID>0</InstanceID><CurrentURI>" + DlnaProtocol.xml(url)
                        + "</CurrentURI><CurrentURIMetaData>" + DlnaProtocol.xml(metadata) + "</CurrentURIMetaData>";
                soap(renderer.controlUrl(), "SetAVTransportURI", arguments);
                soap(renderer.controlUrl(), "Play", "<InstanceID>0</InstanceID><Speed>1</Speed>");
                call.resolve(new JSObject().put("accepted", true).put("device", renderer.name()));
            } catch (Exception failure) {
                call.reject(failure.getMessage() == null ? "投屏失败，请重新选择设备" : failure.getMessage(),
                        "E_DLNA_CAST", failure);
            }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        worker.execute(() -> {
            try {
                DlnaProtocol.Renderer renderer = devices.get(call.getString("id", ""));
                if (renderer == null) throw new IOException("DLNA 设备已失效");
                soap(renderer.controlUrl(), "Stop", "<InstanceID>0</InstanceID>");
                call.resolve();
            } catch (Exception failure) { call.reject("停止投屏失败", "E_DLNA_STOP", failure); }
        });
    }

    private Map<String, DlnaProtocol.Renderer> scan() throws IOException, InterruptedException {
        Map<String, DlnaProtocol.Renderer> found = new LinkedHashMap<>();
        String request = "M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\n"
                + "MAN: \"ssdp:discover\"\r\nMX: 2\r\n"
                + "ST: urn:schemas-upnp-org:device:MediaRenderer:1\r\n\r\n";
        byte[] packet = request.getBytes(StandardCharsets.US_ASCII);
        try (DatagramSocket socket = new DatagramSocket()) {
            socket.setSoTimeout(400);
            socket.send(new DatagramPacket(packet, packet.length, new InetSocketAddress("239.255.255.250", 1900)));
            long deadline = System.nanoTime() + 2_800_000_000L;
            while (System.nanoTime() < deadline && found.size() < 8) {
                byte[] buffer = new byte[8192];
                try {
                    DatagramPacket response = new DatagramPacket(buffer, buffer.length);
                    socket.receive(response);
                    String text = new String(buffer, 0, response.getLength(), StandardCharsets.US_ASCII);
                    String location = DlnaProtocol.ssdpLocation(text);
                    URI uri = URI.create(location);
                    InetAddress address = InetAddress.getByName(uri.getHost());
                    if (!address.isSiteLocalAddress() && !address.isLinkLocalAddress()) continue;
                    DlnaProtocol.Renderer renderer = DlnaProtocol.renderer(location, fetchDescription(location));
                    String id = identifier(renderer.udn() + "\n" + renderer.controlUrl());
                    if (found.putIfAbsent(id, renderer) != null) continue;
                } catch (IllegalArgumentException | IOException ignored) {
                    // 单个设备响应损坏或被其他服务占用，不中断其余设备发现。
                }
            }
        }
        return found;
    }

    private static String fetchDescription(String location) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) URI.create(location).toURL().openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(2500);
        connection.setReadTimeout(3000);
        connection.setRequestProperty("Accept", "application/xml,text/xml");
        connection.setRequestProperty("Accept-Encoding", "identity");
        try {
            int status = connection.getResponseCode();
            if (status != 200) throw new IOException("设备描述读取失败");
            if (connection.getContentLengthLong() > 256 * 1024) throw new IOException("设备描述过大");
            try (InputStream input = connection.getInputStream()) {
                ByteArrayOutputStream output = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                for (int count; (count = input.read(buffer)) != -1;) {
                    if (output.size() + count > 256 * 1024) throw new IOException("设备描述过大");
                    output.write(buffer, 0, count);
                }
                return new String(output.toByteArray(), StandardCharsets.UTF_8);
            }
        } finally { connection.disconnect(); }
    }

    private static void soap(String endpoint, String action, String arguments) throws IOException {
        byte[] body = DlnaProtocol.envelope(action, arguments).getBytes(StandardCharsets.UTF_8);
        HttpURLConnection connection = (HttpURLConnection) URI.create(endpoint).toURL().openConnection();
        connection.setRequestMethod("POST");
        connection.setConnectTimeout(3000);
        connection.setReadTimeout(5000);
        connection.setDoOutput(true);
        connection.setInstanceFollowRedirects(false);
        connection.setRequestProperty("Content-Type", "text/xml; charset=\"utf-8\"");
        connection.setRequestProperty("SOAPACTION", "\"urn:schemas-upnp-org:service:AVTransport:1#" + action + "\"");
        connection.setFixedLengthStreamingMode(body.length);
        try (OutputStream output = connection.getOutputStream()) { output.write(body); }
        int status = connection.getResponseCode();
        if (status < 200 || status >= 300) throw new IOException("接收方拒绝投屏控制");
        try (InputStream input = connection.getInputStream()) {
            byte[] buffer = new byte[4096];
            while (input.read(buffer) != -1) { /* Drain bounded control response. */ }
        } finally { connection.disconnect(); }
    }

    private static String identifier(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            StringBuilder result = new StringBuilder();
            for (int i = 0; i < 16; i++) result.append(String.format(Locale.ROOT, "%02x", digest[i] & 255));
            return result.toString();
        } catch (Exception impossible) { throw new IllegalStateException(impossible); }
    }

    @Override
    protected void handleOnDestroy() {
        worker.shutdownNow();
        devices.clear();
        super.handleOnDestroy();
    }
}

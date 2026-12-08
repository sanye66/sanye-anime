package com.sanye.sanye_anime;

import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.media.MediaFormat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.util.List;

/**
 * 仅报告系统声明的编解码能力。声明支持不等于真实片源可播，HDR/10bit 仍需设备验收。
 */
final class Media3CodecCapabilities {
    private record Probe(String label, String mime, String codec, int width, int height) {}

    private static final List<Probe> PROBES = List.of(
            new Probe("H.264 1080p60", MediaFormat.MIMETYPE_VIDEO_AVC, "avc1.640028", 1920, 1080),
            new Probe("HEVC 4K60", MediaFormat.MIMETYPE_VIDEO_HEVC, "hvc1.1.6.L120.90", 3840, 2160),
            new Probe("AV1 4K60", MediaFormat.MIMETYPE_VIDEO_AV1, "av01.0.08M.08", 3840, 2160));

    private Media3CodecCapabilities() {}

    static JSObject snapshot() {
        JSObject result = new JSObject();
        JSArray entries = new JSArray();
        MediaCodecInfo[] codecs;
        try {
            codecs = new MediaCodecList(MediaCodecList.REGULAR_CODECS).getCodecInfos();
        } catch (Throwable unavailable) {
            result.put("state", "unknown");
            result.put("reason", "系统编解码器列表不可用");
            result.put("entries", entries);
            return result;
        }
        for (Probe probe : PROBES) {
            JSObject item = new JSObject();
            item.put("label", probe.label());
            item.put("mimeType", probe.mime());
            item.put("resolution", probe.width() + "x" + probe.height());
            String decoder = findDecoder(codecs, probe);
            if (decoder == null) {
                item.put("state", "unsupported");
                item.put("reason", "系统未声明可用的硬件或软件解码器");
            } else {
                item.put("state", "declared");
                item.put("decoder", decoder);
                item.put("reason", "系统声明支持，仍需真实片源验证 HDR/10bit/热稳定");
            }
            item.put("hdrState", decoder == null ? "unsupported" : "unknown");
            item.put("tenBitState", decoder == null ? "unsupported" : "unknown");
            item.put("hdrReason", decoder == null ? "缺少解码器" : "系统列表不能单独确认真实 HDR 输出");
            item.put("tenBitReason", decoder == null ? "缺少解码器" : "系统列表不能单独确认真实 10bit 输出");
            entries.put(item);
        }
        result.put("state", "declared");
        result.put("entries", entries);
        return result;
    }

    private static String findDecoder(MediaCodecInfo[] codecs, Probe probe) {
        for (MediaCodecInfo codec : codecs) {
            if (codec.isEncoder()) continue;
            try {
                if (!codec.isSoftwareOnly() && codec.isHardwareAccelerated()) {
                    for (String type : codec.getSupportedTypes()) {
                        if (!type.equalsIgnoreCase(probe.mime())) continue;
                        MediaCodecInfo.VideoCapabilities video = codec.getCapabilitiesForType(type).getVideoCapabilities();
                        if (video != null && video.isSizeSupported(probe.width(), probe.height())) return codec.getName();
                    }
                }
            } catch (Throwable ignored) {
                // 单个厂商 codec 的能力查询异常不能污染整张矩阵。
            }
        }
        for (MediaCodecInfo codec : codecs) {
            if (codec.isEncoder()) continue;
            try {
                for (String type : codec.getSupportedTypes()) {
                    if (!type.equalsIgnoreCase(probe.mime())) continue;
                    MediaCodecInfo.VideoCapabilities video = codec.getCapabilitiesForType(type).getVideoCapabilities();
                    if (video != null && video.isSizeSupported(probe.width(), probe.height())) return codec.getName();
                }
            } catch (Throwable ignored) {
                // 同上，未知按该项继续探测。
            }
        }
        return null;
    }
}

package com.sanye.sanye_anime;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class Media3Subtitle {
    static final int MAX_BYTES = 2 * 1024 * 1024;
    static final int MAX_CUES = 10000;
    static final long MAX_TIME_MILLIS = 24 * 60 * 60 * 1000L;
    private static final Pattern TIMING = Pattern.compile("(?m)^(\\d{1,3}:\\d{2}:\\d{2}[,.]\\d{3}|\\d{2}:\\d{2}\\.\\d{3})\\s+-->\\s+(\\d{1,3}:\\d{2}:\\d{2}[,.]\\d{3}|\\d{2}:\\d{2}\\.\\d{3})([^\\r\\n]*)$");
    private static final Pattern ASS_TIME = Pattern.compile("^(\\d{1,3}):([0-5]\\d):([0-5]\\d)\\.(\\d{1,3})$");
    private static final Pattern ASS_DRAWING = Pattern.compile("(?is).*\\\\p[1-9].*");
    private static final List<String> ASS_DEFAULT_FIELDS = Arrays.asList(
            "layer", "start", "end", "style", "name", "marginl", "marginr", "marginv", "effect", "text");

    static String webVtt(String source, long offsetMillis) throws IOException {
        if (source.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > MAX_BYTES
                || offsetMillis < -600_000 || offsetMillis > 600_000) throw new IOException("字幕或偏移超出限制");
        String text = source.replace("\uFEFF", "").replace("\r\n", "\n").replace('\r', '\n');
        if (looksLikeAss(text)) return assToVtt(text, offsetMillis);
        boolean isVtt = text.startsWith("WEBVTT");
        if (!isVtt) text = text.replaceAll("(?m)^\\d+\\n(?=\\d{1,3}:\\d{2}:\\d{2}[,.])", "");
        Matcher matcher = TIMING.matcher(text);
        StringBuffer shifted = new StringBuffer();
        int cues = 0;
        while (matcher.find()) {
            long start = millis(matcher.group(1));
            long end = millis(matcher.group(2));
            if (end <= start || end > MAX_TIME_MILLIS) throw new IOException("字幕时间范围无效或超过 24 小时");
            long shiftedStart = Math.max(0, start + offsetMillis);
            long shiftedEnd = Math.max(shiftedStart + 1, end + offsetMillis);
            if (shiftedEnd > MAX_TIME_MILLIS) throw new IOException("字幕偏移后超过 24 小时");
            matcher.appendReplacement(shifted, Matcher.quoteReplacement(stamp(shiftedStart) + " --> " + stamp(shiftedEnd) + matcher.group(3)));
            cues++;
            if (cues > MAX_CUES) throw new IOException("字幕不得超过 10000 条");
        }
        if (cues == 0) throw new IOException("请选择 UTF-8 编码的 SRT 或 VTT 字幕");
        matcher.appendTail(shifted);
        Matcher arrows = Pattern.compile("(?m)^.*-->.*$").matcher(text);
        int timingLines = 0;
        while (arrows.find()) timingLines++;
        if (timingLines != cues) throw new IOException("字幕包含损坏的时间行");
        return (isVtt ? "" : "WEBVTT\n\n") + shifted;
    }

    private static boolean looksLikeAss(String text) {
        String normalized = text.trim().toLowerCase(Locale.ROOT);
        return normalized.startsWith("[script info]")
                || (normalized.contains("[events]") && normalized.contains("dialogue:"));
    }

    private static String assToVtt(String text, long offsetMillis) throws IOException {
        List<String> fields = null;
        List<String> cues = new ArrayList<>();
        boolean inEvents = false;
        for (String line : text.split("\n", -1)) {
            String trimmed = line.trim();
            if (trimmed.matches("^\\[.*]$")) {
                inEvents = "[events]".equalsIgnoreCase(trimmed);
                continue;
            }
            if (!inEvents) continue;
            if (trimmed.regionMatches(true, 0, "format:", 0, 7)) {
                fields = new ArrayList<>();
                for (String field : trimmed.substring(trimmed.indexOf(':') + 1).split(",", -1)) {
                    fields.add(field.trim().toLowerCase(Locale.ROOT));
                }
                continue;
            }
            if (!trimmed.regionMatches(true, 0, "dialogue:", 0, 9)) continue;
            List<String> activeFields = fields == null ? ASS_DEFAULT_FIELDS : fields;
            int startIndex = activeFields.indexOf("start");
            int endIndex = activeFields.indexOf("end");
            int textIndex = activeFields.indexOf("text");
            if (startIndex < 0 || endIndex < 0 || textIndex < 0) {
                throw new IOException("ASS 字幕缺少开始、结束或文本字段");
            }
            String[] values = trimmed.substring(trimmed.indexOf(':') + 1).split(",", -1);
            if (values.length < activeFields.size()) throw new IOException("ASS 字幕行字段不完整");
            long start = assMillis(values[startIndex]);
            long end = assMillis(values[endIndex]);
            if (end <= start || end > MAX_TIME_MILLIS) throw new IOException("ASS 字幕时间范围无效或超过 24 小时");
            String raw = textIndex == activeFields.size() - 1
                    ? String.join(",", Arrays.copyOfRange(values, textIndex, values.length))
                    : values[textIndex];
            String cue = assText(raw);
            if (cue.isEmpty()) continue;
            long shiftedStart = Math.max(0, start + offsetMillis);
            long shiftedEnd = Math.max(shiftedStart + 1, end + offsetMillis);
            if (shiftedEnd > MAX_TIME_MILLIS) throw new IOException("字幕偏移后超过 24 小时");
            cues.add(stamp(shiftedStart) + " --> " + stamp(shiftedEnd) + "\n" + cue);
            if (cues.size() > MAX_CUES) throw new IOException("字幕不得超过 10000 条");
        }
        if (cues.isEmpty()) throw new IOException("请选择 SRT、WebVTT、ASS 或 SSA 字幕");
        return "WEBVTT\n\n" + String.join("\n\n", cues);
    }

    private static String assText(String value) {
        if (ASS_DRAWING.matcher(value).matches()) return "";
        return value
                .replaceAll("\\{[^}]*}", "")
                .replaceAll("\\\\[Nn]", "\n")
                .replaceAll("\\\\h", " ")
                .replaceAll("<[^>]*>", "")
                .trim();
    }

    private static long assMillis(String value) throws IOException {
        Matcher matcher = ASS_TIME.matcher(value.trim());
        if (!matcher.matches()) throw new IOException("ASS 字幕时间无效");
        int fraction = Integer.parseInt(matcher.group(4));
        for (int digits = matcher.group(4).length(); digits < 3; digits++) fraction *= 10;
        long millis = ((Integer.parseInt(matcher.group(1)) * 60L + Integer.parseInt(matcher.group(2))) * 60L
                + Integer.parseInt(matcher.group(3))) * 1000L + fraction;
        if (millis > MAX_TIME_MILLIS) throw new IOException("ASS 字幕时间范围无效或超过 24 小时");
        return millis;
    }

    private static long millis(String value) throws IOException {
        String[] fields = value.replace(',', '.').split("[:.]");
        int hours = fields.length == 4 ? Integer.parseInt(fields[0]) : 0;
        int minutes = Integer.parseInt(fields[fields.length - 3]);
        int seconds = Integer.parseInt(fields[fields.length - 2]);
        if (minutes > 59 || seconds > 59) throw new IOException("字幕时间无效");
        return ((hours * 60L + minutes) * 60L + seconds) * 1000L + Integer.parseInt(fields[fields.length - 1]);
    }

    private static String stamp(long value) {
        return String.format(Locale.ROOT, "%02d:%02d:%02d.%03d", value / 3600000, value / 60000 % 60, value / 1000 % 60, value % 1000);
    }
}

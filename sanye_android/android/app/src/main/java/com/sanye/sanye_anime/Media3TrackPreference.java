package com.sanye.sanye_anime;

import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** Pure helpers for stable Media3 track labels, keys and language fallback. */
final class Media3TrackPreference {
    static final String OFF = "off";
    static final String LOCAL_SUBTITLE_ID = "sanye_local_subtitle";
    static final String LOCAL_SUBTITLE = key("", "导入字幕", LOCAL_SUBTITLE_ID);

    static String subtitleAfterInstall(String preference, boolean selectImported) {
        return selectImported ? LOCAL_SUBTITLE : preference;
    }

    private static final Map<String, String> LANGUAGES = new HashMap<>();
    static {
        LANGUAGES.put("zh", "中文");
        LANGUAGES.put("chi", "中文");
        LANGUAGES.put("zho", "中文");
        LANGUAGES.put("ja", "日语");
        LANGUAGES.put("jpn", "日语");
        LANGUAGES.put("en", "英语");
        LANGUAGES.put("eng", "英语");
        LANGUAGES.put("ko", "韩语");
        LANGUAGES.put("kor", "韩语");
        LANGUAGES.put("yue", "粤语");
        LANGUAGES.put("fr", "法语");
        LANGUAGES.put("fra", "法语");
        LANGUAGES.put("fre", "法语");
        LANGUAGES.put("de", "德语");
        LANGUAGES.put("deu", "德语");
        LANGUAGES.put("ger", "德语");
        LANGUAGES.put("es", "西班牙语");
        LANGUAGES.put("spa", "西班牙语");
        LANGUAGES.put("sp", "西班牙语");
        LANGUAGES.put("pt", "葡萄牙语");
        LANGUAGES.put("por", "葡萄牙语");
        LANGUAGES.put("ru", "俄语");
        LANGUAGES.put("rus", "俄语");
        LANGUAGES.put("it", "意大利语");
        LANGUAGES.put("ita", "意大利语");
        LANGUAGES.put("th", "泰语");
        LANGUAGES.put("tha", "泰语");
        LANGUAGES.put("id", "印度尼西亚语");
        LANGUAGES.put("ind", "印度尼西亚语");
        LANGUAGES.put("ms", "马来语");
        LANGUAGES.put("msa", "马来语");
        LANGUAGES.put("may", "马来语");
        LANGUAGES.put("vi", "越南语");
        LANGUAGES.put("vie", "越南语");
        LANGUAGES.put("ar", "阿拉伯语");
        LANGUAGES.put("ara", "阿拉伯语");
        LANGUAGES.put("hi", "印地语");
        LANGUAGES.put("hin", "印地语");
    }

    private Media3TrackPreference() {}

    static String languageLabel(String value) {
        String normalized = clean(value).toLowerCase(Locale.ROOT).replace('_', '-');
        if (normalized.isEmpty() || "und".equals(normalized)) return "";
        int dash = normalized.indexOf('-');
        String base = dash > 0 ? normalized.substring(0, dash) : normalized;
        String label = LANGUAGES.get(base);
        return label == null ? clean(value) : label;
    }

    static String key(String language, String label, String id) {
        return field(language).toLowerCase(Locale.ROOT) + "|"
                + field(label).toLowerCase(Locale.ROOT) + "|"
                + field(id).toLowerCase(Locale.ROOT);
    }

    static String scope(String title) {
        String value = clean(title).toLowerCase(Locale.ROOT);
        return value.length() <= 160 ? value : value.substring(0, 160);
    }

    static String displayLabel(String language, String label, int occurrence) {
        String translated = languageLabel(language);
        String name = clean(label);
        String base = !translated.isEmpty() && !name.isEmpty() && !name.contains(translated)
                ? translated + " · " + name
                : !translated.isEmpty() ? translated : !name.isEmpty() ? name : "轨道";
        return occurrence > 1 ? base + " " + occurrence : base;
    }

    static String uniqueKey(List<String> keys, String base) {
        int occurrence = 1;
        for (String key : keys) if (base.equals(key) || key.startsWith(base + "#")) occurrence++;
        return occurrence == 1 ? base : base + "#" + occurrence;
    }

    /** Returns the matching option index; -1 means no match. Empty means automatic selection. */
    static int choose(List<String> keys, String preference) {
        String wanted = clean(preference);
        if (wanted.isEmpty() || OFF.equals(wanted)) return -1;
        for (int index = 0; index < keys.size(); index++) {
            if (wanted.equals(keys.get(index))) return index;
        }
        int separator = wanted.indexOf('|');
        String language = separator > 0 ? wanted.substring(0, separator) : "";
        if (language.isEmpty()) return -1;
        for (int index = 0; index < keys.size(); index++) {
            if (keys.get(index).startsWith(language + "|")) return index;
        }
        return -1;
    }

    private static String clean(String value) {
        return value == null ? "" : value.trim().replace('\u0000', ' ');
    }

    private static String field(String value) {
        return clean(value).replace('|', '/');
    }
}

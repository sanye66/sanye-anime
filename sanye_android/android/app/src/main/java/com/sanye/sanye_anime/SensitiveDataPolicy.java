package com.sanye.sanye_anime;

import com.google.gson.JsonElement;
import java.io.UnsupportedEncodingException;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.regex.Pattern;

/** 个人备份和来源规则共用的敏感字段/URL 边界。 */
final class SensitiveDataPolicy {
    private static final Pattern SENSITIVE_KEY = Pattern.compile(
        "(?i)(^|[-_.])(authorization|cookie|set[-_]?cookie|token|access[-_]?token|refresh[-_]?token"
            + "|password|passwd|secret|api[-_]?key|session|signature|sig|credential)s?($|[-_.])");
    private static final Pattern HEADER_SECRET = Pattern.compile(
        "(?im)(^|\\n)\\s*(authorization|cookie|set-cookie|proxy-authorization)\\s*:");

    private SensitiveDataPolicy() {}

    static boolean containsSensitiveData(JsonElement value) {
        if (value == null) return false;
        if (value.isJsonObject()) {
            for (Map.Entry<String, JsonElement> entry : value.getAsJsonObject().entrySet()) {
                if (sensitiveKey(entry.getKey()) || containsSensitiveData(entry.getValue())) return true;
            }
            return false;
        }
        if (value.isJsonArray()) {
            for (JsonElement item : value.getAsJsonArray()) if (containsSensitiveData(item)) return true;
            return false;
        }
        if (!value.isJsonPrimitive() || !value.getAsJsonPrimitive().isString()) return false;
        String text = value.getAsString();
        return HEADER_SECRET.matcher(text).find() || unsafeUrl(text);
    }

    static boolean safeRecordUrl(String input) {
        if (!SanyeCatalogPlugin.validRecordUrl(input)) return false;
        try {
            URI uri = URI.create(input);
            if (uri.getRawFragment() != null) return false;
            return !unsafeQuery(uri.getRawQuery());
        } catch (IllegalArgumentException failure) {
            return false;
        }
    }

    private static boolean sensitiveKey(String key) {
        return SENSITIVE_KEY.matcher(key).find();
    }

    private static boolean unsafeUrl(String value) {
        String text = value.trim();
        if (!text.contains("://")) return false;
        try {
            URI uri = URI.create(text);
            return uri.getUserInfo() != null || uri.getRawFragment() != null || unsafeQuery(uri.getRawQuery());
        } catch (IllegalArgumentException failure) {
            return false;
        }
    }

    private static boolean unsafeQuery(String rawQuery) {
        if (rawQuery == null || rawQuery.isEmpty()) return false;
        for (String part : rawQuery.split("&")) {
            String rawKey = part.split("=", 2)[0];
            try {
                String key = URLDecoder.decode(rawKey, StandardCharsets.UTF_8.name());
                if (sensitiveKey(key)) return true;
            } catch (IllegalArgumentException | UnsupportedEncodingException failure) {
                return true;
            }
        }
        return false;
    }
}

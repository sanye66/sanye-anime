package com.sanye.sanye_anime;

import com.google.gson.*;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/** 提醒持久化状态的纯函数层；平台调度只消费唯一的有效条目。 */
final class SanyeReminderState {
    private SanyeReminderState() {}

    static JsonObject find(JsonArray items, String id) {
        if (items == null || id == null) return null;
        for (JsonElement value : items) {
            if (value.isJsonObject() && id.equals(text(value.getAsJsonObject(), "id"))) {
                return value.getAsJsonObject();
            }
        }
        return null;
    }

    static JsonObject findCurrent(JsonArray items, String id, long triggerAt) {
        JsonObject item = find(items, id);
        return item != null && number(item, "triggerAt", 0) == triggerAt ? item : null;
    }

    static JsonArray normalize(JsonArray items, long now) {
        Map<String, JsonObject> unique = new LinkedHashMap<>();
        if (items != null) {
            for (JsonElement value : items) {
                JsonObject item = sanitized(value.isJsonObject() ? value.getAsJsonObject() : null, now);
                if (item != null) {
                    // 同一标识以最后一条为准，避免旧文件中的重复条目产生多次通知。
                    unique.remove(text(item, "id"));
                    unique.put(text(item, "id"), item);
                }
            }
        }
        Set<Integer> codes = new HashSet<>();
        JsonArray result = new JsonArray();
        for (JsonObject item : unique.values()) {
            String id = text(item, "id");
            int code = numberInt(item, "requestCode", 0);
            if (code <= 0 || codes.contains(code)) code = allocate(id, codes);
            codes.add(code);
            item.addProperty("requestCode", code);
            result.add(item);
        }
        return result;
    }

    static JsonArray withScheduled(JsonArray items, String id, String title, String body, long triggerAt, long now) {
        if (triggerAt <= now) throw new IllegalArgumentException("提醒时间必须晚于当前时间");
        // 已到计划时间的闹钟仍可能等待系统派发，登记另一条提醒时不能提前删除。
        JsonArray normalized = normalize(items, 0);
        JsonObject previous = find(normalized, id);
        JsonArray next = without(normalized, id);
        Set<Integer> codes = new HashSet<>();
        for (JsonElement value : next) codes.add(numberInt(value.getAsJsonObject(), "requestCode", 0));
        int saved = previous == null ? 0 : numberInt(previous, "requestCode", 0);
        int requestCode = saved > 0 && !codes.contains(saved) ? saved : allocate(id, codes);
        JsonObject item = new JsonObject();
        item.addProperty("id", id);
        item.addProperty("title", title);
        item.addProperty("body", body);
        item.addProperty("triggerAt", triggerAt);
        item.addProperty("requestCode", requestCode);
        next.add(item);
        return next;
    }

    static JsonArray without(JsonArray items, String id) {
        JsonArray next = new JsonArray();
        if (items == null) return next;
        for (JsonElement value : items) {
            if (!value.isJsonObject() || !id.equals(text(value.getAsJsonObject(), "id"))) next.add(value);
        }
        return next;
    }

    private static JsonObject sanitized(JsonObject raw, long now) {
        if (raw == null) return null;
        String id = text(raw, "id").trim();
        String title = text(raw, "title").trim();
        String body = text(raw, "body");
        long triggerAt = number(raw, "triggerAt", 0);
        if (id.isEmpty() || id.length() > 240 || title.isEmpty() || title.length() > 120
                || body.length() > 240 || triggerAt <= now) return null;
        JsonObject item = new JsonObject();
        item.addProperty("id", id);
        item.addProperty("title", title);
        item.addProperty("body", body);
        item.addProperty("triggerAt", triggerAt);
        int requestCode = numberInt(raw, "requestCode", 0);
        if (requestCode > 0) item.addProperty("requestCode", requestCode);
        return item;
    }

    static int allocate(String id, Set<Integer> used) {
        int base = id == null ? 0 : id.hashCode();
        int candidate = base == Integer.MIN_VALUE ? 1 : Math.abs(base);
        if (candidate == 0) candidate = 1;
        while (used.contains(candidate)) {
            candidate = candidate == Integer.MAX_VALUE ? 1 : candidate + 1;
        }
        return candidate;
    }

    private static String text(JsonObject object, String key) {
        JsonElement value = object.get(key);
        return value == null || value.isJsonNull() || !value.isJsonPrimitive() ? "" : value.getAsString();
    }

    private static long number(JsonObject object, String key, long fallback) {
        try {
            JsonElement value = object.get(key);
            return value != null && value.isJsonPrimitive() && value.getAsJsonPrimitive().isNumber()
                    ? value.getAsLong() : fallback;
        } catch (RuntimeException invalid) {
            return fallback;
        }
    }

    private static int numberInt(JsonObject object, String key, int fallback) {
        long value = number(object, key, fallback);
        return value >= 0 && value <= Integer.MAX_VALUE ? (int) value : fallback;
    }
}

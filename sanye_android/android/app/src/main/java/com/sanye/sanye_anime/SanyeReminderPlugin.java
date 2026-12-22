package com.sanye.sanye_anime;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

@CapacitorPlugin(name = "SanyeReminder", permissions = {
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
})
public class SanyeReminderPlugin extends Plugin {
    @PluginMethod public void capabilities(PluginCall call) {
        call.resolve(new JSObject().put("supported", true)
                .put("permission", getPermissionState("notifications").toString()));
    }

    @PluginMethod public void requestPermission(PluginCall call) {
        if (getPermissionState("notifications") == PermissionState.GRANTED) {
            call.resolve(new JSObject().put("granted", true));
            return;
        }
        requestPermissionForAlias("notifications", call, "permissionCallback");
    }

    @PermissionCallback private void permissionCallback(PluginCall call) {
        call.resolve(new JSObject().put("granted", getPermissionState("notifications") == PermissionState.GRANTED));
    }

    @PluginMethod public void schedule(PluginCall call) {
        try {
            String id = call.getString("id", "").trim();
            String title = call.getString("title", "").trim();
            String body = call.getString("body", "").trim();
            long now = System.currentTimeMillis();
            long triggerAt = reminderTimestamp(call.getData().opt("triggerAt"));
            if (!validReminder(id, title, body, triggerAt, now)) throw new IllegalArgumentException("提醒参数或时间无效");
            SharedPreferences preferences = getContext().getSharedPreferences(SanyeReminderReceiver.PREFS, Context.MODE_PRIVATE);
            String previous = preferences.getString(SanyeReminderReceiver.ITEMS, "[]");
            JsonArray next = SanyeReminderState.withScheduled(
                    JsonParser.parseString(previous).getAsJsonArray(), id, title, body, triggerAt, now);
            if (!preferences.edit().putString(SanyeReminderReceiver.ITEMS, next.toString()).commit()) {
                throw new IllegalStateException("提醒保存失败");
            }
            int requestCode = SanyeReminderState.find(next, id).get("requestCode").getAsInt();
            try {
                SanyeReminderReceiver.schedule(getContext(), id, title, body, triggerAt, requestCode);
            } catch (Exception scheduling) {
                if (previous == null) preferences.edit().remove(SanyeReminderReceiver.ITEMS).commit();
                else preferences.edit().putString(SanyeReminderReceiver.ITEMS, previous).commit();
                throw scheduling;
            }
            call.resolve(new JSObject().put("accepted", true));
        } catch (Exception failure) {
            call.reject(failure.getMessage() == null ? "提醒保存失败" : failure.getMessage(), "E_REMINDER", failure);
        }
    }

    @PluginMethod public void cancel(PluginCall call) {
        try {
            String id = call.getString("id", "").trim();
            if (id.isEmpty() || id.length() > 240) throw new IllegalArgumentException("提醒标识无效");
            SharedPreferences preferences = getContext().getSharedPreferences(SanyeReminderReceiver.PREFS, Context.MODE_PRIVATE);
            JsonArray current = JsonParser.parseString(
                    preferences.getString(SanyeReminderReceiver.ITEMS, "[]")).getAsJsonArray();
            JsonObject existing = SanyeReminderState.find(current, id);
            if (existing != null) {
                JsonArray next = SanyeReminderState.without(current, id);
                if (!preferences.edit().putString(SanyeReminderReceiver.ITEMS, next.toString()).commit()) {
                    throw new IllegalStateException("提醒取消失败");
                }
                SanyeReminderReceiver.cancel(getContext(),
                        existing.has("requestCode") ? existing.get("requestCode").getAsInt() : 0);
            }
            call.resolve();
        } catch (Exception failure) { call.reject(failure.getMessage(), "E_REMINDER", failure); }
    }

    static long reminderTimestamp(Object value) {
        if (!(value instanceof Number number)) return 0;
        double milliseconds = number.doubleValue();
        if (!Double.isFinite(milliseconds) || milliseconds != Math.rint(milliseconds)) return 0;
        return number.longValue();
    }

    static boolean validReminder(String id, String title, String body, long triggerAt, long now) {
        return id != null && !id.isEmpty() && id.length() <= 240
                && title != null && !title.isEmpty() && title.length() <= 120
                && body != null && body.length() <= 240
                && triggerAt >= now + 30_000 && triggerAt <= now + 370L * 24 * 60 * 60 * 1000;
    }
}

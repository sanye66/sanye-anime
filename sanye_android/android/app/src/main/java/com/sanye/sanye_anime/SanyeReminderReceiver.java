package com.sanye.sanye_anime;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.util.Log;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

public final class SanyeReminderReceiver extends BroadcastReceiver {
    static final String PREFS = "sanye_reminders";
    static final String ITEMS = "items.v1";
    static final String CHANNEL = "sanye_schedule";
    static final String ACTION = "com.sanye.sanye_anime.REMINDER";

    @Override public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        Log.d("SanyeReminder", "收到提醒广播 action=" + action);
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            reschedule(context);
            return;
        }
        if (!ACTION.equals(action)) return;
        String id = intent.getStringExtra("id");
        long triggerAt = intent.getLongExtra("triggerAt", 0);
        SharedPreferences preferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JsonObject current;
        try {
            current = SanyeReminderState.findCurrent(
                    JsonParser.parseString(preferences.getString(ITEMS, "[]")).getAsJsonArray(), id, triggerAt);
        } catch (Exception invalid) {
            return;
        }
        // 取消或改期后仍可能在途的旧广播只能重排当前条目，不能弹出旧通知。
        if (current == null) return;
        long now = System.currentTimeMillis();
        if (triggerAt > now + 5_000) {
            schedule(context, id, text(current, "title"), text(current, "body"),
                    triggerAt, integer(current, "requestCode"));
            return;
        }
        try {
            JsonArray remaining = SanyeReminderState.without(
                    JsonParser.parseString(preferences.getString(ITEMS, "[]")).getAsJsonArray(), id);
            preferences.edit().putString(ITEMS, remaining.toString()).commit();
        } catch (Exception ignored) {
            // 已过期的持久化数据会在下次重排时清理，不应阻断唯一一次本次通知。
        }
        String title = text(current, "title");
        String body = text(current, "body");
        if (title == null || title.isBlank()) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(CHANNEL, "追番提醒", NotificationManager.IMPORTANCE_DEFAULT));
        if (android.os.Build.VERSION.SDK_INT >= 33
                && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        PendingIntent open = launch == null ? null : PendingIntent.getActivity(context, 0, launch,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder = new Notification.Builder(context, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(title)
                .setContentText(body == null ? "来自三叶动漫的本机追番提醒" : body)
                .setAutoCancel(true);
        if (open != null) builder.setContentIntent(open);
        manager.notify(integer(current, "requestCode"), builder.build());
    }

    static int reschedule(Context context) {
        SharedPreferences preferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JsonArray items;
        try {
            items = SanyeReminderState.normalize(
                    JsonParser.parseString(preferences.getString(ITEMS, "[]")).getAsJsonArray(),
                    System.currentTimeMillis());
            preferences.edit().putString(ITEMS, items.toString()).commit();
            Log.d("SanyeReminder", "准备重新登记提醒 count=" + items.size());
        } catch (Exception invalid) {
            preferences.edit().remove(ITEMS).apply();
            return 0;
        }
        int scheduled = 0;
        for (com.google.gson.JsonElement value : items) {
            try {
                JsonObject item = value.getAsJsonObject();
                long triggerAt = number(item, "triggerAt");
                if (triggerAt > System.currentTimeMillis()) {
                    schedule(context, text(item, "id"), text(item, "title"), text(item, "body"),
                            triggerAt, integer(item, "requestCode"));
                    scheduled++;
                }
            } catch (Exception failure) {
                // 单条平台调度失败不删除其他有效提醒。
                Log.w("SanyeReminder", "重新登记提醒失败", failure);
            }
        }
        return scheduled;
    }

    static void schedule(Context context, String id, String title, String body, long triggerAt, int requestCode) {
        Intent intent = new Intent(context, SanyeReminderReceiver.class).setAction(ACTION)
                .putExtra("id", id).putExtra("title", title).putExtra("body", body).putExtra("triggerAt", triggerAt);
        PendingIntent pending = PendingIntent.getBroadcast(context, requestCode, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending);
        Log.d("SanyeReminder", "提醒已登记 id=" + id + " requestCode=" + requestCode + " triggerAt=" + triggerAt);
    }

    static void cancel(Context context, int requestCode) {
        Intent intent = new Intent(context, SanyeReminderReceiver.class).setAction(ACTION);
        PendingIntent pending = PendingIntent.getBroadcast(context, requestCode, intent,
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
        if (pending == null) return;
        context.getSystemService(AlarmManager.class).cancel(pending);
        pending.cancel();
        context.getSystemService(NotificationManager.class).cancel(requestCode);
    }

    private static String text(JsonObject item, String key) {
        com.google.gson.JsonElement value = item.get(key);
        return value == null || value.isJsonNull() || !value.isJsonPrimitive() ? "" : value.getAsString();
    }

    private static long number(JsonObject item, String key) {
        com.google.gson.JsonElement value = item.get(key);
        return value == null || value.isJsonNull() || !value.isJsonPrimitive() ? 0 : value.getAsLong();
    }

    private static int integer(JsonObject item, String key) {
        long value = number(item, key);
        return value >= 0 && value <= Integer.MAX_VALUE ? (int) value : 0;
    }
}

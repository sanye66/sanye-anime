package com.sanye.sanye_anime;

import android.Manifest;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

/** 在模拟器/真机上验证 AlarmManager 广播、重启/时区重排与取消后的旧回调。 */
@RunWith(AndroidJUnit4.class)
public class SanyeReminderInstrumentedTest {
    private Context context;
    private NotificationManager notifications;
    private SharedPreferences preferences;

    @Before public void prepare() {
        context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        notifications = context.getSystemService(NotificationManager.class);
        preferences = context.getSharedPreferences(SanyeReminderReceiver.PREFS, Context.MODE_PRIVATE);
        clear();
        if (Build.VERSION.SDK_INT >= 33
                && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            InstrumentationRegistry.getInstrumentation().getUiAutomation()
                    .grantRuntimePermission(context.getPackageName(), Manifest.permission.POST_NOTIFICATIONS);
        }
    }

    @After public void cleanup() {
        clear();
    }

    @Test public void alarmTriggersAndBootOrTimezoneChangeRearmsFutureReminder() throws Exception {
        int direct = seedAndSchedule("direct", System.currentTimeMillis() + 2_000, false);
        assertTrue("AlarmManager 未在预算内触发", awaitNotification(direct, 10_000));
        notifications.cancel(direct);
        assertTrue("触发后应消费当前持久化条目",
                SanyeReminderState.find(readItems(), "direct") == null);

        long bootAt = System.currentTimeMillis() + 60_000;
        int boot = seedAndSchedule("boot", bootAt, true);
        systemAction(Intent.ACTION_BOOT_COMPLETED);
        assertTrue("重启恢复未调用平台调度：" + readItems(), hasPending(boot));
        SanyeReminderReceiver.cancel(context, boot);

        long timezoneAt = System.currentTimeMillis() + 120_000;
        int timezone = seedAndSchedule("timezone", timezoneAt, true);
        systemAction(Intent.ACTION_TIMEZONE_CHANGED);
        assertTrue("时区变化后未重新登记未来提醒：" + readItems(), hasPending(timezone));
        SanyeReminderReceiver.cancel(context, timezone);
    }

    @Test public void cancelledOrReplacedCallbackCannotPostStaleNotification() throws Exception {
        long now = System.currentTimeMillis();
        int cancelledCode = seedAndSchedule("cancelled", now + 3_000, true);
        SharedPreferences.Editor editor = preferences.edit();
        editor.putString(SanyeReminderReceiver.ITEMS,
                SanyeReminderState.without(readItems(), "cancelled").toString());
        assertTrue(editor.commit());
        SanyeReminderReceiver.cancel(context, cancelledCode);
        broadcast("cancelled", now + 3_000, cancelledCode);
        Thread.sleep(1_000);
        assertEquals("取消后的旧广播不得发通知", 0, activeCount(cancelledCode));

        int replacedCode = seedAndSchedule("replaced", now + 3_000, true);
        broadcast("replaced", now + 4_000, replacedCode);
        Thread.sleep(1_000);
        assertEquals("改期后的旧触发时间不得发通知", 0, activeCount(replacedCode));
    }

    private int seedAndSchedule(String id, long triggerAt, boolean storeOnly) throws Exception {
        JsonArray items = SanyeReminderState.withScheduled(
                readItems(), id, "追番提醒", "第 1 集", triggerAt, System.currentTimeMillis());
        assertTrue(preferences.edit().putString(SanyeReminderReceiver.ITEMS, items.toString()).commit());
        JsonObject item = SanyeReminderState.find(items, id);
        int requestCode = item.get("requestCode").getAsInt();
        if (!storeOnly) {
            SanyeReminderReceiver.schedule(context, id, "追番提醒", "第 1 集", triggerAt, requestCode);
        }
        return requestCode;
    }

    private JsonArray readItems() {
        return JsonParser.parseString(preferences.getString(SanyeReminderReceiver.ITEMS, "[]")).getAsJsonArray();
    }

    private void broadcast(String id, long triggerAt, int requestCode) {
        Intent intent = new Intent(context, SanyeReminderReceiver.class)
                .setAction(SanyeReminderReceiver.ACTION)
                .putExtra("id", id)
                .putExtra("title", "追番提醒")
                .putExtra("body", "第 1 集")
                .putExtra("triggerAt", triggerAt);
        new SanyeReminderReceiver().onReceive(context, intent);
    }

    private void systemAction(String action) {
        new SanyeReminderReceiver().onReceive(context, new Intent(context, SanyeReminderReceiver.class).setAction(action));
    }

    private boolean hasPending(int requestCode) {
        Intent intent = new Intent(context, SanyeReminderReceiver.class).setAction(SanyeReminderReceiver.ACTION);
        PendingIntent pending = PendingIntent.getBroadcast(context, requestCode, intent,
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
        return pending != null;
    }

    private boolean awaitNotification(int id, long timeoutMs) throws Exception {
        long deadline = System.currentTimeMillis() + timeoutMs;
        while (System.currentTimeMillis() < deadline) {
            if (activeCount(id) > 0) return true;
            Thread.sleep(100);
        }
        return false;
    }

    private int activeCount(int id) {
        int count = 0;
        for (var statusBar : notifications.getActiveNotifications()) if (statusBar.getId() == id) count++;
        return count;
    }

    private void clear() {
        preferences.edit().remove(SanyeReminderReceiver.ITEMS).commit();
        for (var statusBar : notifications.getActiveNotifications()) notifications.cancel(statusBar.getId());
    }
}

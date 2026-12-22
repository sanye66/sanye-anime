package com.sanye.sanye_anime;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import java.util.HashSet;
import java.util.Set;
import org.junit.Test;
import static org.junit.Assert.*;

public class SanyeReminderStateTest {
    @Test public void schedulingAnotherReminderPreservesDelayedBroadcast() {
        long now = 1_700_000_000_000L;
        long dueAt = now + 30_000;
        JsonArray items = SanyeReminderState.withScheduled(new JsonArray(), "first", "先到期", "", dueAt, now);
        items = SanyeReminderState.withScheduled(items, "second", "后登记", "", now + 90_000, now + 40_000);
        assertNotNull(SanyeReminderState.findCurrent(items, "first", dueAt));
        assertNotNull(SanyeReminderState.findCurrent(items, "second", now + 90_000));
    }
    @Test public void normalizePrunesExpiredAndKeepsOneLatestItemPerId() throws Exception {
        long now = 1_000_000;
        JsonArray source = new JsonArray();
        source.add(item("重复", "旧标题", now + 60_000, 0));
        source.add(item("已过期", "旧提醒", now - 1, 0));
        source.add(item("重复", "新标题", now + 120_000, 0));
        JsonArray normalized = SanyeReminderState.normalize(source, now);
        assertEquals(1, normalized.size());
        assertEquals("新标题", normalized.get(0).getAsJsonObject().get("title").getAsString());
        assertTrue(normalized.get(0).getAsJsonObject().get("requestCode").getAsInt() > 0);
    }

    @Test public void duplicateScheduleReplacesEntryWithoutAccumulatingNotifications() throws Exception {
        long now = 1_000_000;
        JsonArray first = SanyeReminderState.withScheduled(
                new JsonArray(), "重复", "标题", "第 1 集", now + 120_000, now);
        int requestCode = SanyeReminderState.find(first, "重复").get("requestCode").getAsInt();
        JsonArray second = SanyeReminderState.withScheduled(
                first, "重复", "标题", "第 1 集", now + 180_000, now);
        assertEquals(1, second.size());
        assertEquals(now + 180_000, second.get(0).getAsJsonObject().get("triggerAt").getAsLong());
        assertEquals(requestCode, second.get(0).getAsJsonObject().get("requestCode").getAsInt());
    }

    @Test public void cancellationAndTriggerIdentityRejectStaleOrCancelledCallbacks() throws Exception {
        long now = 1_000_000;
        JsonArray items = SanyeReminderState.withScheduled(
                new JsonArray(), "提醒", "标题", "", now + 120_000, now);
        assertEquals("提醒", SanyeReminderState.findCurrent(items, "提醒", now + 120_000).get("id").getAsString());
        assertNull(SanyeReminderState.findCurrent(items, "提醒", now + 121_000));
        JsonArray cancelled = SanyeReminderState.without(items, "提醒");
        assertEquals(0, cancelled.size());
        assertNull(SanyeReminderState.findCurrent(cancelled, "提醒", now + 120_000));
    }

    @Test public void requestCodesRemainUniqueWhenStableHashesCollide() throws Exception {
        long now = 1_000_000;
        JsonArray items = SanyeReminderState.withScheduled(new JsonArray(), "Aa", "甲", "", now + 60_000, now);
        items = SanyeReminderState.withScheduled(items, "BB", "乙", "", now + 120_000, now);
        Set<Integer> codes = new HashSet<>();
        for (int i = 0; i < items.size(); i++) codes.add(items.get(i).getAsJsonObject().get("requestCode").getAsInt());
        assertEquals(2, codes.size());
    }

    private static JsonObject item(String id, String title, long triggerAt, int requestCode) {
        JsonObject item = new JsonObject();
        item.addProperty("id", id);
        item.addProperty("title", title);
        item.addProperty("body", "");
        item.addProperty("triggerAt", triggerAt);
        item.addProperty("requestCode", requestCode);
        return item;
    }
}

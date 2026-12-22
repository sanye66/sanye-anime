package com.sanye.sanye_anime;

import org.junit.Test;
import static org.junit.Assert.*;

public class SanyeReminderPluginTest {
    @Test public void readsEpochMillisFromJsonNumbers() {
        long epoch = 1_797_431_400_000L;
        assertEquals(epoch, SanyeReminderPlugin.reminderTimestamp(epoch));
        assertEquals(epoch, SanyeReminderPlugin.reminderTimestamp((double) epoch));
        assertEquals(0L, SanyeReminderPlugin.reminderTimestamp(epoch + 0.5));
        assertEquals(0L, SanyeReminderPlugin.reminderTimestamp(Double.POSITIVE_INFINITY));
        assertEquals(0L, SanyeReminderPlugin.reminderTimestamp(Long.toString(epoch)));
    }

    @Test public void acceptsOnlyBoundedFutureReminderData() {
        long now = 1_000_000;
        assertTrue(SanyeReminderPlugin.validReminder("id", "番剧", "第 1 集", now + 120_000, now));
        assertFalse(SanyeReminderPlugin.validReminder("", "番剧", "", now + 120_000, now));
        assertFalse(SanyeReminderPlugin.validReminder("id", "", "", now + 120_000, now));
        assertFalse(SanyeReminderPlugin.validReminder("id", "番剧", "", now + 1_000, now));
        assertFalse(SanyeReminderPlugin.validReminder("id", "番剧", "", now + 371L * 24 * 60 * 60 * 1000, now));
    }
}

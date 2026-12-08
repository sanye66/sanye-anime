package com.sanye.sanye_anime;

import static org.junit.Assert.*;
import android.os.PowerManager;
import org.junit.Test;

public class Media3MemoryPolicyTest {
    @Test public void lowRamAndTwoGigabyteDevicesUseSmallerBudget() {
        Media3MemoryPolicy.Budget low = Media3MemoryPolicy.select(2L * 1024 * 1024 * 1024, false, PowerManager.THERMAL_STATUS_NONE);
        assertEquals(Media3MemoryPolicy.Tier.LOW, low.tier());
        assertTrue(low.maxBufferMs() < Media3MemoryPolicy.STANDARD.maxBufferMs());
        assertTrue(low.targetBufferBytes() < Media3MemoryPolicy.STANDARD.targetBufferBytes());
        assertEquals(1280, low.maxVideoWidth());
        assertEquals(Media3MemoryPolicy.Tier.LOW,
                Media3MemoryPolicy.select(8L * 1024 * 1024 * 1024, true, PowerManager.THERMAL_STATUS_NONE).tier());
    }

    @Test public void fourAndEightGigabyteDevicesUseBoundedTiers() {
        Media3MemoryPolicy.Budget standard = Media3MemoryPolicy.select(
                4L * 1024 * 1024 * 1024, false, PowerManager.THERMAL_STATUS_NONE);
        Media3MemoryPolicy.Budget high = Media3MemoryPolicy.select(
                8L * 1024 * 1024 * 1024, false, PowerManager.THERMAL_STATUS_NONE);
        assertEquals(Media3MemoryPolicy.Tier.STANDARD, standard.tier());
        assertEquals(Media3MemoryPolicy.Tier.HIGH, high.tier());
        assertEquals(1920, standard.maxVideoWidth());
        assertEquals(1920, high.maxVideoWidth());
        assertTrue(high.targetBufferBytes() <= 144 * 1024 * 1024);
    }

    @Test public void severeThermalStatusConstrainsAnyDevice() {
        Media3MemoryPolicy.Budget constrained = Media3MemoryPolicy.select(
                8L * 1024 * 1024 * 1024, false, PowerManager.THERMAL_STATUS_SEVERE);
        assertEquals(Media3MemoryPolicy.Tier.LOW, constrained.tier());
    }
}

package com.sanye.sanye_anime;

import static org.junit.Assert.*;
import org.junit.Test;

public class Media3EnhancementPolicyTest {
    @Test public void acceptsOnlyKnownModesAndFallsBackToOriginalVideo() {
        assertEquals("off", Media3EnhancementPolicy.normalize(null));
        assertEquals("off", Media3EnhancementPolicy.normalize("unknown"));
        assertEquals("performance", Media3EnhancementPolicy.normalize(" performance "));
        assertEquals("quality", Media3EnhancementPolicy.normalize("QUALITY"));
    }

    @Test public void mapsWebViewProfilesToNativeEffectStrength() {
        assertEquals("performance", Media3EnhancementPolicy.normalize("fast"));
        for (String profile : new String[]{"balanced", "sharp", "restore", "upscale"}) {
            assertEquals("quality", Media3EnhancementPolicy.normalize(profile));
        }
        assertEquals("off", Media3EnhancementPolicy.normalize("off"));
    }

    @Test public void writesBackOnlyNativeProfilesAndUsesReadableLabels() {
        assertEquals("fast", Media3EnhancementPolicy.qualityProfile("performance"));
        assertEquals("sharp", Media3EnhancementPolicy.qualityProfile("quality"));
        assertEquals("off", Media3EnhancementPolicy.qualityProfile("unknown"));
        assertEquals("性能", Media3EnhancementPolicy.label("performance"));
        assertEquals("质量", Media3EnhancementPolicy.label("quality"));
        assertEquals("关闭", Media3EnhancementPolicy.label("off"));
        assertFalse(Media3EnhancementPolicy.enabled("off"));
        assertTrue(Media3EnhancementPolicy.enabled("quality"));
    }
}

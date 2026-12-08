package com.sanye.sanye_anime;

import static org.junit.Assert.assertEquals;

import java.util.Arrays;
import java.util.List;
import org.junit.Test;

public class Media3TrackPreferenceTest {
    @Test public void labelsCommonLanguagesAndOnlyAddsDuplicateSuffixWhenNeeded() {
        assertEquals("英语 · Main", Media3TrackPreference.displayLabel("en", "Main", 1));
        assertEquals("英语 · Main 2", Media3TrackPreference.displayLabel("eng", "Main", 2));
        assertEquals("西班牙语 · Spanish", Media3TrackPreference.displayLabel("sp", "Spanish", 1));
        assertEquals("法语", Media3TrackPreference.languageLabel("fr-CA"));
    }

    @Test public void keyNormalizesCaseAndKeepsLegacyReadableAliases() {
        assertEquals("zh-cn|main|track-1", Media3TrackPreference.key("ZH-CN", "Main", "track-1"));
        assertEquals("your-name", Media3TrackPreference.scope("  Your-Name  "));
        assertEquals("a/b", Media3TrackPreference.key("", "a|b", "").split("\\|", -1)[1]);
    }

    @Test public void choosesExactTrackBeforeLanguageFallbackAndHonorsOff() {
        List<String> keys = Arrays.asList("ja|main|one", "zh-cn|main|two", "zh-tw|main|three");
        assertEquals(1, Media3TrackPreference.choose(keys, "zh-cn|main|two"));
        assertEquals(1, Media3TrackPreference.choose(keys, "zh-cn|removed|old"));
        assertEquals(-1, Media3TrackPreference.choose(keys, Media3TrackPreference.OFF));
        assertEquals(-1, Media3TrackPreference.choose(keys, ""));
        assertEquals("zh-cn|main|two#2", Media3TrackPreference.uniqueKey(keys, "zh-cn|main|two"));
    }

    @Test public void importingSelectsLocalSubtitleAndOffsetKeepsExplicitChoice() {
        List<String> keys = Arrays.asList("zh-cn|embedded|one", Media3TrackPreference.LOCAL_SUBTITLE);
        for (String previous : Arrays.asList("", Media3TrackPreference.OFF, keys.get(0))) {
            String imported = Media3TrackPreference.subtitleAfterInstall(previous, true);
            assertEquals(1, Media3TrackPreference.choose(keys, imported));
            assertEquals(previous, Media3TrackPreference.subtitleAfterInstall(previous, false));
        }
        assertEquals(Media3TrackPreference.LOCAL_SUBTITLE,
                Media3TrackPreference.subtitleAfterInstall(Media3TrackPreference.LOCAL_SUBTITLE, false));
        assertEquals(-1, Media3TrackPreference.choose(Arrays.asList(keys.get(0)), Media3TrackPreference.LOCAL_SUBTITLE));
    }
}

package com.sanye.sanye_anime;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class Media3BufferingSuggestionTest {
    @Test public void bufferingNoticeNeedsContinuousBufferingAndEndsAsSoonAsPlaybackResumes() {
        Media3BufferingSuggestion suggestion = new Media3BufferingSuggestion();
        assertFalse(suggestion.showBufferingNotice(0, true, true));
        assertFalse(suggestion.showBufferingNotice(700, true, false));
        assertFalse(suggestion.showBufferingNotice(1_000, true, true));
        assertFalse(suggestion.showBufferingNotice(2_499, true, true));
        assertTrue(suggestion.showBufferingNotice(2_500, true, true));
        assertFalse(suggestion.showBufferingNotice(2_501, true, false));
        assertFalse(suggestion.showBufferingNotice(2_502, true, true));
        assertFalse(suggestion.showBufferingNotice(4_500, false, true));
        assertFalse(suggestion.showBufferingNotice(5_000, true, true));
    }

    @Test public void intermittentBufferingOffersSwitchWithoutTrippingContinuousWatchdog() {
        Media3BufferingSuggestion suggestion = new Media3BufferingSuggestion();
        Media3PlaybackWatchdog watchdog = new Media3PlaybackWatchdog(0, 30_000);
        long[] times = {0, 1_000, 3_000, 7_000, 8_999, 9_000, 9_500, 15_499, 15_500};
        long[] frames = {0, 1, 1, 2, 2, 2, 3, 4, 4};
        for (int index = 0; index < times.length; index++) {
            boolean buffering = index == 1 || index >= 3 && index <= 5;
            assertEquals(Media3PlaybackWatchdog.Failure.NONE,
                    watchdog.observe(times[index], frames[index], true, true, buffering, true, false));
            assertEquals(index >= 5 && index <= 7, suggestion.observe(times[index], true, buffering));
        }
    }

    @Test public void onlyCountsThePartOfAnIntervalInsideTheRollingWindow() {
        Media3BufferingSuggestion suggestion = new Media3BufferingSuggestion();
        assertFalse(suggestion.observe(0, true, true));
        assertFalse(suggestion.observe(3_000, true, false));
        assertFalse(suggestion.observe(15_000, true, true));
        assertFalse(suggestion.observe(17_000, true, true));
        assertTrue(suggestion.observe(19_000, true, true));
    }

    @Test public void pausingOrDraggingClearsPriorBufferingAndHidesTheOffer() {
        Media3BufferingSuggestion suggestion = new Media3BufferingSuggestion();
        assertFalse(suggestion.observe(0, true, true));
        assertTrue(suggestion.observe(4_000, true, true));
        assertFalse(suggestion.observe(4_001, false, true));
        assertFalse(suggestion.observe(30_000, false, true));
        assertFalse(suggestion.observe(30_001, true, true));
        assertFalse(suggestion.observe(32_001, false, true));
        assertFalse(suggestion.observe(34_001, true, true));
        assertFalse(suggestion.observe(36_001, true, true));
    }

    @Test public void startupAndSessionReplacementStartFresh() {
        Media3BufferingSuggestion suggestion = new Media3BufferingSuggestion();
        assertFalse(suggestion.observe(0, false, true));
        assertFalse(suggestion.observe(10_000, false, true));
        assertFalse(suggestion.observe(11_000, true, true));
        assertTrue(suggestion.observe(15_000, true, true));
        suggestion.reset();
        assertFalse(suggestion.observe(15_001, true, true));
        assertFalse(suggestion.observe(19_000, true, true));
        assertTrue(suggestion.observe(19_001, true, true));
    }

    @Test public void retryRequiresContinuousBufferingAndEndsWhenPlaybackRecovers() {
        Media3BufferingSuggestion suggestion = new Media3BufferingSuggestion();
        suggestion.observe(0, true, true);
        suggestion.observe(4_000, true, false);
        suggestion.observe(5_000, true, true);
        assertFalse(suggestion.offerPlaybackRetry(10_999));
        assertTrue(suggestion.offerPlaybackRetry(11_000));
        suggestion.observe(11_001, true, false);
        assertFalse(suggestion.offerPlaybackRetry(11_001));
        suggestion.observe(12_000, true, true);
        suggestion.observe(18_000, false, true);
        assertFalse(suggestion.offerPlaybackRetry(18_000));
    }
}

package com.sanye.sanye_anime;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class Media3SubtitlePlaybackTest {
    @Test public void normalBackgroundReturnNeverCreatesPlaybackIntent() {
        Media3SubtitlePlayback playback = new Media3SubtitlePlayback();
        assertFalse(playback.resume(false));
        assertFalse(playback.resume(true));
    }

    @Test public void pickerReturnBeforeOnResumeWaitsUntilForegroundAndRestoresOnlyOnce() {
        Media3SubtitlePlayback playback = new Media3SubtitlePlayback();
        playback.begin(true);
        assertFalse(playback.resume(false));
        playback.returned();
        assertFalse(playback.resume(false));
        assertTrue(playback.resume(true));
        assertFalse(playback.resume(true));
    }

    @Test public void onResumeBeforePickerReturnWaitsForResult() {
        Media3SubtitlePlayback playback = new Media3SubtitlePlayback();
        playback.begin(true);
        assertFalse(playback.resume(true));
        playback.returned();
        assertTrue(playback.resume(true));
    }

    @Test public void pausedPlaybackStaysPausedAfterCancelOrImport() {
        Media3SubtitlePlayback playback = new Media3SubtitlePlayback();
        playback.begin(false);
        playback.returned();
        assertFalse(playback.resume(true));
    }

    @Test public void sleepOrSessionReplacementCancelsSavedIntent() {
        Media3SubtitlePlayback playback = new Media3SubtitlePlayback();
        playback.begin(true);
        playback.cancel();
        playback.returned();
        assertFalse(playback.resume(true));
    }

    @Test public void nextPickerUsesItsOwnPlaybackIntent() {
        Media3SubtitlePlayback playback = new Media3SubtitlePlayback();
        playback.begin(true);
        playback.returned();
        assertTrue(playback.resume(true));
        playback.begin(false);
        playback.returned();
        assertFalse(playback.resume(true));
    }
}

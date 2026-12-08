package com.sanye.sanye_anime;

import static org.junit.Assert.assertEquals;
import org.junit.Test;

public class Media3VideoMetricsTest {
    @Test public void onlyReadyPlaybackDropsCountTowardEnhancementBudget() {
        Media3VideoMetrics metrics = new Media3VideoMetrics();
        metrics.dropped(4, true);
        metrics.dropped(7, false);
        metrics.dropped(-3, true);

        assertEquals(11, metrics.droppedFrames);
        assertEquals(4, metrics.renderingDroppedFrames);
    }
}

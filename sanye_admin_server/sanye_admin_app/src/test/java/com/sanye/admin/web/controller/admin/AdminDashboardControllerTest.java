package com.sanye.admin.web.controller.admin;

import com.sanye.admin.common.core.domain.AjaxResult;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class AdminDashboardControllerTest {

    @Test
    void downstreamStatsAreReadConcurrently() throws Exception {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.queryForObject(anyString(), eq(Long.class))).thenReturn(0L);
        DashboardFixture controller = new DashboardFixture(jdbc);
        ExecutorService requestExecutor = Executors.newSingleThreadExecutor();
        try {
            Future<AjaxResult> resultFuture = requestExecutor.submit(controller::stats);
            assertTrue(controller.awaitAllDownstreamCalls());

            Map<?, ?> data = (Map<?, ?>) resultFuture.get(2, TimeUnit.SECONDS).get(AjaxResult.DATA_TAG);
            assertEquals(0, data.get("animeTotal"));
            assertEquals(0, data.get("feedbackTotal"));
            assertEquals(0L, data.get("aiTotalMessages"));
            assertEquals(0L, data.get("jobs"));
        } finally {
            controller.shutdownStatsExecutor();
            requestExecutor.shutdownNow();
        }
    }

    private static final class DashboardFixture extends AdminDashboardController {
        private final CountDownLatch downstreamCalls = new CountDownLatch(3);

        private DashboardFixture(JdbcTemplate jdbc) {
            super("http://anime", "http://feedback", "http://ai", "token", jdbc);
        }

        @Override
        protected List<Map<String, Object>> callList(String url) {
            awaitPeerCalls();
            return List.of();
        }

        @Override
        protected Map<String, Object> callData(String url) {
            awaitPeerCalls();
            return Map.of();
        }

        private boolean awaitAllDownstreamCalls() throws InterruptedException {
            return downstreamCalls.await(2, TimeUnit.SECONDS);
        }

        private void awaitPeerCalls() {
            downstreamCalls.countDown();
            try {
                if (!downstreamCalls.await(2, TimeUnit.SECONDS)) {
                    throw new IllegalStateException("downstream calls were not concurrent");
                }
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException("interrupted while waiting for concurrent calls", ex);
            }
        }
    }
}

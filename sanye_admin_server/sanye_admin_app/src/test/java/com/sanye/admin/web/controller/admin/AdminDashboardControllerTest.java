package com.sanye.admin.web.controller.admin;

import com.sanye.admin.common.core.domain.AjaxResult;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletionException;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class AdminDashboardControllerTest {

    private static final Map<String, Object> EMPTY_AI_STATS = Map.of(
            "totalConversations", 0, "totalMessages", 0, "todayConversations", 0, "todayMessages", 0,
            "totalPromptTokens", 0, "totalCompletionTokens", 0, "totalCostCents", 0, "todayCostCents", 0,
            "usageTrend", List.of());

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

    @Test
    void upstreamBusinessFailureIsNotReportedOrCachedAsEmptyStats() throws IOException {
        AtomicReference<String> animeResponse = new AtomicReference<>("{\"code\":500,\"message\":\"暂不可用\"}");
        HttpServer upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        upstream.createContext("/api/v1/manage/anime", exchange -> respond(exchange, animeResponse.get()));
        upstream.createContext("/api/v1/manage/feedback", exchange -> respond(exchange, "{\"code\":0,\"data\":[]}"));
        upstream.start();
        String address = "http://127.0.0.1:" + upstream.getAddress().getPort();
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.queryForObject(anyString(), eq(Long.class))).thenReturn(0L);
        AdminDashboardController controller = new AdminDashboardController(address, address, address, "token", jdbc) {
            @Override
            protected Map<String, Object> callData(String url) {
                return EMPTY_AI_STATS;
            }
        };
        try {
            assertThrows(CompletionException.class, controller::stats);
            animeResponse.set("{\"code\":0,\"data\":{}}");
            assertThrows(CompletionException.class, controller::stats);
            animeResponse.set("{\"code\":0,\"data\":[]}");
            Map<?, ?> data = (Map<?, ?>) controller.stats().get(AjaxResult.DATA_TAG);
            assertEquals(0, data.get("animeTotal"));
        } finally {
            controller.shutdownStatsExecutor();
            upstream.stop(0);
        }
    }

    private static void respond(HttpExchange exchange, String json) throws IOException {
        byte[] response = json.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(200, response.length);
        try (var body = exchange.getResponseBody()) {
            body.write(response);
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
            return EMPTY_AI_STATS;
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

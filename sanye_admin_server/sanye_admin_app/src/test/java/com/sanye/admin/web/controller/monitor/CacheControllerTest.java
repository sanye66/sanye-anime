package com.sanye.admin.web.controller.monitor;

import com.sanye.admin.common.core.domain.AjaxResult;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentMatchers;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.connection.RedisConnection;
import org.springframework.data.redis.connection.RedisServerCommands;
import org.springframework.data.redis.core.Cursor;
import org.springframework.data.redis.core.RedisCallback;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.data.redis.core.ScanOptions;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.TreeSet;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CacheControllerTest {

    @Mock
    private RedisTemplate<String, String> redisTemplate;

    @Mock
    private RedisConnection connection;

    @Mock
    private RedisServerCommands serverCommands;

    @Mock
    private Cursor<String> cursor;

    @Test
    void readsServerMetricsThroughExplicitCommands() throws Exception {
        when(connection.serverCommands()).thenReturn(serverCommands);

        Properties info = new Properties();
        info.setProperty("redis_version", "8.0.0");
        when(serverCommands.info()).thenReturn(info);

        Properties commandStats = new Properties();
        commandStats.setProperty("cmdstat_get", "calls=4,usec=10,usec_per_call=2.50");
        when(serverCommands.info("commandstats")).thenReturn(commandStats);
        when(serverCommands.dbSize()).thenReturn(17L);
        when(redisTemplate.execute(ArgumentMatchers.<RedisCallback<Properties>>any()))
                .thenAnswer(invocation -> {
                    RedisCallback<?> callback = invocation.getArgument(0);
                    return callback.doInRedis(connection);
                });

        CacheController controller = new CacheController();
        ReflectionTestUtils.setField(controller, "redisTemplate", redisTemplate);

        AjaxResult result = controller.getInfo();
        Map<?, ?> data = (Map<?, ?>) result.get(AjaxResult.DATA_TAG);

        assertEquals(info, data.get("info"));
        assertEquals(17L, data.get("dbSize"));
        assertEquals(List.of(Map.of("name", "get", "value", "4")), data.get("commandStats"));
        verify(serverCommands).info();
        verify(serverCommands).info("commandstats");
        verify(serverCommands).dbSize();
    }

    @Test
    void listsKeysWithScanInsteadOfBlockingKeysCommand() {
        when(redisTemplate.scan(ArgumentMatchers.any(ScanOptions.class))).thenReturn(cursor);
        when(cursor.hasNext()).thenReturn(true, true, false);
        when(cursor.next()).thenReturn("login_tokens:2", "login_tokens:1");

        CacheController controller = new CacheController();
        ReflectionTestUtils.setField(controller, "redisTemplate", redisTemplate);

        AjaxResult result = controller.getCacheKeys("login_tokens:");

        assertEquals(new TreeSet<>(List.of("login_tokens:1", "login_tokens:2")), result.get(AjaxResult.DATA_TAG));
        verify(redisTemplate, never()).keys(anyString());
    }

    @Test
    void clearsMatchingKeysWithScanAndBatchDelete() {
        List<String> keys = new ArrayList<>(501);
        for (int index = 0; index < 501; index++) {
            keys.add("login_tokens:" + index);
        }
        Cursor<String> scanCursor = new Cursor<>() {
            private int index;
            private boolean closed;

            @Override
            public boolean hasNext() {
                return index < keys.size();
            }

            @Override
            public String next() {
                return keys.get(index++);
            }

            @Override
            public long getPosition() {
                return index;
            }

            @Override
            public Cursor.CursorId getId() {
                return null;
            }

            @Override
            @SuppressWarnings("deprecation")
            public long getCursorId() {
                return 0;
            }

            @Override
            public boolean isClosed() {
                return closed;
            }

            @Override
            public void close() {
                closed = true;
            }
        };
        when(redisTemplate.scan(ArgumentMatchers.any(ScanOptions.class))).thenReturn(scanCursor);
        List<List<String>> deletedBatches = new ArrayList<>();
        when(redisTemplate.unlink(ArgumentMatchers.<Collection<String>>any()))
                .thenAnswer(invocation -> {
                    deletedBatches.add(List.copyOf(invocation.getArgument(0)));
                    return 0L;
                });

        CacheController controller = new CacheController();
        ReflectionTestUtils.setField(controller, "redisTemplate", redisTemplate);

        controller.clearCacheName("login_tokens:");

        assertEquals(List.of(500, 1), deletedBatches.stream().map(List::size).toList());
        verify(redisTemplate, never()).delete(ArgumentMatchers.<Collection<String>>any());
        verify(redisTemplate, never()).keys(anyString());
    }
}

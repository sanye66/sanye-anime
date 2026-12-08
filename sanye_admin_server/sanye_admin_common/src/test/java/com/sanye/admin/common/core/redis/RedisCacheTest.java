package com.sanye.admin.common.core.redis;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentMatchers;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.Cursor;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.data.redis.core.ScanOptions;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.data.redis.serializer.SerializationException;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.TreeSet;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RedisCacheTest {

    @Mock
    private RedisTemplate<String, Object> redisTemplate;

    @Mock
    private Cursor<String> cursor;

    @Mock
    private ValueOperations<String, Object> valueOperations;

    @Test
    void listsKeysWithScanInsteadOfBlockingKeysCommand() {
        when(redisTemplate.scan(ArgumentMatchers.any(ScanOptions.class))).thenReturn(cursor);
        when(cursor.hasNext()).thenReturn(true, true, false);
        when(cursor.next()).thenReturn(CacheKeys.SECOND, CacheKeys.FIRST);

        RedisCache cache = new RedisCache();
        cache.redisTemplate = redisTemplate;

        Collection<String> keys = cache.keys("login_tokens:*");

        assertEquals(new TreeSet<>(List.of(CacheKeys.FIRST, CacheKeys.SECOND)), keys);
        verify(redisTemplate, never()).keys(anyString());
    }

    @Test
    void readsManyObjectsInBoundedMultiGetBatches() {
        List<String> keys = new ArrayList<>(401);
        for (int index = 0; index < 401; index++) {
            keys.add("login_tokens:" + index);
        }
        List<List<String>> readBatches = new ArrayList<>();
        when(redisTemplate.opsForValue()).thenReturn(valueOperations);
        when(valueOperations.multiGet(ArgumentMatchers.anyList())).thenAnswer(invocation -> {
            List<String> batch = invocation.getArgument(0);
            readBatches.add(List.copyOf(batch));
            return new ArrayList<>(batch);
        });

        RedisCache cache = new RedisCache();
        cache.redisTemplate = redisTemplate;
        RedisCache.CacheBatchResult<String> result = cache.getCacheObjects(keys);

        assertEquals(List.of(200, 200, 1), readBatches.stream().map(List::size).toList());
        assertEquals(keys, List.copyOf(result.values().keySet()));
        assertTrue(result.invalidKeys().isEmpty());
    }

    @Test
    void isolatesAndReportsCorruptEntriesAfterBatchDeserializationFailure() {
        when(redisTemplate.opsForValue()).thenReturn(valueOperations);
        when(valueOperations.multiGet(ArgumentMatchers.anyList()))
                .thenThrow(new SerializationException("corrupt batch"));
        when(valueOperations.get("login_tokens:valid")).thenReturn("valid-session");
        when(valueOperations.get("login_tokens:corrupt"))
                .thenThrow(new SerializationException("corrupt session"));

        RedisCache cache = new RedisCache();
        cache.redisTemplate = redisTemplate;
        RedisCache.CacheBatchResult<String> result = cache.getCacheObjects(
                List.of("login_tokens:valid", "login_tokens:corrupt"));

        assertEquals("valid-session", result.values().get("login_tokens:valid"));
        assertEquals(List.of("login_tokens:corrupt"), List.copyOf(result.invalidKeys()));
    }

    @Test
    void batchDeleteUsesNonBlockingUnlink() {
        List<String> keys = List.of("login_tokens:1", "login_tokens:2");
        when(redisTemplate.unlink(keys)).thenReturn(2L);

        RedisCache cache = new RedisCache();
        cache.redisTemplate = redisTemplate;

        assertTrue(cache.deleteObject(keys));
        verify(redisTemplate).unlink(keys);
        verify(redisTemplate, never()).delete(keys);
    }

    private static final class CacheKeys {
        private static final String FIRST = "login_tokens:1";
        private static final String SECOND = "login_tokens:2";

        private CacheKeys() {
        }
    }
}

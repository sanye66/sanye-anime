package com.sanye.admin.common.core.redis;

import com.sanye.admin.common.constant.CacheConstants;
import com.sanye.admin.common.core.domain.entity.SysUser;
import com.sanye.admin.common.core.domain.model.LoginUser;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;

class LoginSessionRevokerTest {

    private final MemoryCache cache = new MemoryCache();
    private final LoginSessionRevoker revoker = new LoginSessionRevoker();

    @AfterEach
    void clearTransaction() {
        TransactionSynchronizationManager.clear();
    }

    @Test
    void disabledUserSessionIsRevokedOnlyAfterCommit() {
        SysUser user = new SysUser(10L);
        user.setStatus("1");
        cache.entries.put(key("affected"), session("affected", 10L));
        cache.entries.put(key("unaffected"), session("unaffected", 11L));
        ReflectionTestUtils.setField(revoker, "redisCache", cache);

        TransactionSynchronizationManager.initSynchronization();
        TransactionSynchronizationManager.setActualTransactionActive(true);
        revoker.revokeDisabledUser(user, 1);
        assertEquals(2, cache.entries.size());

        TransactionSynchronizationManager.getSynchronizations()
                .forEach(TransactionSynchronization::afterCommit);

        assertEquals(Set.of(key("unaffected")), cache.entries.keySet());
    }

    @Test
    void rollbackAndNoopUpdatesKeepSessions() {
        SysUser user = new SysUser(10L);
        user.setStatus("1");
        cache.entries.put(key("active"), session("active", 10L));
        ReflectionTestUtils.setField(revoker, "redisCache", cache);

        revoker.revokeDisabledUser(user, 0);
        user.setStatus("0");
        revoker.revokeDisabledUser(user, 1);
        assertEquals(1, cache.entries.size());
    }

    private LoginUser session(String token, Long userId) {
        SysUser user = new SysUser(userId);
        user.setUserName("user" + userId);
        LoginUser loginUser = new LoginUser(userId, 1L, user, Set.of());
        loginUser.setToken(token);
        return loginUser;
    }

    private String key(String token) {
        return CacheConstants.LOGIN_TOKEN_KEY + token;
    }

    private static final class MemoryCache extends RedisCache {
        private final Map<String, Object> entries = new ConcurrentHashMap<>();

        @Override
        public <T> T getCacheObject(String key) {
            @SuppressWarnings("unchecked")
            T value = (T) entries.get(key);
            return value;
        }

        @Override
        public boolean deleteObject(String key) {
            return entries.remove(key) != null;
        }

        @Override
        public boolean deleteObject(Collection<String> keys) {
            boolean removed = false;
            for (String key : keys) {
                removed |= entries.remove(key) != null;
            }
            return removed;
        }

        @Override
        public <T> RedisCache.CacheBatchResult<T> getCacheObjects(Collection<String> keys) {
            Map<String, T> values = new LinkedHashMap<>();
            for (String key : keys) {
                @SuppressWarnings("unchecked")
                T value = (T) entries.get(key);
                if (value != null) {
                    values.put(key, value);
                }
            }
            return new RedisCache.CacheBatchResult<>(values, Set.of());
        }

        @Override
        public Collection<String> keys(String pattern) {
            return List.copyOf(entries.keySet());
        }

        @Override
        public <T> void setCacheObject(String key, T value, Integer timeout, TimeUnit unit) {
            entries.put(key, value);
        }
    }
}

package com.sanye.admin.web.service;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import com.sanye.admin.common.constant.CacheConstants;
import com.sanye.admin.common.core.domain.entity.SysRole;
import com.sanye.admin.common.core.domain.entity.SysUser;
import com.sanye.admin.common.core.domain.model.LoginUser;
import com.sanye.admin.common.core.redis.LoginSessionRevoker;
import com.sanye.admin.common.core.redis.RedisCache;
import com.sanye.admin.framework.web.service.SysPermissionService;
import com.sanye.admin.framework.web.service.TokenService;
import com.sanye.admin.system.mapper.SysRoleMapper;
import com.sanye.admin.system.mapper.SysRoleMenuMapper;
import com.sanye.admin.system.mapper.SysRoleDeptMapper;
import com.sanye.admin.system.mapper.SysUserMapper;
import com.sanye.admin.system.mapper.SysUserRoleMapper;
import com.sanye.admin.system.mapper.SysUserPostMapper;
import com.sanye.admin.system.service.impl.SysRoleServiceImpl;
import com.sanye.admin.system.service.impl.SysUserServiceImpl;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class LoginSessionRevocationTest
{
    private final MemoryCache cache = new MemoryCache();
    private final LoginSessionRevoker revoker = new LoginSessionRevoker();
    private final TokenService tokens = new TokenService()
    {
        @Override
        public void setUserAgent(LoginUser loginUser)
        {
        }
    };

    @BeforeEach
    void configure()
    {
        ReflectionTestUtils.setField(revoker, "redisCache", cache);
        ReflectionTestUtils.setField(tokens, "redisCache", cache);
        ReflectionTestUtils.setField(tokens, "expireTime", 30);
        ReflectionTestUtils.setField(tokens, "header", "Authorization");
        ReflectionTestUtils.setField(tokens, "secret", "abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnopqrstuvwx");
    }

    @AfterEach
    void clearTransaction()
    {
        TransactionSynchronizationManager.clear();
    }

    @Test
    void disablingUserRemovesEverySessionAndLateRefreshCannotRestoreJwt()
    {
        LoginUser first = session(10L, 20L);
        String jwt = tokens.createToken(first);
        LoginUser second = session(10L, 20L);
        tokens.createToken(second);
        LoginUser other = session(11L, 20L);
        tokens.createToken(other);
        MockHttpServletRequest request = request(jwt);
        assertSame(first, tokens.getLoginUser(request));

        revoker.revokeDisabledUser(disabledUser(10L), 1);
        first.setExpireTime(0L);
        tokens.verifyToken(first);
        tokens.setLoginUser(second);

        assertNull(tokens.getLoginUser(request));
        assertEquals(Set.of(key(other)), cache.entries.keySet());
    }

    @Test
    void disablingRoleRemovesOnlyItsUsersIncludingMultiRoleSessions()
    {
        LoginUser affected = session(10L, 20L, 21L);
        LoginUser unaffected = session(11L, 21L);
        tokens.createToken(affected);
        tokens.createToken(unaffected);
        revoker.revokeDisabledRole(disabledRole(20L), 1);
        assertEquals(Set.of(key(unaffected)), cache.entries.keySet());
    }

    @Test
    void unsuccessfulUpdatesAndEnablingDoNotInvalidateSessions()
    {
        tokens.createToken(session(10L, 20L));
        revoker.revokeDisabledUser(disabledUser(10L), 0);
        revoker.revokeDisabledRole(disabledRole(20L), 0);
        SysUser enabledUser = disabledUser(10L);
        enabledUser.setStatus("0");
        SysRole enabledRole = disabledRole(20L);
        enabledRole.setStatus("0");
        revoker.revokeDisabledUser(enabledUser, 1);
        revoker.revokeDisabledRole(enabledRole, 1);
        assertEquals(1, cache.entries.size());
    }

    @Test
    void revocationWaitsForCommitAndRollbackKeepsSessions()
    {
        tokens.createToken(session(10L, 20L));
        beginTransaction();
        revoker.revokeDisabledUser(disabledUser(10L), 1);
        assertEquals(1, cache.entries.size());
        TransactionSynchronizationManager.getSynchronizations().forEach(sync ->
                sync.afterCompletion(TransactionSynchronization.STATUS_ROLLED_BACK));
        TransactionSynchronizationManager.clear();
        assertEquals(1, cache.entries.size());
        beginTransaction();
        revoker.revokeDisabledRole(disabledRole(20L), 1);
        assertEquals(1, cache.entries.size());
        TransactionSynchronizationManager.getSynchronizations().forEach(TransactionSynchronization::afterCommit);
        assertTrue(cache.entries.isEmpty());
    }

    @ParameterizedTest
    @ValueSource(strings = {"status", "edit", "profile"})
    void userServiceEntryPointsRevokeDisabledSessions(String entry)
    {
        tokens.createToken(session(10L, 20L));
        SysUserMapper mapper = mock(SysUserMapper.class);
        when(mapper.updateUser(any())).thenReturn(1);
        when(mapper.updateUserStatus(10L, "1")).thenReturn(1);
        SysUserServiceImpl service = new SysUserServiceImpl();
        ReflectionTestUtils.setField(service, "userMapper", mapper);
        ReflectionTestUtils.setField(service, "userRoleMapper", mock(SysUserRoleMapper.class));
        ReflectionTestUtils.setField(service, "userPostMapper", mock(SysUserPostMapper.class));
        ReflectionTestUtils.setField(service, "loginSessionRevoker", revoker);
        SysUser user = disabledUser(10L);
        user.setRoleIds(new Long[0]);
        user.setPostIds(new Long[0]);
        int rows = switch (entry)
        {
            case "status" -> service.updateUserStatus(user);
            case "edit" -> service.updateUser(user);
            default -> service.updateUserProfile(user);
        };
        assertEquals(1, rows);
        assertTrue(cache.entries.isEmpty());
    }

    @ParameterizedTest
    @ValueSource(strings = {"status", "edit", "scope"})
    void roleServiceEntryPointsRevokeDisabledSessions(String entry)
    {
        tokens.createToken(session(10L, 20L));
        SysRoleMapper mapper = mock(SysRoleMapper.class);
        when(mapper.updateRole(any())).thenReturn(1);
        SysRoleServiceImpl service = new SysRoleServiceImpl();
        ReflectionTestUtils.setField(service, "roleMapper", mapper);
        ReflectionTestUtils.setField(service, "roleMenuMapper", mock(SysRoleMenuMapper.class));
        ReflectionTestUtils.setField(service, "roleDeptMapper", mock(SysRoleDeptMapper.class));
        ReflectionTestUtils.setField(service, "loginSessionRevoker", revoker);
        SysRole role = disabledRole(20L);
        role.setMenuIds(new Long[0]);
        role.setDeptIds(new Long[0]);
        int rows = switch (entry)
        {
            case "status" -> service.updateRoleStatus(role);
            case "edit" -> service.updateRole(role);
            default -> service.authDataScope(role);
        };
        assertEquals(1, rows);
        assertTrue(cache.entries.isEmpty());
    }

    @Test
    @SuppressWarnings("unchecked")
    void existingSessionCanRefreshAndRedisUsesAtomicConditionalWrite()
    {
        LoginUser user = session(10L, 20L);
        tokens.createToken(user);
        user.setExpireTime(0L);
        tokens.verifyToken(user);
        assertTrue(user.getExpireTime() > System.currentTimeMillis());
        assertSame(user, cache.entries.get(key(user)));
        RedisTemplate<String, Object> template = mock(RedisTemplate.class);
        ValueOperations<String, Object> values = mock(ValueOperations.class);
        when(template.opsForValue()).thenReturn(values);
        when(values.setIfPresent(key(user), user, 30L, TimeUnit.MINUTES)).thenReturn(false);
        RedisCache realCache = new RedisCache();
        realCache.redisTemplate = template;
        assertFalse(realCache.setCacheObjectIfPresent(key(user), user, 30, TimeUnit.MINUTES));
        verify(values).setIfPresent(key(user), user, 30L, TimeUnit.MINUTES);
        verifyNoMoreInteractions(values);
    }

    @Test
    void rolePermissionRefreshUsesBatchSessionReadAndUpdatesOnlyMatchingUsers()
    {
        LoginUser affected = session(10L, 20L);
        LoginUser unaffected = session(11L, 21L);
        tokens.createToken(affected);
        tokens.createToken(unaffected);
        SysPermissionService permissionService = mock(SysPermissionService.class);
        when(permissionService.getMenuPermission(affected.getUser())).thenReturn(Set.of("system:role:new"));

        tokens.refreshPermissionByRoleId(20L, permissionService);

        assertEquals(Set.of("system:role:new"), affected.getPermissions());
        assertEquals(Set.of("system:user:list"), unaffected.getPermissions());
        verify(permissionService).getMenuPermission(affected.getUser());
        verify(permissionService, never()).getMenuPermission(unaffected.getUser());
    }

    private void beginTransaction()
    {
        TransactionSynchronizationManager.initSynchronization();
        TransactionSynchronizationManager.setActualTransactionActive(true);
    }

    private MockHttpServletRequest request(String jwt)
    {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer " + jwt);
        return request;
    }

    private LoginUser session(Long userId, Long... roleIds)
    {
        SysUser user = new SysUser(userId);
        user.setUserName("user" + userId);
        user.setRoles(java.util.Arrays.stream(roleIds).map(SysRole::new).toList());
        return new LoginUser(userId, 1L, user, Set.of("system:user:list"));
    }

    private SysUser disabledUser(Long userId)
    {
        SysUser user = new SysUser(userId);
        user.setStatus("1");
        return user;
    }

    private SysRole disabledRole(Long roleId)
    {
        SysRole role = new SysRole(roleId);
        role.setStatus("1");
        return role;
    }

    private String key(LoginUser user)
    {
        return CacheConstants.LOGIN_TOKEN_KEY + user.getToken();
    }

    private static class MemoryCache extends RedisCache
    {
        private final Map<String, Object> entries = new ConcurrentHashMap<>();

        @Override
        public <T> void setCacheObject(String key, T value, Integer timeout, TimeUnit unit)
        {
            entries.put(key, value);
        }

        @Override
        public <T> boolean setCacheObjectIfPresent(String key, T value, Integer timeout, TimeUnit unit)
        {
            return entries.computeIfPresent(key, (entryKey, previous) -> value) != null;
        }

        @Override
        @SuppressWarnings("unchecked")
        public <T> T getCacheObject(String key)
        {
            return (T) entries.get(key);
        }

        @Override
        public boolean deleteObject(String key)
        {
            return entries.remove(key) != null;
        }

        @Override
        public boolean deleteObject(Collection<String> keys)
        {
            boolean removed = false;
            for (String key : keys)
            {
                removed |= entries.remove(key) != null;
            }
            return removed;
        }

        @Override
        public <T> RedisCache.CacheBatchResult<T> getCacheObjects(Collection<String> keys)
        {
            Map<String, T> values = new LinkedHashMap<>();
            for (String key : keys)
            {
                @SuppressWarnings("unchecked")
                T value = (T) entries.get(key);
                if (value != null)
                {
                    values.put(key, value);
                }
            }
            return new RedisCache.CacheBatchResult<>(values, Set.of());
        }

        @Override
        public Collection<String> keys(String pattern)
        {
            return List.copyOf(entries.keySet());
        }
    }
}

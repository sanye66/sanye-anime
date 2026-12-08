package com.sanye.admin.web.controller.monitor;

import com.sanye.admin.common.constant.CacheConstants;
import com.sanye.admin.common.core.domain.entity.SysUser;
import com.sanye.admin.common.core.domain.model.LoginUser;
import com.sanye.admin.common.core.page.TableDataInfo;
import com.sanye.admin.common.core.redis.RedisCache;
import com.sanye.admin.common.core.redis.RedisCache.CacheBatchResult;
import com.sanye.admin.system.domain.SysUserOnline;
import com.sanye.admin.system.service.ISysUserOnlineService;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentMatchers;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SysUserOnlineControllerTest {

    @Test
    void corruptSessionDoesNotBreakTheOnlineListAndIsRemovedInOneBatch() {
        RedisCache cache = mock(RedisCache.class);
        ISysUserOnlineService userOnlineService = mock(ISysUserOnlineService.class);
        SysUserOnlineController controller = new SysUserOnlineController();
        ReflectionTestUtils.setField(controller, "redisCache", cache);
        ReflectionTestUtils.setField(controller, "userOnlineService", userOnlineService);

        String validKey = CacheConstants.LOGIN_TOKEN_KEY + "valid";
        String staleKey = CacheConstants.LOGIN_TOKEN_KEY + "stale";
        SysUser user = new SysUser(10L);
        LoginUser loginUser = new LoginUser(10L, 1L, user, Set.of());
        SysUserOnline online = new SysUserOnline();
        when(cache.keys(CacheConstants.LOGIN_TOKEN_KEY + "*")).thenReturn(List.of(validKey, staleKey));
        when(cache.getCacheObjects(ArgumentMatchers.anyCollection()))
                .thenReturn(new CacheBatchResult<>(Map.of(validKey, loginUser), Set.of(staleKey)));
        when(userOnlineService.loginUserToUserOnline(loginUser)).thenReturn(online);

        TableDataInfo result = controller.list(null, null);

        assertEquals(List.of(online), result.getRows());
        verify(cache).deleteObject(Set.of(staleKey));
    }
}

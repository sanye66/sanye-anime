package com.sanye.admin.framework.web.service;

import com.sanye.admin.common.constant.CacheConstants;
import com.sanye.admin.common.constant.Constants;
import com.sanye.admin.common.core.domain.entity.SysUser;
import com.sanye.admin.common.core.domain.model.LoginUser;
import com.sanye.admin.common.core.redis.RedisCache;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.same;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class TokenServiceTest {

    private RedisCache cache;
    private TokenService service;

    @BeforeEach
    void configure() {
        cache = mock(RedisCache.class);
        service = new TokenService() {
            @Override
            public void setUserAgent(LoginUser loginUser) {
            }
        };
        ReflectionTestUtils.setField(service, "redisCache", cache);
        ReflectionTestUtils.setField(service, "header", "Authorization");
        ReflectionTestUtils.setField(service, "secret", "abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnopqrstuvwx");
        ReflectionTestUtils.setField(service, "expireTime", 30);
    }

    @Test
    void invalidBearerTokenDoesNotReadSessionCache() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer malformed");

        assertNull(service.getLoginUser(request));
    }

    @Test
    void issuedTokenReadsOnlyItsStableSessionKey() {
        SysUser user = new SysUser(10L);
        user.setUserName("operator");
        LoginUser loginUser = new LoginUser(user, java.util.Set.of());
        when(cache.getCacheObject(anyString())).thenReturn(loginUser);

        String jwt = service.createToken(loginUser);
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", Constants.TOKEN_PREFIX + jwt);

        assertSame(loginUser, service.getLoginUser(request));
        verify(cache).setCacheObject(
                eq(CacheConstants.LOGIN_TOKEN_KEY + loginUser.getToken()),
                same(loginUser), eq(30), eq(TimeUnit.MINUTES));
    }
}

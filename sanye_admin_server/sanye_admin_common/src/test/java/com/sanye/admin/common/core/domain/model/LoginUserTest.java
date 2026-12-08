package com.sanye.admin.common.core.domain.model;

import com.alibaba.fastjson2.JSON;
import com.sanye.admin.common.core.domain.entity.SysUser;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class LoginUserTest {

    @Test
    void authoritiesAreNeverNullAndReflectPermissions() {
        LoginUser empty = new LoginUser(new SysUser(), null);
        LoginUser admin = new LoginUser(new SysUser(), Set.of("*:*:*"));

        assertTrue(empty.getAuthorities().isEmpty());
        assertEquals(
                List.of("*:*:*"),
                admin.getAuthorities().stream().map(authority -> authority.getAuthority()).toList());
    }

    @Test
    void cachedLoginUserDoesNotSerializeDerivedAuthoritiesTwice() {
        LoginUser user = new LoginUser(new SysUser(), Set.of("*:*:*"));

        String json = JSON.toJSONString(user);

        assertTrue(!json.contains("\"authorities\""));
        assertEquals(Set.of("*:*:*"), JSON.parseObject(json, LoginUser.class).getPermissions());
    }
}

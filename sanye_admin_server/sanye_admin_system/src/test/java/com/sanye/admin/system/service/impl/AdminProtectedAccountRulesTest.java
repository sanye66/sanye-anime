package com.sanye.admin.system.service.impl;

import com.sanye.admin.common.core.domain.entity.SysRole;
import com.sanye.admin.common.core.domain.entity.SysUser;
import com.sanye.admin.common.exception.ServiceException;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class AdminProtectedAccountRulesTest {

    @Test
    void superAdminUserAndRoleCannotBeModified() {
        SysUserServiceImpl users = new SysUserServiceImpl();
        SysRoleServiceImpl roles = new SysRoleServiceImpl();

        ServiceException userError = assertThrows(ServiceException.class,
                () -> users.checkUserAllowed(new SysUser(1L)));
        ServiceException roleError = assertThrows(ServiceException.class,
                () -> roles.checkRoleAllowed(new SysRole(1L)));

        assertEquals("不允许操作超级管理员用户", userError.getMessage());
        assertEquals("不允许操作超级管理员角色", roleError.getMessage());
    }

    @Test
    void ordinaryAccountsRemainOperable() {
        SysUserServiceImpl users = new SysUserServiceImpl();
        SysRoleServiceImpl roles = new SysRoleServiceImpl();

        assertDoesNotThrow(() -> users.checkUserAllowed(new SysUser(2L)));
        assertDoesNotThrow(() -> roles.checkRoleAllowed(new SysRole(2L)));
    }
}

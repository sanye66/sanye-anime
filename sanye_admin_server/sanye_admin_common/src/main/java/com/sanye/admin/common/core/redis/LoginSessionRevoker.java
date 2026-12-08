package com.sanye.admin.common.core.redis;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.function.Predicate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import com.sanye.admin.common.constant.CacheConstants;
import com.sanye.admin.common.core.domain.entity.SysRole;
import com.sanye.admin.common.core.domain.entity.SysUser;
import com.sanye.admin.common.core.domain.model.LoginUser;
import com.sanye.admin.common.core.redis.RedisCache.CacheBatchResult;
import com.sanye.admin.common.enums.UserStatus;

/** 停用状态提交后撤销旧会话；事务回滚时保留原会话。 */
@Component
public class LoginSessionRevoker
{
    @Autowired
    private RedisCache redisCache;

    public int revokeDisabledUser(SysUser user, int rows)
    {
        if (rows > 0 && UserStatus.DISABLE.getCode().equals(user.getStatus()))
        {
            Long userId = user.getUserId();
            afterCommit(() -> revoke(session -> userId.equals(session.getUserId())));
        }
        return rows;
    }

    public int revokeDisabledRole(SysRole role, int rows)
    {
        if (rows > 0 && UserStatus.DISABLE.getCode().equals(role.getStatus()))
        {
            Long roleId = role.getRoleId();
            afterCommit(() -> revoke(session -> session.getUser() != null
                    && session.getUser().getRoles() != null
                    && session.getUser().getRoles().stream().anyMatch(item -> roleId.equals(item.getRoleId()))));
        }
        return rows;
    }

    private void afterCommit(Runnable action)
    {
        if (TransactionSynchronizationManager.isActualTransactionActive()
                && TransactionSynchronizationManager.isSynchronizationActive())
        {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization()
            {
                @Override
                public void afterCommit()
                {
                    action.run();
                }
            });
        }
        else
        {
            action.run();
        }
    }

    private void revoke(Predicate<LoginUser> matches)
    {
        Collection<String> keys = redisCache.keys(CacheConstants.LOGIN_TOKEN_KEY + "*");
        if (keys == null)
        {
            return;
        }
        CacheBatchResult<LoginUser> sessions = redisCache.getCacheObjects(keys);
        if (!sessions.invalidKeys().isEmpty())
        {
            redisCache.deleteObject(sessions.invalidKeys());
        }
        List<String> revokedKeys = new ArrayList<>();
        for (Map.Entry<String, LoginUser> entry : sessions.values().entrySet())
        {
            if (matches.test(entry.getValue()))
            {
                revokedKeys.add(entry.getKey());
            }
        }
        if (!revokedKeys.isEmpty())
        {
            redisCache.deleteObject(revokedKeys);
        }
    }
}

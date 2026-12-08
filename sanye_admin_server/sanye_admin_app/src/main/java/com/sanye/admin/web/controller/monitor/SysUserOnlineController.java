package com.sanye.admin.web.controller.monitor;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import com.sanye.admin.common.annotation.Log;
import com.sanye.admin.common.constant.CacheConstants;
import com.sanye.admin.common.core.controller.BaseController;
import com.sanye.admin.common.core.domain.AjaxResult;
import com.sanye.admin.common.core.domain.model.LoginUser;
import com.sanye.admin.common.core.page.TableDataInfo;
import com.sanye.admin.common.core.redis.RedisCache;
import com.sanye.admin.common.core.redis.RedisCache.CacheBatchResult;
import com.sanye.admin.common.enums.BusinessType;
import com.sanye.admin.common.utils.StringUtils;
import com.sanye.admin.system.domain.SysUserOnline;
import com.sanye.admin.system.service.ISysUserOnlineService;

/**
 * 在线用户监控
 * 
 * @author ruoyi
 */
@RestController
@RequestMapping("/monitor/online")
public class SysUserOnlineController extends BaseController
{
    private static final Logger log = LoggerFactory.getLogger(SysUserOnlineController.class);

    @Autowired
    private ISysUserOnlineService userOnlineService;

    @Autowired
    private RedisCache redisCache;

    @PreAuthorize("@ss.hasPermi('monitor:online:list')")
    @GetMapping("/list")
    public TableDataInfo list(String ipaddr, String userName)
    {
        Collection<String> keys = redisCache.keys(CacheConstants.LOGIN_TOKEN_KEY + "*");
        CacheBatchResult<LoginUser> sessions = redisCache.getCacheObjects(keys);
        if (!sessions.invalidKeys().isEmpty())
        {
            log.warn("跳过并清理无法反序列化的登录会话 count={}", sessions.invalidKeys().size());
            redisCache.deleteObject(sessions.invalidKeys());
        }
        List<SysUserOnline> userOnlineList = new ArrayList<SysUserOnline>();
        for (LoginUser user : sessions.values().values())
        {
            if (StringUtils.isNotEmpty(ipaddr) && StringUtils.isNotEmpty(userName))
            {
                userOnlineList.add(userOnlineService.selectOnlineByInfo(ipaddr, userName, user));
            }
            else if (StringUtils.isNotEmpty(ipaddr))
            {
                userOnlineList.add(userOnlineService.selectOnlineByIpaddr(ipaddr, user));
            }
            else if (StringUtils.isNotEmpty(userName) && StringUtils.isNotNull(user.getUser()))
            {
                userOnlineList.add(userOnlineService.selectOnlineByUserName(userName, user));
            }
            else
            {
                userOnlineList.add(userOnlineService.loginUserToUserOnline(user));
            }
        }
        Collections.reverse(userOnlineList);
        userOnlineList.removeAll(Collections.singleton(null));
        return getDataTable(userOnlineList);
    }

    /**
     * 强退用户
     */
    @PreAuthorize("@ss.hasPermi('monitor:online:forceLogout')")
    @Log(title = "在线用户", businessType = BusinessType.FORCE)
    @DeleteMapping("/{tokenId}")
    public AjaxResult forceLogout(@PathVariable String tokenId)
    {
        redisCache.deleteObject(CacheConstants.LOGIN_TOKEN_KEY + tokenId);
        return success();
    }
}

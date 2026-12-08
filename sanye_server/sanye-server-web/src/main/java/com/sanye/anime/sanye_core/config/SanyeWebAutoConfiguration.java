package com.sanye.anime.sanye_core.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.sanye.anime.sanye_core.auth.AuthContextFilter;
import com.sanye.anime.sanye_core.controller.SystemController;
import com.sanye.anime.sanye_core.exception.GlobalExceptionHandler;
import com.sanye.anime.sanye_core.feign.FeignSupportConfig;
import com.sanye.anime.sanye_core.web.RequestIdFilter;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;

/**
 * Web 共享能力自动装配（T-C-04 联调修复）：
 * 业务服务启动时自动注册请求 ID 过滤器、鉴权上下文过滤器、统一异常处理、
 * 系统基础接口与 OpenFeign 基线，避免每个服务手工添加 @ComponentScan。
 * 网关为响应式工程，不依赖本模块，不受影响。
 */
@AutoConfiguration
@Import({
        RequestIdFilter.class,
        AuthContextFilter.class,
        GlobalExceptionHandler.class,
        SystemController.class,
        FeignSupportConfig.class
})
public class SanyeWebAutoConfiguration {

    /**
     * 业务模块仍使用 Jackson 2 的类型。Spring Boot 4 默认仅注册 Jackson 3
     * 的 JsonMapper，因此保留一个可覆盖的 Jackson 2 Bean 供内部缓存与事件序列化注入。
     */
    @Bean
    @ConditionalOnMissingBean(ObjectMapper.class)
    ObjectMapper jackson2ObjectMapper() {
        return JsonMapper.builder().findAndAddModules().build();
    }
}

package com.sanye.anime.sanye_gateway;

import org.junit.jupiter.api.Test;
import org.yaml.snakeyaml.Yaml;

import java.io.InputStream;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class GatewayRouteConfigurationTest {

    @Test
    void routesUseSpringCloudGatewayFiveServerWebfluxNamespace() {
        List<?> productionRoutes = routes("/application.yml");
        List<?> developmentRoutes = routes("/application-dev.yml");

        assertEquals(10, productionRoutes.size());
        assertEquals(9, developmentRoutes.size());
        assertEquals("auth", routeId(productionRoutes.getFirst()));
        assertEquals("admin-profile", routeId(productionRoutes.getLast()));
        assertEquals("auth", routeId(developmentRoutes.getFirst()));
        assertEquals("covers", routeId(developmentRoutes.getLast()));
    }

    @Test
    void nettyRuntimeProvidesReactorNettyMultiThreadEventLoopApi() throws Exception {
        Class<?> eventLoop = Class.forName("io.netty.channel.MultiThreadIoEventLoopGroup");

        assertTrue(eventLoop.getPackage().getImplementationVersion().startsWith("4.2."));
    }

    private static List<?> routes(String resource) {
        try (InputStream input = GatewayRouteConfigurationTest.class.getResourceAsStream(resource)) {
            assertNotNull(input, resource);
            Map<?, ?> root = map(new Yaml().load(input), "root");
            Map<?, ?> spring = map(root.get("spring"), "spring");
            Map<?, ?> cloud = map(spring.get("cloud"), "spring.cloud");
            Map<?, ?> gateway = map(cloud.get("gateway"), "spring.cloud.gateway");
            Map<?, ?> server = map(gateway.get("server"), "spring.cloud.gateway.server");
            Map<?, ?> webflux = map(server.get("webflux"), "spring.cloud.gateway.server.webflux");
            Object routes = webflux.get("routes");
            if (!(routes instanceof List<?> result)) throw new AssertionError("routes 必须是列表");
            return result;
        } catch (Exception error) {
            throw new AssertionError("无法读取网关配置 " + resource, error);
        }
    }

    private static Map<?, ?> map(Object value, String path) {
        if (!(value instanceof Map<?, ?> result)) throw new AssertionError(path + " 必须是对象");
        return result;
    }

    private static String routeId(Object value) {
        return String.valueOf(map(value, "route").get("id"));
    }
}

package com.sanye.anime.sanye_core.auth;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;

/**
 * 本地会话凭证 JWT（T-F-01 本地联调）：HS256 签发/校验，使用 Jackson 编解码 JSON。
 * 普通工具类（core 不依赖 Spring），由 auth/网关在构造时注入 secret 与有效期。
 */
public class JwtService {

    private static final String ALG = "HmacSHA256";
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final String HEADER = encodeJson(createHeader());

    private final SecretKeySpec key;
    private final long accessTtlSeconds;

    /** 注入签名密钥和访问令牌有效期，构造无 Spring 依赖的 JWT 工具。 */
    public JwtService(String secret, long accessTtlSeconds) {
        this.key = new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), ALG);
        this.accessTtlSeconds = accessTtlSeconds;
    }

    public record Claims(long userId, String username) {
    }

    /** 签发带用户编号、用户名和过期时间的 HS256 访问令牌。 */
    public String issue(long userId, String username) {
        long now = Instant.now().getEpochSecond();
        ObjectNode claims = MAPPER.createObjectNode()
                .put("sub", userId)
                .put("username", username)
                .put("iat", now)
                .put("exp", now + accessTtlSeconds);
        String payload = encodeJson(claims);
        String signingInput = HEADER + "." + payload;
        return signingInput + "." + sign(signingInput);
    }

    /** 校验令牌格式、签名和过期时间；任何异常令牌都按无效处理。 */
    public Optional<Claims> verify(String token) {
        if (token == null || token.isBlank()) {
            return Optional.empty();
        }
        String[] parts = token.split("\\.");
        if (parts.length != 3) {
            return Optional.empty();
        }
        String expected = sign(parts[0] + "." + parts[1]);
        if (!constantTimeEquals(expected, parts[2])) {
            return Optional.empty();
        }
        try {
            JsonNode header = readJson(parts[0]);
            if (!"HS256".equals(header.path("alg").asText())
                    || !"JWT".equals(header.path("typ").asText())) {
                return Optional.empty();
            }
            JsonNode claims = readJson(parts[1]);
            if (!claims.has("sub") || !claims.get("sub").isIntegralNumber() || !claims.get("sub").canConvertToLong()
                    || !claims.has("username") || !claims.get("username").isTextual()
                    || !claims.has("exp") || !claims.get("exp").isIntegralNumber() || !claims.get("exp").canConvertToLong()) {
                return Optional.empty();
            }
            long exp = claims.get("exp").longValue();
            if (exp <= Instant.now().getEpochSecond()) {
                return Optional.empty();
            }
            long userId = claims.get("sub").longValue();
            String username = claims.get("username").textValue();
            return Optional.of(new Claims(userId, username));
        } catch (RuntimeException ex) {
            return Optional.empty();
        }
    }

    /** 使用固定算法和注入的密钥计算签名，算法不可用时直接暴露配置错误。 */
    private String sign(String input) {
        try {
            Mac mac = Mac.getInstance(ALG);
            mac.init(key);
            return Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(input.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception ex) {
            throw new IllegalStateException("JWT 签名失败", ex);
        }
    }

    private static ObjectNode createHeader() {
        return MAPPER.createObjectNode().put("alg", "HS256").put("typ", "JWT");
    }

    private static String encodeJson(JsonNode value) {
        try {
            return Base64.getUrlEncoder().withoutPadding()
                    .encodeToString(MAPPER.writeValueAsBytes(value));
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("JWT JSON 编码失败", ex);
        }
    }

    private static JsonNode readJson(String encoded) {
        try {
            JsonNode value = MAPPER.readTree(Base64.getUrlDecoder().decode(encoded));
            if (value == null || !value.isObject()) {
                throw new IllegalArgumentException("JWT JSON 必须是对象");
            }
            return value;
        } catch (Exception ex) {
            throw new IllegalArgumentException("JWT JSON 解码失败", ex);
        }
    }

    /** 以固定时间比较签名，减少不同签名长度和前缀导致的时序泄露。 */
    private boolean constantTimeEquals(String a, String b) {
        if (a.length() != b.length()) {
            return false;
        }
        int result = 0;
        for (int i = 0; i < a.length(); i++) {
            result |= a.charAt(i) ^ b.charAt(i);
        }
        return result == 0;
    }
}

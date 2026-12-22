package com.sanye.anime.sanye_auth;

import com.sanye.anime.sanye_core.auth.JwtService;
import com.sanye.anime.sanye_core.exception.BusinessException;
import com.sanye.anime.sanye_core.exception.ErrorCode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClient;
import org.springframework.web.util.UriComponentsBuilder;

import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * CAS 单点登录服务（T-F-01 本地联调）：
 * - /cas/login 返回 CAS 登录跳转地址（dev 使用本地 Mock CAS，正式替换为真实 CAS）；
 * - ticket 经 /serviceValidate 校验（一次性），提取 CAS 主体；
 * - 账号映射/自动建号（sanye_user_auth + sanye_user_account）；
 * - 签发本地会话凭证（JWT access + refresh）。
 */
@Service
public class CasService {

    private static final Logger log = LoggerFactory.getLogger(CasService.class);
    private static final Pattern USER_PATTERN = Pattern.compile("<cas:user>([^<]+)</cas:user>");

    private final RestClient restClient;
    private final JdbcTemplate jdbc;
    private final JwtService jwtService;
    private final String casServerUrl;
    private final String schema;
    private final long accessTtlSeconds;

    /** 注入用户和令牌存储配置，负责 CAS 票据到本地会话的转换。 */
    public CasService(JdbcTemplate jdbc,
                      @Value("${sanye.auth.cas-server-url:http://localhost:8095}") String casServerUrl,
                      @Value("${sanye.auth.schema:sanye_auth}") String schema,
                      @Value("${sanye.auth.token-secret}") String tokenSecret,
                      @Value("${sanye.auth.access-ttl-seconds:1800}") long accessTtlSeconds) {
        this.jdbc = jdbc;
        this.jwtService = new JwtService(tokenSecret, accessTtlSeconds);
        this.casServerUrl = casServerUrl;
        this.schema = schema;
        this.accessTtlSeconds = accessTtlSeconds;
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory() {
            @Override
            protected void prepareConnection(HttpURLConnection connection, String method) throws IOException {
                super.prepareConnection(connection, method);
                connection.setInstanceFollowRedirects(false);
            }
        };
        requestFactory.setConnectTimeout(Duration.ofSeconds(3));
        requestFactory.setReadTimeout(Duration.ofSeconds(5));
        this.restClient = RestClient.builder().requestFactory(requestFactory).build();
    }

    /** 规范化回调地址并生成 CAS 登录 URL。 */
    public Map<String, String> loginUrl(String service) {
        String safe = service == null || service.isBlank() ? "http://localhost:5173/" : service;
        return Map.of("redirectUrl",
                casServerUrl + "/cas/login?service=" + encode(safe));
    }

    /** 验证一次性 ticket，自动建号并创建本地双令牌会话。 */
    @Transactional
    public Map<String, Object> handleCallback(String ticket, String service) {
        if (ticket == null || ticket.isBlank()) {
            throw new BusinessException(ErrorCode.PARAM_INVALID, "缺少 CAS ticket");
        }
        String casUser = validateTicket(ticket, service);
        jdbc.query("select pg_advisory_xact_lock(hashtextextended(?, 0))",
                resultSet -> null, schema + ":CAS:" + casUser);
        boolean isNewAccount = false;
        CasAccount account = findAccountByCas(casUser);
        long userId;
        if (account == null) {
            userId = createAccount(casUser);
            isNewAccount = true;
            log.info("CAS 自动建号 userId={}", userId);
        } else {
            if (!account.active()) {
                throw new BusinessException(ErrorCode.UNAUTHORIZED, "账户不可用");
            }
            userId = account.userId();
        }
        String accessToken = jwtService.issue(userId, casUser);
        String refreshToken = "rt-" + UUID.randomUUID();
        persistRefreshToken(casUser, refreshToken);
        Map<String, Object> session = new LinkedHashMap<>();
        session.put("accessToken", accessToken);
        session.put("refreshToken", refreshToken);
        session.put("expiresIn", accessTtlSeconds);
        session.put("isNewAccount", isNewAccount);
        session.put("user", Map.of("id", userId, "username", casUser, "nickname", casUser));
        log.info("CAS 登录成功 userId={} isNewAccount={}", userId, isNewAccount);
        return session;
    }

    /** 原子轮换 refreshToken，旧令牌更新后立即失效。 */
    @Transactional
    public Map<String, Object> refresh(String refreshToken) {
        if (refreshToken == null || refreshToken.isBlank()) {
            throw new BusinessException(ErrorCode.PARAM_INVALID, "缺少 refreshToken");
        }
        String currentDigest = digest(refreshToken);
        AuthRow row = findByRefreshToken(currentDigest);
        if (row == null) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "refreshToken 无效或已使用");
        }
        String newRefresh = "rt-" + UUID.randomUUID();
        int updated = jdbc.update("update " + schema + ".sanye_user_auth a "
                        + "set refresh_token_digest = ?, refresh_token_expires_at = clock_timestamp() + interval '168 hours' "
                        + "from " + schema + ".sanye_user_account u where u.id = a.user_id "
                        + "and u.status = 'ACTIVE' and u.deleted_at is null "
                        + "and a.id = ? and a.refresh_token_digest = ? "
                        + "and a.refresh_token_expires_at > clock_timestamp()",
                digest(newRefresh), row.authId(), currentDigest);
        if (updated != 1) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "refreshToken 无效或已使用");
        }
        Map<String, Object> session = new LinkedHashMap<>();
        session.put("accessToken", jwtService.issue(row.userId(), row.username()));
        session.put("refreshToken", newRefresh);
        session.put("expiresIn", accessTtlSeconds);
        session.put("user", Map.of("id", row.userId(), "username", row.username(), "nickname", row.username()));
        log.info("refresh 轮换成功 userId={}", row.userId());
        return session;
    }

    /** 清空本地 refreshToken，短时 accessToken等待自然过期。 */
    public Map<String, String> logout(String refreshToken) {
        if (refreshToken != null && !refreshToken.isBlank()) {
            jdbc.update("update " + schema + ".sanye_user_auth "
                    + "set refresh_token_digest = null, refresh_token_expires_at = null "
                    + "where auth_type = 'CAS' and refresh_token_digest = ?", digest(refreshToken));
        }
        return Map.of("redirectUrl", casServerUrl + "/cas/logout");
    }

    /** 调用 CAS serviceValidate，并从响应 XML 提取主体账号。 */
    private String validateTicket(String ticket, String service) {
        String xml;
        try {
            var uri = UriComponentsBuilder.fromUriString(casServerUrl + "/cas/serviceValidate")
                    .queryParam("ticket", "{ticket}")
                    .queryParam("service", "{service}")
                    .encode()
                    .buildAndExpand(ticket, service == null ? "" : service)
                    .toUri();
            xml = restClient.get().uri(uri).exchange((request, response) -> {
                if (!response.getStatusCode().is2xxSuccessful()) {
                    throw new IllegalStateException("CAS HTTP " + response.getStatusCode().value());
                }
                return response.bodyTo(String.class);
            });
        } catch (RuntimeException ex) {
            log.warn("CAS serviceValidate 调用失败 errorType={}", ex.getClass().getSimpleName());
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "CAS 服务暂不可用");
        }
        Matcher matcher = USER_PATTERN.matcher(xml == null ? "" : xml);
        if (!matcher.find()) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "CAS ticket 校验失败");
        }
        String casUser = matcher.group(1).trim();
        if (casUser.isEmpty()) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "CAS ticket 校验失败");
        }
        return casUser;
    }

    /** 按 CAS 主体查询已绑定的本地用户编号。 */
    private CasAccount findAccountByCas(String casUser) {
        List<CasAccount> rows = jdbc.query(
                "select u.id, u.status = 'ACTIVE' and u.deleted_at is null from " + schema + ".sanye_user_auth a "
                        + "join " + schema + ".sanye_user_account u on u.id = a.user_id "
                        + "where a.auth_type = 'CAS' and a.cas_user_id = ? for share of u",
                (rs, rowNum) -> new CasAccount(rs.getLong(1), rs.getBoolean(2)), casUser);
        return rows.stream().findFirst().orElse(null);
    }

    /** 将刷新令牌写入当前用户认证记录。 */
    private void persistRefreshToken(String casUser, String refreshToken) {
        int updated = jdbc.update("update " + schema + ".sanye_user_auth "
                + "set refresh_token_digest = ?, refresh_token_expires_at = clock_timestamp() + interval '168 hours' "
                + "where auth_type = 'CAS' and cas_user_id = ?", digest(refreshToken), casUser);
        if (updated != 1) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "CAS 账户绑定不可用");
        }
    }

    /** 按刷新令牌查找用户和认证记录，未找到即视为令牌失效。 */
    private AuthRow findByRefreshToken(String refreshDigest) {
        List<AuthRow> rows = jdbc.query(
                "select a.id, u.id, u.username from " + schema + ".sanye_user_auth a "
                        + "join " + schema + ".sanye_user_account u on u.id = a.user_id "
                        + "where a.auth_type = 'CAS' and a.refresh_token_digest = ? "
                        + "and a.refresh_token_expires_at > clock_timestamp() "
                        + "and u.status = 'ACTIVE' and u.deleted_at is null for share of u",
                (rs, rowNum) -> new AuthRow(rs.getLong(1), rs.getLong(2), rs.getString(3)), refreshDigest);
        return rows.stream().findFirst().orElse(null);
    }

    private record AuthRow(long authId, long userId, String username) {
    }

    private record CasAccount(long userId, boolean active) {
    }

    private String digest(String refreshToken) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(refreshToken.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }

    /** 创建本地账户及 CAS 绑定关系，供首次登录自动建号。 */
    private Long createAccount(String casUser) {
        Long userId = jdbc.queryForObject(
                "insert into " + schema + ".sanye_user_account (username, status) values (?, 'ACTIVE') returning id",
                Long.class, casUser);
        jdbc.update("insert into " + schema + ".sanye_user_auth (user_id, auth_type, cas_user_id) values (?, 'CAS', ?)",
                userId, casUser);
        return userId;
    }

    /** 对登录回调地址进行 URL 编码，避免参数破坏 CAS 查询串。 */
    private String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }
}

# sanye_anime 后端测试报告（2026-11-05）

| 项目 | 内容 |
| --- | --- |
| 文档版本 | v1.7 |
| 文档状态 | 基线 |
| 唯一基准 | 是（2026-11-05 共享后端与管理后端本轮测试结果） |
| 测试用例 | [PC 与安卓前后端分功能测试用例](./pc-android-test-cases.md) |
| 测试策略 | [测试策略](./testing-strategy.md) |
| 优化方案 | [后端测试问题优化方案（2026-11-05）](./backend-optimization-plan-2026-11-05.md) |
| 更新时间 | 2026-11-06 |

更新记录：2026-11-06，v1.7，继续优化登录会话与仪表盘路径。`RedisCache.getCacheObjects(...)` 按每批 200 个键执行 `multiGet`；在线用户列表、停用用户/角色撤销和角色权限刷新不再逐键请求 Redis。整批反序列化失败时自动逐条降级，损坏键集中返回并批量清理。FastJson Redis 序列化器把畸形 JSON 统一包装为 `SerializationException`；集合删除使用非阻塞 `UNLINK`。管理端仪表盘对 anime、feedback、AI 三类独立统计使用虚拟线程并行读取，同时执行本地计数，并在应用销毁时关闭执行器。管理后端更新为 77/77，26 个测试模块 0 失败、0 跳过，显式弃用/未检查告警为 0；性能工具 7/7、启动脚本 1/1。完整本地栈沿用 v1.5 的 10 端口、76 项冒烟和 3600 请求证据，本轮未重新启动整套服务。

## 1. 结论

共享后端和管理后端的 Maven 单元/模块测试全部通过；常规运行中被环境条件跳过的 6 个后端用例，已分别使用真实外部来源和独立 PostgreSQL 临时集群补齐，均通过。当前桌面运行栈的 10 个只读核心接口也返回 HTTP 200 和业务码 0。

测试初始没有发现主链路业务断言失败，但发现了 2 个接口契约问题和若干测试门禁风险。2026-11-06 优化复验后，前两项契约问题已修复并由新增 HTTP/缓存回归覆盖，后续风险按第 11 节更新：

- 非法数字参数被转换为 HTTP 500／业务码 `5001`，应当属于参数错误 `1001`。
- 首页 `tab` 参数未参与查询，`FEATURED`、`JV`、`MOVIE` 和非法值返回相同内容。
- 环境依赖专项默认不在普通 `mvn test` 中执行。
- 管理后端 5 个模块没有自身测试，43 项测试全部位于 `sanye_admin_app`。
- Maven 默认 JDK 与管理后端编译存在可维护性告警。

本轮不能替代完整网关联调、真实管理端启动、RabbitMQ/Elasticsearch 联调或生产容量验证。

## 2. 测试对象与环境

| 项目 | 值 |
| --- | --- |
| 分支 | `feature-T-B-01` |
| 基线提交 | `ee7792cdbd0bc23aabe223d1e1a625cf9148a8dc` |
| 工作区 | 基于上述提交的未提交工作区；测试结果对应当前文件状态，不对应一个已固定发布提交 |
| 操作系统 | Windows 11 |
| Java | 通过 `sanye_deploy/use-local-toolchain.ps1` 固定为 OpenJDK 21.0.12 |
| Maven | 未加载工具链时默认使用 Java 17.0.20；加载脚本后使用 Java 21 |
| 共享后端 | Spring Boot 4.0.9，12 个 Reactor 模块 |
| 管理后端 | 7 个 Reactor 模块 |
| 本机运行栈 | 桌面端启动的 `anime`、`search`、`favorite` 服务和临时 PostgreSQL 18.4 |
| 外部依赖 | 真实公开搜索、订阅和导入页面；仅在专项中访问，不代表长期可用 |

## 3. 执行命令与结果

| 范围 | 命令或方式 | 结果 |
| --- | --- | --- |
| 共享后端常规测试 | `. .\sanye_deploy\use-local-toolchain.ps1; mvn -B -f .\sanye_server\pom.xml test` | BUILD SUCCESS；347 项中 341 通过、6 项条件跳过、0 失败 |
| 管理后端测试 | `. .\sanye_deploy\use-local-toolchain.ps1; mvn -B -f .\sanye_admin_server\pom.xml test` | BUILD SUCCESS；43/43 通过、0 跳过、0 失败 |
| 真实搜索/订阅专项 | 开启 `sanye.search.live`、`sanye.subscription.live` 和 `SANYE_LIVE_SUBSCRIPTION=1`，运行 search 模块三个测试类 | 33/33 通过；真实搜索命中 1 项 |
| 真实媒体导入专项 | 开启 `sanye.media.live`，运行 `AnimeUrlImportServiceTest` | 9/9 通过；`LIVE_PREVIEW_EPISODES=1` |
| PostgreSQL 并发专项 | 临时 PostgreSQL 18.4 + `SANYE_FAVORITE_TEST_DB_URL`，运行 `ContinueWatchingRevisionDatabaseTest` | 2/2 通过；V3→V4 迁移和并发唯一写入通过 |
| 只读核心 API | 直接请求桌面运行栈的 anime/search/favorite 接口 | 10/10 返回 HTTP 200、业务码 0 |
| 本地接口速度 | 每个接口预热后采样；默认 20 次，详情另做 100 次复核 | 0 失败；核心 P95 均低于 200 ms |

共享后端常规测试的 6 个条件跳过项：

| 模块 | 用例 | 原跳过原因 | 补充结果 |
| --- | --- | --- | --- |
| `sanye-server-anime` | `livePreviewFollowsCanonicalRedirectAndExtractsPlayback` | `sanye.media.live` 未开启 | 通过 |
| `sanye-server-favorite` | `createsReadsRewindsAndRejectsStaleOrLegacyWrites` | `SANYE_FAVORITE_TEST_DB_URL` 未设置 | 通过 |
| `sanye-server-favorite` | `concurrentCreatorsAndUpdatesHaveExactlyOneWinner` | `SANYE_FAVORITE_TEST_DB_URL` 未设置 | 通过 |
| `sanye-server-search` | `liveSourceReturnsMatchingTitlesAfterCanonicalHostRedirect` | `sanye.search.live` 未开启 | 通过 |
| `sanye-server-search` | `readsRequestedLiveSubscriptions` | `sanye.subscription.live` 未开启 | 通过 |
| `sanye-server-search` | `configuredSourceSearchPreviewAndResolveAreUsableToday` | `SANYE_LIVE_SUBSCRIPTION` 未设置 | 通过 |

因此按不同用例去重后，共享后端本轮 347 项均有执行结果且没有失败；这不是一次命令内同时完成 347 项全部非跳过执行。

## 4. 模块测试分布

| 模块 | 用例数 | 失败 | 错误 | 跳过 |
| --- | ---: | ---: | ---: | ---: |
| `sanye-server-ai-chat` | 64 | 0 | 0 | 0 |
| `sanye-server-anime` | 95 | 0 | 0 | 1 |
| `sanye-server-auth` | 1 | 0 | 0 | 0 |
| `sanye-server-core` | 52 | 0 | 0 | 0 |
| `sanye-server-favorite` | 17 | 0 | 0 | 2 |
| `sanye-server-feedback` | 7 | 0 | 0 | 0 |
| `sanye-server-file` | 10 | 0 | 0 | 0 |
| `sanye-server-gateway` | 22 | 0 | 0 | 0 |
| `sanye-server-job` | 6 | 0 | 0 | 0 |
| `sanye-server-search` | 63 | 0 | 0 | 3 |
| `sanye-server-web` | 10 | 0 | 0 | 0 |
| `sanye_admin_app` | 43 | 0 | 0 | 0 |

`sanye_admin_common`、`sanye_admin_system`、`sanye_admin_framework`、`sanye_admin_quartz` 和 `sanye_admin_generator` 显示 `No tests to run`。

## 5. 已确认问题

### BE-ISSUE-001 数字类型错误映射为服务内部故障

| 项目 | 内容 |
| --- | --- |
| 严重度 | P2 |
| 状态 | 已修复（2026-11-06，见 §11.2） |
| 复现 | `GET /api/v1/anime?page=abc`、`GET /api/v1/anime?size=abc`、`GET /api/v1/anime?broadcastYear=abc`、`GET /api/v1/anime/not-a-number` |
| 实际结果 | HTTP 500，业务码 `5001`，消息“服务内部错误”；请求编号仍正常返回 |
| 预期结果 | HTTP 400 或项目约定的参数错误语义，业务码 `1001`，消息指向非法参数 |
| 用户影响 | 错误请求会污染 5xx 和服务错误率；客户端无法区分请求格式错误与服务端故障 |
| 根因线索 | [GlobalExceptionHandler.java](../sanye_server/sanye-server-web/src/main/java/com/sanye/anime/sanye_core/exception/GlobalExceptionHandler.java) 只处理 `MethodArgumentNotValidException` 和 `ConstraintViolationException`，未处理 `MethodArgumentTypeMismatchException`，最终落入通用 `Exception` 分支 |
| 回归缺口 | 当前 `HttpContractTest` 覆盖未知异常到 `5001`，未覆盖路径/查询参数类型转换失败 |

建议增加统一处理：

- 将 `MethodArgumentTypeMismatchException`、请求体解析失败和缺失必填参数映射为参数错误。
- 补充 `page`、`size`、路径 ID 和枚举/整数筛选参数的回归。
- 确认 HTTP 状态和业务码与[接口契约](./api-contract.md)一致后再进入发布门禁。

### BE-ISSUE-002 首页 `tab` 参数没有改变结果

| 项目 | 内容 |
| --- | --- |
| 严重度 | P2 |
| 状态 | 已修复（2026-11-06，按方案 A 执行，见 §11.2） |
| 复现 | 分别请求 `/api/v1/home?tab=FEATURED`、`?tab=JV`、`?tab=MOVIE`、`?tab=INVALID` |
| 实际结果 | 四者均为业务码 0，`recent/popular/imported` 分区和作品列表相同；`INVALID` 也未报错 |
| 预期结果 | 若 `tab` 是有效契约，应按标签返回不同数据或明确兼容行为；若当前只支持 `FEATURED`，应拒绝其余值或从契约移除 |
| 用户影响 | 当前 PC 只使用 `FEATURED`，暂未发现页面故障；问题会误导接口调用方，并产生无效缓存键 |
| 根因线索 | [AnimeController.java](../sanye_server/sanye-server-anime/src/main/java/com/sanye/anime/sanye_anime/AnimeController.java) 接收 `tab` 并传入聚合缓存，但 [AnimeCatalogService.java](../sanye_server/sanye-server-anime/src/main/java/com/sanye/anime/sanye_anime/AnimeCatalogService.java) 的 `home(String tab)` 未使用该参数 |

建议先由产品/接口契约明确“保留兼容”或“正式支持”，再补服务层和 HTTP 契约测试，避免直接改前端语义。

## 6. 测试与构建风险

| 编号 | 风险 | 证据 | 建议 |
| --- | --- | --- | --- |
| BE-RISK-001 | 6 个真实环境专项默认跳过 | 普通 `mvn test` 显示 `Skipped: 6` | 增加独立集成任务；发布候选必须显式开启真实来源和测试数据库专项 |
| BE-RISK-002 | 管理端模块测试分布不均 | 5 个模块 `No tests to run`，43 项位于应用模块 | 为权限、会话吊销、Quartz、数据访问和敏感配置补充模块级测试 |
| BE-RISK-003 | Maven 默认 JDK 与项目基线不一致 | `java -version` 为 21，`mvn -version` 默认显示 Java 17 | 构建入口自动加载 `use-local-toolchain.ps1`，或设置仓库级 `JAVA_HOME` |
| BE-RISK-004 | Spring/Quartz 弃用和未检查类型 | 管理后端编译提示 `EnvironmentPostProcessor`、`SysJobController` 弃用及未检查类型 | 升级前单独清理并保留 `-Xlint` 输出 |
| BE-RISK-005 | Mockito 动态 Agent 未来兼容风险 | 主后端和管理后端均提示未来 JDK 将禁止默认动态加载 Agent | 通过 Surefire 配置将 Mockito 作为 Java Agent 加载 |
| BE-RISK-006 | 覆盖率门禁并不覆盖所有模块 | `sanye-server-auth`、`sanye-server-feedback` 未覆盖父级 0 阈值；管理后端未配置同等 JaCoCo 门禁 | 明确模块阈值，避免“All coverage checks have been met”被宽泛解读 |

## 7. 接口与性能观察

### 7.1 只读核心接口

以下请求均使用测试设备标识，只做 GET：

| 接口 | 结果 |
| --- | --- |
| `/api/v1/home?tab=FEATURED` | HTTP 200，业务码 0 |
| `/api/v1/anime?page=1&size=2` | HTTP 200，业务码 0 |
| `/api/v1/anime/127` | HTTP 200，业务码 0 |
| `/api/v1/anime/127/episodes` | HTTP 200，业务码 0 |
| `/api/v1/public/home` | HTTP 200，业务码 0 |
| `/api/v1/schedule/week` | HTTP 200，业务码 0 |
| `/api/v1/search?keyword=你的名字&size=5` | HTTP 200，业务码 0 |
| `/api/v1/users/me/favorites` | HTTP 200，业务码 0 |
| `/api/v1/users/me/history` | HTTP 200，业务码 0 |
| `/api/v1/users/me/continue-watching` | HTTP 200，业务码 0 |

错误请求中，缺少 `X-Device-Id`、未知作品、非法播出年份和缺少搜索词均返回了预期业务码；数字类型错误暴露了 BE-ISSUE-001。

### 7.2 本地服务耗时

测试对象为当前桌面运行栈直接调用三个本地服务，不经过标准网关；预热后记录，失败 0。

| 接口 | 样本 | p50 | p95 | 最大值 |
| --- | ---: | ---: | ---: | ---: |
| 首页 | 20 | 5.9 ms | 27.7 ms | 39.9 ms |
| 目录列表 | 20 | 6.5 ms | 14.0 ms | 127.4 ms |
| 详情 | 20 | 4.7 ms | 6.7 ms | 348.7 ms |
| 搜索 | 20 | 8.0 ms | 9.9 ms | 11.0 ms |
| 收藏列表 | 20 | 2.6 ms | 6.1 ms | 15.6 ms |
| 详情复核 | 100 | 2.7 ms | 4.6 ms | 9.0 ms |

详情首轮存在一次 348.7 ms 长尾，100 次复核未复现，当前不登记为稳定性能缺陷，但建议保留长尾监控。搜索结果为桌面本地目录模式，不代表 Elasticsearch 或外部来源耗时。

## 8. 未执行与阻塞

以下项目未在本轮完成，不能由现有通过结果代替：

- 标准网关 8090/8091、全部业务服务、标准 PostgreSQL 5433、Elasticsearch 9200 和 RabbitMQ 5672 未同时启动。
- Docker Desktop Linux 引擎不可用，未执行 Testcontainers、完整 `smoke-local.ps1`、接口体检、故障注入和生产规模压测。
- 管理后端只完成 Maven 测试，未启动真实管理端执行登录、权限和内容管理闭环。
- 外部搜索、订阅和导入只覆盖本轮当前样本，不代表长期可用。
- 核心接口耗时来自本机桌面运行栈，不构成生产容量结论。

## 9. 建议修复顺序

完整工作包、验收命令和回滚边界见[后端测试问题优化方案（2026-11-05）](./backend-optimization-plan-2026-11-05.md)。以下为概要顺序：

1. 修复 `MethodArgumentTypeMismatchException` 的 HTTP/业务码映射，并补路径参数、分页参数和筛选参数回归。
2. 确认首页 `tab` 的产品与接口契约，再统一控制器、缓存键和测试。
3. 把真实来源、真实 PostgreSQL 和可选中间件专项拆成明确 CI 任务。
4. 补齐管理端空测试模块，并建立 JaCoCo 覆盖率门禁。
5. 统一 Java 21 构建入口，清理弃用 API、未检查类型和 Mockito 动态 Agent 风险。

修复后至少重跑：

```powershell
. .\sanye_deploy\use-local-toolchain.ps1
mvn -B -f .\sanye_server\pom.xml test
mvn -B -f .\sanye_admin_server\pom.xml test
pnpm docs:check
```

并重新执行真实环境专项和对应 HTTP 契约探测。

## 10. 证据位置

以下为本机证据，不随 Git 提交：

| 证据 | 路径 |
| --- | --- |
| 共享后端全量测试 | `.runtime/backend-server-test-20261105.log` |
| 管理后端全量测试 | `.runtime/backend-admin-test-20261105.log` |
| 真实搜索/订阅专项 | `.runtime/backend-live-search-20261105.log` |
| 真实媒体导入专项 | `.runtime/backend-live-media-import-20261105.log` |
| PostgreSQL 并发专项 | `.runtime/favorite-db-test-20261105/maven-test.log` |

## 11. 优化复验（2026-11-06）

### 11.1 双后端与专项

| 范围 | 命令 | 结果 |
| --- | --- | --- |
| 共享后端标准门禁 | `pwsh -File .\sanye_deploy\backend-test.ps1 -Mode Quick -Project Server` | BUILD SUCCESS；359 项中 353 通过、6 项 Live 条件跳过、0 失败；11 个代码模块（12 个 Reactor 节点含父 POM）覆盖率门禁通过 |
| 管理后端标准门禁 | `pwsh -File .\sanye_deploy\backend-test.ps1 -Mode Quick -Project Admin` | BUILD SUCCESS；6 个业务模块合计 77/77 通过、0 跳过、0 失败；6 个模块覆盖率门禁通过 |
| 网关定向回归 | 网关配置、鉴权与错误处理测试 | 24/24 通过；Netty 4.2 API 与 Gateway 5 路由命名空间有独立断言 |
| 管理端运行回归 | 登录及带令牌管理接口 | 登录、令牌读取、`getInfo/getRouters`、仪表盘、内容、反馈、法律、用户/角色/菜单/字典和监控 24 路由成功 |
| 本地全链路冒烟 | `smoke-local.ps1`，Mock CAS，AI 使用 `dev` | 76 通过、1 项 ES 命中跳过、0 失败 |
| 本地全接口性能 | 10 并发、每场景每轮 20 次、3 轮，排除未配置 XXL-JOB | 60 个场景 3600 请求全部成功、失败 0；P95 最大 34.2 ms，最大响应 37.4 ms |
| 真实搜索/订阅 | `pwsh -File .\sanye_deploy\backend-test.ps1 -Mode Live` | search 模块 63/63 通过、0 跳过；`SANYE_LIVE_SUBSCRIPTION=1`，真实搜索命中 1 项 |
| 真实媒体导入 | 同上第二条 Maven 命令 | anime 模块 100/100 通过、0 跳过；`LIVE_PREVIEW_EPISODES=1` |
| PostgreSQL 18.4 专项 | 独立临时集群 + `SANYE_FAVORITE_TEST_DB_URL`，`-Mode Postgres` | favorite 模块 17/17 通过、0 跳过；V3→V4 迁移、回退/归零、归属隔离与并发唯一写入通过；测试后实例已停止 |
| PC 自包含 E2E | `pnpm e2e:ci` | 30 个脚本全部通过；按 D-041 修正安卓轨道用例，改为验证音轨恢复、字幕保持关闭且不显示已移除入口 |

标准命令证据：

| 证据 | 路径 |
| --- | --- |
| 共享后端全量日志 | `.runtime/backend-server-optimized-20261105.log` |
| 管理后端全量日志 | `.runtime/backend-admin-optimized-20261105.log` |
| 共享后端最终全量日志 | `.runtime/backend-server-continued-final-20261106.log` |
| 管理后端最终全量日志 | `.runtime/backend-admin-continued-final-pass-20261106.log` |
| 网关 Netty/路由修复全量日志 | `.runtime/backend-server-gateway-netty-fix-20261106.log` |
| 核心本地栈 3×20 结果 | `.runtime/performance-local-core-3x20-after-fix-20261106.json` |
| 首页独立 3×50 结果 | `.runtime/performance-home-3x50-20261106.json` |
| 稳健基线复测结果 | `.runtime/performance-local-core-baseline-check-robust-20261106.json` |
| 最终共享后端全量测试 | `.runtime/backend-server-gateway-final-20261106.log` |
| 最终管理后端全量测试 | `.runtime/backend-admin-full-local-stack-20261106.log` |
| 完整本地冒烟 | `.runtime/smoke-local-continued-dev-20261106.log` |
| 全接口性能结果 | `.runtime/performance-full-local-final-20261106.json` |
| 收藏独立 3×50 结果 | `.runtime/performance-favorites-3x50-20261106.json` |
| 共享后端零告警编译日志 | `.runtime/backend-server-warning-audit-final-20261106.log` |
| 管理后端零告警编译日志 | `.runtime/backend-admin-warning-audit-final-20261106.log` |
| 管理后端会话批量、`UNLINK` 与仪表盘并发后全量日志 | `.runtime/admin-full-final-dashboard-concurrency-20261106.log` |
| 管理端会话批量读取定向回归 | `.runtime/admin-batch-session-targeted-20261106.log` |
| 管理端批量会话与 `UNLINK` 定向回归 | `.runtime/admin-unlink-targeted-20261106.log` |
| 管理端仪表盘并发定向回归 | `.runtime/admin-dashboard-concurrency-targeted-20261106.log` |
| Redis 定向测试日志 | `.runtime/admin-redis-scan-targeted-20261106.log` |
| 性能工具回归日志 | `.runtime/performance-tool-regression-redis-scan-20261106.log` |
| 本地启动脚本回归日志 | `.runtime/run-local-regression-redis-scan-20261106.log` |
| 真实来源专项日志 | `.runtime/backend-live-optimized-20261106.log` |
| PostgreSQL 专项日志 | `.runtime/backend-postgres-optimized-20261106.log` |
| E2E 日志 | `.runtime/e2e-ci-backend-optimization-20261106.log` |

### 11.2 契约与构建修复

- `page=abc`、非数字路径、模型绑定失败、缺失参数和畸形请求体返回 HTTP 400／业务码 `1001`；响应不包含原始非法值，未知异常继续返回 `5001`。共享 Web 契约测试 15/15，动漫接口真实路由契约测试通过。
- 首页标签正式支持 `FEATURED/JV/MOVIE`：`FEATURED` 保持完整首页，`JV` 排除剧场版，`MOVIE` 仅剧场版；非法值和空值在缓存前返回 `1001`。缓存键使用规范化大写枚举，内容导入时统一失效三个标签。
- `pnpm e2e:ci` 30 个脚本全部通过。首次门禁暴露旧安卓轨道用例错误截取 `</script>` 且仍期待已按 D-041 移除的字幕入口；已将断言收敛为音轨恢复、字幕关闭和无字幕入口，并单独回跑 7/7 后完成全量复验。
- 管理端 5 个空测试模块各自新增独立回归；覆盖率阈值按实测基线设置，避免父级零阈值继续放行。认证、批量会话、Redis 扫描、仪表盘并发和在线会话回归后实测指令覆盖率：app 32.23%、common 3.68%、system 0.81%、framework 4.32%、generator 9.40%、quartz 21.37%。
- Surefire 已把 JaCoCo 与 Mockito 5.20 Agent 合并到 `argLine`；Java 21 日志中不再出现 Mockito 自附加警告。Spring Boot 4 环境后处理器、RabbitMQ confirm、Jackson 3 字符串读取和 Spring 7 事务测试装配已迁移到现行 API。
- 管理端完成 `RestClient` 泛型响应、Commons Lang 字符串 API、线程工厂、URI 转换、编译正则和 JSpecify 可空类型迁移；共享后端测试也已移除原始泛型转换。双后端显式启用弃用和告警输出后，`test-compile` 均为 0 告警。
- `RedisConfig` 不再继承 Spring 6 起弃用的 `CachingConfigurerSupport`，`CacheManager` 改用 `RedisCacheManager.builder(...).build()`；缓存监控的 `info`、`commandstats` 和 `dbSize` 改用显式 `serverCommands()`。
- 管理端缓存监控与公共 `RedisCache.keys(...)` 不再执行阻塞式 `KEYS`。监控删除按 `SCAN` 流式收集并每批 500 个键删除，避免大缓存库上的单次全库扫描和超大删除集合；`getKeys` 保持原有排序返回契约。
- `StringUtils` 的 HTTP 前缀和忽略大小写包含判断迁移到 Commons Lang `Strings.CS/CI`；只在本类必须保留继承签名或父类构造契约的位置保留弃用抑制，并写明原因。新增 Redis 扫描、会话批量读取、缓存监控、HTTP 前缀和忽略大小写回归，管理后端由 64 项增至 77 项。
- 集合删除由同步 `DEL` 改为 Redis `UNLINK`。键在命令返回后立即不可见，内存回收转到后台线程；单键删除继续使用 `DEL`，避免为普通临时键引入额外线程调度。
- 登录会话读取按每批 200 个键调用 Redis `multiGet`。在线会话列表、停用用户/角色撤销和角色权限刷新复用同一批次结果；遇到整批反序列化异常时逐键重试，只隔离损坏项并在一次集合删除中清理。
- 仪表盘首次快照并行发起 anime、feedback 和 AI 三类远程统计，本地任务与用户计数在远程请求进行时执行。执行器使用 Java 21 虚拟线程，并在 Bean 销毁时关闭；5 秒快照缓存、串行单飞构建和返回字段保持不变。
- FastJson Redis 反序列化异常统一转换为 `SerializationException`，批处理可以稳定区分数据损坏与连接故障；连接类异常仍向上传播，不会被当作可删除缓存吞掉。

### 11.3 仍未执行

本轮继续优化时没有重新启动完整业务栈；v1.5 已完成的 10 端口、76 项冒烟和 60 场景性能结果仍是最近一次完整运行态证据。本轮新增的是管理端代码、单元测试和编译告警验证，不用于替代 RabbitMQ、Elasticsearch、XXL-JOB、故障注入、GC 或生产容量验收；这些项目仍为 `阻塞/待环境` 或 `未执行`。

## 更新记录

| 日期 | 版本 | 变更 | 依据 |
| --- | --- | --- | --- |
| 2026-11-06 | v1.7 | 登录会话批量读取与 `UNLINK` 删除完成；仪表盘三类下游统计并行聚合；管理端更新为 77/77 | 管理后端全量日志、会话与仪表盘并发定向回归、JaCoCo XML |
| 2026-11-06 | v1.6 | 管理后端 Redis 配置/监控迁移到现行 API，公共键枚举改为 `SCAN`；测试更新为 71/71，零弃用和零未检查告警 | 管理后端全量日志、Redis 定向回归、JaCoCo XML、性能与启动脚本回归 |
| 2026-11-06 | v1.5 | 管理端修复后更新为 64/64；完整本地栈 76 项冒烟通过、60 场景 3600 请求通过 | 管理端全量日志、Mock CAS 冒烟、完整本地性能 JSON、10 个端口与 24 个管理路由 |
| 2026-11-06 | v1.4 | 网关 Netty/Gateway 5 修复后共享后端更新为 359 项；核心 11 场景 660 请求通过并完成基线复测 | 网关依赖树与 24 项测试、共享后端全量日志、核心本地栈性能 JSON |
| 2026-11-06 | v1.3 | 管理后端补至 59 项并刷新覆盖率；双后端弃用和未检查类型告警清零；追加最终测试与编译证据 | 双后端 Maven 全量测试、显式告警编译、JaCoCo XML |
| 2026-11-06 | v1.2 | 登记 OP-01 至 OP-05 优化复验、357+53 项双后端标准门禁、6 个环境条件项非跳过通过和完整栈阻塞 | 双后端 Maven 日志、真实来源、独立 PostgreSQL 18.4、端口与 Docker 检查 |
| 2026-11-05 | v1.1 | 关联后端测试问题优化方案，明确修复工作包、验收和回滚入口 | [后端测试问题优化方案（2026-11-05）](./backend-optimization-plan-2026-11-05.md) |
| 2026-11-05 | v1.0 | 登记双后端全量测试、真实来源和 PostgreSQL 补充测试、接口契约探测、性能样本和待修复问题 | Maven 日志、只读 HTTP 探测、临时 PostgreSQL 18.4 和本机性能采样 |

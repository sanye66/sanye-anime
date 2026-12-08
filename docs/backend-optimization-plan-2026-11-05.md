# sanye_anime 后端测试问题优化方案（2026-11-05）

| 项目 | 内容 |
| --- | --- |
| 文档版本 | v1.7 |
| 文档状态 | 基线 |
| 唯一基准 | 是（本轮后端测试问题的修复顺序、改动边界、验收与回滚方案） |
| 测试报告 | [后端测试报告（2026-11-05）](./backend-test-report-2026-11-05.md) |
| 测试用例 | [PC 与安卓前后端分功能测试用例](./pc-android-test-cases.md) |
| 差距登记 | [差距登记表](./gap-register.md) |
| 更新时间 | 2026-11-06 |

## 1. 方案目标

本方案把测试报告中的问题转换为可执行优化项。目标是：

1. 让非法请求稳定返回参数错误，恢复接口错误率与监控语义。
2. 收敛首页 `tab` 的接口契约、实现和缓存行为。
3. 把真实来源、真实数据库和管理端高风险模块纳入可重复测试门禁。
4. 消除 Java 21 构建入口、弃用 API 和 Mockito Agent 的升级风险。
5. 在不改变当前已有良好延迟表现的前提下，建立长尾和容量复测机制。

本轮测试中，本机核心读接口 P95 均低于 200 ms，因此暂不进行缓存层重写、数据库拆分或播放器接口重构。优化重点放在正确性、可观测性和回归保障。

## 2. 优化原则

- **先修契约，再补功能**：错误码和 `tab` 语义不清时，不继续扩展调用方行为。
- **一次只改一个主要变量**：参数异常处理器与首页分类逻辑分开提交、分开验证。
- **真实证据与固定夹具分开**：PR 使用稳定夹具，真实来源和独立数据库进入独立集成任务。
- **不以放宽阈值解决失败**：禁止通过提高超时、吞掉异常或把错误改成成功来关闭问题。
- **不以测试数量代替覆盖质量**：新增测试必须绑定明确错误码、状态、副作用和恢复路径。
- **外部环境允许阻塞但不能隐身**：外部来源失败时保留站点、时间、网络和原始错误，状态记为 `阻塞/失败/未执行`。

## 3. 问题与目标状态

| 来源 | 当前问题 | 目标状态 |
| --- | --- | --- |
| `BE-ISSUE-001` / `GAP-024` | `page=abc`、`size=abc`、`broadcastYear=abc`、非数字作品 ID 返回 HTTP 500／`5001` | 返回参数错误；HTTP 状态与接口约定一致，业务码为 `1001` |
| `BE-ISSUE-002` / `GAP-024` | `FEATURED`、`JV`、`MOVIE`、`INVALID` 返回相同内容 | `tab` 有明确枚举、过滤或兼容语义；非法值可预测 |
| `BE-RISK-001` / `GAP-025` | 真实来源、媒体导入和 PostgreSQL 专项默认跳过 | 受控夹具门禁与真实环境专项分离，发布候选显式执行后者 |
| `BE-RISK-002` | 管理后端 5 个模块无自身测试 | 业务模块至少具备核心权限、状态和数据边界测试 |
| `BE-RISK-003` / `BE-RISK-005` | Maven 默认 Java 17；Mockito Agent 未来不兼容 | 所有入口统一 Java 21；测试 agent 配置稳定 |
| `BE-RISK-004` | 弃用 API 和未检查类型告警 | 无高优先级告警；保留的告警有明确理由和升级任务 |
| `BE-RISK-006` | JaCoCo 阈值没有覆盖全部模块 | 明确各模块覆盖率口径，不使用空阈值制造“门禁通过” |

## 4. 优化工作包

### OP-01 参数绑定异常统一映射

| 项目 | 内容 |
| --- | --- |
| 执行顺序 | 第一优先，阻断下一后端候选 |
| 对应问题 | `BE-ISSUE-001`、`GAP-024` |
| 涉及文件 | `sanye-server-web/src/main/java/com/sanye/anime/sanye_core/exception/GlobalExceptionHandler.java`、`HttpContractTest.java` 及必要的 Controller 切片测试 |
| 主要工作 | 为 `MethodArgumentTypeMismatchException` 增加参数错误处理；核对 `BindException`、请求体解析失败、缺失参数是否同样落入通用异常 |
| 安全要求 | 响应不包含未经处理的完整输入值、内部类名或栈信息；日志只保留参数名、请求编号和必要的安全摘要 |
| 预期行为 | 非法路径 ID、分页、年份、季度、季数和类型筛选返回参数错误；合法请求行为不变 |

建议新增回归用例：

| 用例编号 | 请求 | 预期 |
| --- | --- | --- |
| `BE-ERR-001` | `GET /api/v1/anime/not-a-number` | 参数错误，业务码 `1001` |
| `BE-ERR-002` | `GET /api/v1/anime?page=abc` | 参数错误，业务码 `1001` |
| `BE-ERR-003` | `GET /api/v1/anime?size=abc` | 参数错误，业务码 `1001` |
| `BE-ERR-004` | `GET /api/v1/anime?broadcastYear=abc` | 参数错误，业务码 `1001` |
| `BE-ERR-005` | `GET /api/v1/anime?broadcastQuarter=abc` | 参数错误，业务码 `1001` |
| `BE-ERR-006` | 合法 ID、分页和筛选组合 | 仍返回 HTTP 200、业务码 0 |
| `BE-ERR-007` | 未知异常 | 仍返回 `5001`，不能因新增处理器被误映射 |

验收命令：

```powershell
. .\sanye_deploy\use-local-toolchain.ps1
mvn -B -f .\sanye_server\pom.xml -pl sanye-server-web -am test
mvn -B -f .\sanye_server\pom.xml test
```

完成标准：

- 所有新增负向用例通过。
- 现有 `HttpContractTest` 和 `5001` 未知异常测试不退化。
- 请求编号仍可追踪且响应不泄露内部信息。
- 直接运行中的服务或受控测试服务实测结果与测试一致。

回滚方式：

- 单独回滚参数异常处理提交。
- 不回滚同一批次中未依赖该行为的其他优化。
- 回滚后确认旧测试仍可编译，并在差距登记恢复 `GAP-024` 的未修复状态。

### OP-02 首页 `tab` 契约收敛

| 项目 | 内容 |
| --- | --- |
| 执行顺序 | 第一优先，需产品/接口契约确认 |
| 对应问题 | `BE-ISSUE-002`、`GAP-024` |
| 涉及文件 | `AnimeController.java`、`AnimeCatalogService.java`、`HomeAggregationService.java`、`api-contract.md` 和对应测试 |
| 当前事实 | 客户端只发送 `FEATURED`；服务端接收字符串并用于缓存键，但目录服务忽略该值 |

先完成契约选择，禁止直接猜实现：

| 方案 | 适用条件 | 改动 | 风险 |
| --- | --- | --- | --- |
| A. 正式支持 `FEATURED/JV/MOVIE` | 产品确认这三个入口仍有业务意义 | 为三个值定义明确内容；非法值返回参数错误；缓存键使用规范化枚举 | 需要内容分类规则和额外查询验收 |
| B. 只支持 `FEATURED` | 当前客户端和产品范围只需要一个首页聚合 | 非法值或旧值返回参数错误，或记录兼容映射并更新契约 | 可能影响仍调用 `JV/MOVIE` 的外部客户端 |
| C. 保留字符串但声明无行为差异 | 必须继续兼容旧调用方 | 契约明确三种值等价，避免宣传不同内容 | 接口语义含糊，不推荐长期保留 |

推荐先选 A 或 B，不推荐 C。无论选择哪项，必须保证：

- `tab` 使用明确的允许值集合；大小写和空值行为有测试。
- 缓存键与允许值一致，非法值不生成无效缓存项。
- `FEATURED` 当前返回内容和排序不回归。
- PC 首页现有调用不需要同步修改，除非契约明确升级版本。

验收用例：

| 用例编号 | 场景 | 预期 |
| --- | --- | --- |
| `BE-HOME-001` | `FEATURED` | 保持当前首页分区和作品顺序 |
| `BE-HOME-002` | `JV` | 按契约返回对应内容或明确兼容映射 |
| `BE-HOME-003` | `MOVIE` | 按契约返回对应内容或明确兼容映射 |
| `BE-HOME-004` | `INVALID`、空值、错误大小写 | 按契约返回参数错误或规范兼容结果 |
| `BE-HOME-005` | 三种有效值并发和缓存失效 | 不串数据、不产生错误缓存 |

验收命令：

```powershell
. .\sanye_deploy\use-local-toolchain.ps1
mvn -B -f .\sanye_server\pom.xml -pl sanye-server-anime -am test
pnpm e2e:ci
pnpm docs:check
```

回滚方式：

- 回滚控制器、服务层和契约文档的同一功能提交。
- 保留新增的测试或将其标记为待契约确认，不能删除复现证据。

### OP-03 建立真实环境测试配置

| 项目 | 内容 |
| --- | --- |
| 执行顺序 | 第二优先 |
| 对应风险 | `BE-RISK-001`、`GAP-025` |
| 目标 | 让真实来源、真实媒体导入和 PostgreSQL 专项可重复执行，同时不拖慢普通 PR 门禁 |

建议增加两个逻辑配置，不新增云服务：

1. **测试数据库配置**：启动临时 PostgreSQL，执行 Flyway，运行收藏/进度并发测试，结束后关闭实例并保留日志。
2. **真实来源配置**：仅在显式环境变量或系统属性开启时访问外部搜索、订阅和媒体页面；失败时记录站点、时间、网络、状态和请求编号。

建议入口：

```powershell
# PR / 本地快速门禁
mvn -B -f .\sanye_server\pom.xml test

# PostgreSQL 专项
# 通过 SANYE_FAVORITE_TEST_DB_URL 指向独立测试库
mvn -B -f .\sanye_server\pom.xml -pl sanye-server-favorite -am test

# 真实来源专项
mvn -B -f .\sanye_server\pom.xml -pl sanye-server-search -am `
  -Dsanye.search.live=true -Dsanye.subscription.live=true test

# 真实媒体导入专项
mvn -B -f .\sanye_server\pom.xml -pl sanye-server-anime -am `
  -Dsanye.media.live=true test
```

执行规则：

- 每个真实来源用例最多重试一次，仅用于瞬时网络错误；超时、验证码、站点改版和持续失败必须保留为失败。
- 真实来源任务按定时或手动发布门禁执行，不作为每个 PR 的必过项。
- PostgreSQL 测试必须使用临时集群或专用数据库，不能使用用户桌面数据库。
- 测试日志不保存完整媒体临时地址、Cookie、账号或请求头秘密。

完成标准：

- 测试环境从零启动后，6 个当前条件跳过项可直接执行。
- 临时数据库失败时能看到迁移或 SQL 错误，不显示为“全部跳过”。
- 真实来源失败与客户端契约失败能分开判读。

### OP-04 补齐管理后端模块测试和覆盖率

| 项目 | 内容 |
| --- | --- |
| 执行顺序 | 第二优先 |
| 对应风险 | `BE-RISK-002`、`BE-RISK-006`、`GAP-025` |
| 当前事实 | `sanye_admin_app` 有 43 项测试；其余 5 个模块显示 `No tests to run` |

按风险分配测试，不要求每个样板类写形式化测试：

| 模块 | 首批重点 |
| --- | --- |
| `sanye_admin_common` | 敏感字段序列化、日志脱敏、Redis 缓存和会话吊销工具 |
| `sanye_admin_system` | 用户、角色、菜单和数据范围的权限边界 |
| `sanye_admin_framework` | Token 生命周期、会话失活、密码校验、安全配置和数据源配置 |
| `sanye_admin_quartz` | 任务权限、状态流转、重复触发、失败重试和并发互斥 |
| `sanye_admin_generator` | 生成器字段白名单、路径边界和模板输出 |

覆盖率策略：

1. 先给管理后端接入 JaCoCo 并生成基线，不直接设置猜造阈值。
2. 对安全、权限、会话和数据写入模块设置不低于现有风险门禁的阈值。
3. 对纯配置、生成的样板类和不可达异常允许排除，但排除项必须可审计。
4. 新模块不得继承父级 0 阈值而不说明原因。

验收命令：

```powershell
. .\sanye_deploy\use-local-toolchain.ps1
mvn -B -f .\sanye_admin_server\pom.xml test
mvn -B -f .\sanye_server\pom.xml test
```

完成标准：

- 有业务逻辑的管理模块不再显示 `No tests to run`。
- 权限拒绝、会话吊销、任务重复触发和敏感数据失败路径至少有独立断言。
- 管理后端覆盖率结果能与测试报告绑定。

### OP-05 统一 Java 21 构建入口与测试 Agent

| 项目 | 内容 |
| --- | --- |
| 执行顺序 | 可与 OP-03/04 并行 |
| 对应风险 | `BE-RISK-003`、`BE-RISK-004`、`BE-RISK-005` |
| 涉及范围 | Maven 父 POM、Surefire、构建脚本、CI workflow |

主要工作：

1. 增加统一后端测试入口，自动加载 `sanye_deploy/use-local-toolchain.ps1`，执行前打印 Java/Maven 版本。
2. CI 和本地命令都显式使用 Java 21，禁止依赖调用 Shell 时的默认 `JAVA_HOME`。
3. 按 Mockito 官方方式通过 Surefire Java Agent 加载 Mockito，合并 JaCoCo `argLine` 时避免覆盖。
4. 对 Spring Boot 4 中标记弃用的 `EnvironmentPostProcessor`、Quartz 弃用 API 和未检查类型进行兼容性修复。
5. 不以 `@SuppressWarnings` 隐藏可修复问题；确需保留时写明原因和升级条件。

建议验收：

```powershell
.\sanye_deploy\use-local-toolchain.ps1
mvn -version
mvn -B -f .\sanye_server\pom.xml test
mvn -B -f .\sanye_admin_server\pom.xml test
```

完成标准：

- Maven 显示 Java 21。
- 无 Mockito 动态 Agent 兼容告警。
- 新增代码无未审查的弃用/未检查类型告警。
- JaCoCo 覆盖率与测试结果仍能同时生成。

### OP-06 完整运行栈联调与发布门禁

| 项目 | 内容 |
| --- | --- |
| 执行顺序 | 契约和测试改动通过后 |
| 前置条件 | PostgreSQL、Redis、RabbitMQ、Elasticsearch、网关和全部业务服务可同时启动 |
| 目标 | 补齐本轮未执行的标准网关、管理端和中间件链路 |

执行范围：

1. 启动标准本地栈，核对端口、健康检查和数据库迁移。
2. 运行 `smoke-local.ps1`、接口体检、故障注入和管理端登录/权限闭环。
3. 对首页、目录、详情、搜索、收藏和继续观看执行错误码与权限探测。
4. 对管理端内容修改、发布、下架和搜索索引联动执行端到端闭环。
5. 保存服务日志、请求编号、响应摘要和清理结果。

完成标准：

- 所有必需服务健康，不用桌面三服务替代标准栈。
- 参数错误、未知资源、未授权和依赖故障返回不同状态。
- 管理端更新后公开数据与索引收敛。
- 全过程无新增秘密、临时地址或用户数据进入提交文件。

### OP-07 性能长尾和容量基线

| 项目 | 内容 |
| --- | --- |
| 执行顺序 | 功能稳定后 |
| 当前证据 | 本机核心接口 P95 4.6–27.7 ms，错误 0；详情首轮出现一次 348.7 ms 长尾，100 次复核未复现 |
| 目标 | 保留低延迟结果，同时能够识别真实回归和长尾 |

执行方式：

1. 固定机器、数据量、并发、预热方式和接口参数。
2. 每个核心接口至少 3 轮、每轮 20 次，记录 p50、p95、p99、最大值、失败数和请求编号。
3. 对比最近一次已接受基线；没有绝对阈值时，P95 回退超过 10% 视为回归。
4. 同时记录数据库查询数、连接池等待、缓存命中和 JVM GC。
5. 外部来源耗时单独归类，不混入本机接口预算。

当前建议门禁：

| 指标 | 门禁 |
| --- | --- |
| 核心读接口 | P95 ≤200 ms，业务错误率 0% |
| 详情长尾 | 每轮记录 P99 和最大值；持续超过 200 ms 需定位查询、GC 或资源竞争 |
| 多来源搜索 | 整体 ≤30 秒，保留快源、超时、取消和部分失败状态 |
| 首页缓存 | 并发未命中只允许一次回源 |
| 生产容量 | 必须使用独立压测环境，不能使用本机桌面结果代替 |

## 5. 执行批次

| 批次 | 范围 | 依赖 | 预计工作量 | 出口 |
| --- | --- | --- | --- | --- |
| 批次 1 | OP-01、OP-02 | 首页 `tab` 契约确认 | 1–2 人日 | 参数错误和首页契约测试通过 |
| 批次 2 | OP-03、OP-04 | 临时 PostgreSQL/可选外部网络 | 2–4 人日 | 真实环境专项可重复，管理模块有测试 |
| 批次 3 | OP-05 | Maven/Surefire 配置确认 | 0.5–1 人日 | Java 21 与测试 Agent 统一 |
| 批次 4 | OP-06 | 中间件、全部服务和 Docker 或等价环境 | 1–2 人日 | 完整网关联调和发布门禁通过 |
| 批次 5 | OP-07 | 功能稳定、固定数据量 | 0.5–1 人日 | 性能长尾和容量基线登记 |

工作量为执行建议，不替代实际排期；外部来源和 Docker 阻塞期间，批次 1、2 的本地可控部分仍可继续。

## 6. 提交拆分建议

每个提交只完成一个可验证目标：

1. `fix(server-web): map binding failures to parameter errors`
2. `test(server-web): cover invalid path and query bindings`
3. `fix(server-anime): enforce home tab contract`
4. `test(server-anime): cover home tab values and cache isolation`
5. `test(server-favorite): add isolated PostgreSQL integration entry`
6. `test(admin): add security and session module regressions`
7. `chore(build): align Maven with Java 21 and Mockito agent`
8. `test(server): add long-tail latency baseline`

不得把代码修复、无关格式化、依赖升级和文档重写混在同一提交。

## 7. 合并与发布标准

### 7.1 合并前

- `mvn -B -f sanye_server/pom.xml test` 通过。
- `mvn -B -f sanye_admin_server/pom.xml test` 通过。
- 新增参数错误和首页契约测试通过。
- `pnpm docs:check` 通过。
- `git diff --check` 无实质错误。

### 7.2 发布候选

- OP-01、OP-02 已完成并关闭 `GAP-024`。
- OP-03、OP-04、OP-05 至少完成可执行版本；外部阻塞项单独登记。
- 完整网关、接口体检、故障注入和管理端闭环通过。
- 真实来源失败、跳过和未执行范围有证据。
- 性能 P95、长尾、错误率和资源指标在同一代码与数据状态下采样。

## 8. 风险与回滚

| 风险 | 触发条件 | 缓解与回滚 |
| --- | --- | --- |
| 参数错误映射改变客户端兼容 | 客户端依赖 HTTP 500 或未处理异常 | 先同步接口契约和前端错误处理；异常处理器独立提交，可单独回滚 |
| 首页 `tab` 行为变化 | 旧调用方使用 `JV/MOVIE` | 先确认契约；`FEATURED` 保持原行为，其他值按版本或兼容开关迁移 |
| 真实来源测试不稳定 | 第三方站点改版、验证码或网络波动 | PR 使用夹具；真实来源单独定时任务；保留原始错误，不用放宽断言掩盖 |
| PostgreSQL 专项污染用户数据 | 错连桌面或开发库 | 只允许临时集群/专用数据库；连接前校验数据库标识；测试后关闭实例 |
| Mockito Agent 配置覆盖 JaCoCo | Surefire `argLine` 被替换 | 合并 `argLine`，在测试报告中同时检查 agent 与覆盖率 |
| 性能优化扩大范围 | 将本机短样本误当生产容量 | 只先做可观测和回归门禁，独立压测后再改架构 |

## 9. 完成定义

本优化方案完成需同时满足：

- `GAP-024` 关闭：非法参数和首页 `tab` 行为有明确契约及回归。
- `GAP-025` 关闭：真实环境专项有独立入口，管理高风险模块有测试，Java 21/Mockito/覆盖率门禁可执行。
- 双后端全量测试、完整运行栈检查、性能基线均有新证据。
- 所有通过数字绑定分支、文件状态、测试环境和执行时间。
- 未完成项继续使用 `阻塞/待环境/未执行`，不能由部分通过推导整体完成。

## 10. 执行进度（2026-11-06）

| 工作包 | 状态 | 结果与证据 |
| --- | --- | --- |
| OP-01 | 已完成 | `MethodArgumentTypeMismatchException`、`BindException`、`HandlerMethodValidationException`、请求体解析失败和缺失参数统一映射为 HTTP 400／业务码 `1001`；只记录参数名、请求编号和异常类型，不记录原值。`HttpContractTest` 15/15，实际动漫接口 `page=abc`、非数字路径和非法 `tab` 契约测试通过；未知异常仍为 `5001` |
| OP-02 | 已完成 | 按方案 A 正式支持 `FEATURED/JV/MOVIE`：`FEATURED` 保持现有全量结果，`JV` 排除剧场版，`MOVIE` 仅剧场版；输入大小写和首尾空白规范化，非法值在缓存与目录访问前返回 `1001`。缓存键统一为大写枚举，内容导入同步失效三个标签；目录、缓存隔离和真实 HTTP 契约测试通过。`pnpm e2e:ci` 30 个脚本全部通过；同时按 D-041 修正旧安卓轨道用例对已移除字幕入口的断言 |
| OP-03 | 已完成可执行入口 | 新增 `sanye_deploy/backend-test.ps1` 与手动工作流 `.github/workflows/backend-integration.yml`。2026-11-06 实际执行真实搜索/订阅专项 63/63、真实媒体导入专项 100/100，均无跳过；独立 PostgreSQL 18.4 临时库执行收藏与并发专项 17/17，覆盖 Flyway V3→V4、回退/归零和并发唯一写入，测试后集群已停止 |
| OP-04 | 已完成 | 5 个管理子模块均新增独立测试，管理后端从 43 项增至 77 项；管理后端全部模块接入 JaCoCo，阈值按实测非零基线设置。当前指令覆盖率为 app 32.23%、common 3.68%、system 0.81%、framework 4.32%、generator 9.40%、quartz 21.37%，全部门禁通过。排除规则只覆盖应用入口、模型和配置样板，结果保存在各模块 `target/site/jacoco` |
| OP-05 | 已完成 | 新增统一测试入口，自动加载 Java 21.0.12 并打印 Java/Maven 版本；Surefire 合并 JaCoCo `argLine` 与 Mockito 5.20 Agent。Spring Boot 4 环境后处理器、RabbitMQ confirm、Jackson 3 字符串读取和 Spring 7 事务测试装配已迁移；管理端完成泛型响应、Commons Lang 字符串 API、线程工厂、URI 转换和正则调用迁移。缓存配置移除弃用的 `CachingConfigurerSupport` 和 `RedisCacheManager.create`，监控改用 `serverCommands()`；公共 Redis 键枚举改用分批 `SCAN`，在线会话读取按每批 200 个键使用 `multiGet`，单批损坏时逐条隔离并清理，批量删除使用非阻塞 `UNLINK` |
| OP-06 | 本地完整业务栈通过／外部中间件待环境 | 实际启动 10 个端口：网关、8 个业务服务和管理端。管理端补 `CacheManager`、Spring Security 7 非空权限集合、FastJson 派生权限排除和坏会话隔离后，登录、令牌读取、24 个管理路由全部成功。完整冒烟为 76 通过、1 项 ES 命中跳过、0 失败。RabbitMQ 与 Elasticsearch 未启动，XXL-JOB 未配置，故障注入及标准 Docker 全栈仍待环境 |
| OP-07 | 本地全接口采样通过／容量未执行 | 10 并发、每场景每轮 20 次、3 轮执行 60 个场景、3600 次请求，失败 0，P95 最大 34.2 ms、最大响应 37.4 ms；XXL-JOB 两项以 `PERF_EXCLUDE` 排除。核心 11 场景 660 请求复测及相对基线检查无回归。首页和收藏 DELETE 各出现一次单轮约 0.9–1.5 秒长尾，独立 3×50 复测均未复现。连接池、GC 与生产容量仍未采集 |

本轮双后端验证：共享后端标准门禁 359 项中 353 通过、6 项按 Live 条件跳过、0 失败；管理后端 77/77 通过；本地全链路冒烟 76 通过、1 跳过、0 失败。性能工具 7/7 与启动脚本 1/1 回归通过；完整本地 API 采样 60 个场景 3600 次请求全部成功。证据见 `.runtime/backend-server-gateway-final-20261106.log`、`.runtime/admin-full-final-dashboard-concurrency-20261106.log`、`.runtime/smoke-local-continued-dev-20261106.log`、`.runtime/performance-full-local-final-20261106.json`、`.runtime/performance-favorites-3x50-20261106.json`、`.runtime/performance-local-core-baseline-check-robust-20261106.json`、`.runtime/backend-postgres-auto-final-20261106.log` 和 `.runtime/backend-live-optimized-20261106.log`。

## 更新记录

| 日期 | 版本 | 变更 | 依据 |
| --- | --- | --- | --- |
| 2026-11-06 | v1.7 | 在线会话、停用撤销和角色权限刷新改为分批读取；坏 JSON 隔离清理，批量删除使用 `UNLINK`；仪表盘三类下游统计并行聚合；管理端更新为 77/77、零弃用/零未检查告警 | 管理后端全量日志、批量会话与仪表盘并发定向回归、JaCoCo XML |
| 2026-11-06 | v1.6 | 管理缓存配置迁移到 Spring 7/Spring Data Redis 4 现行 API；显式服务器命令与公共 `SCAN` 替换 `KEYS`；管理端测试更新为 71/71、零弃用/零未检查告警 | 管理后端全量日志、JaCoCo XML、定向 Redis 回归、性能工具与启动脚本 |
| 2026-11-06 | v1.5 | 启动完整本地业务栈；修复管理端缓存、认证权限集合和坏会话隔离；全链路冒烟与 60 场景 3600 请求性能采样通过 | 10 个运行端口、管理 24 路由、管理 64 项测试、冒烟 76/76、全接口性能 JSON |
| 2026-11-06 | v1.4 | 修复网关 Netty 混装、Gateway 5 路由命名空间和 PostgreSQL 启动等待；完成核心本地栈 11 场景 660 请求采样与基线复测 | 依赖树、网关 24/24、共享后端 359 项、核心路由探测、3×20 与 3×50 性能结果 |
| 2026-11-06 | v1.3 | OP-07 增加默认 3 轮采样、10% P95 基线回归判定、请求编号和断网阻断验证；真实栈样本仍待环境 | `performance-runner.mjs`、`performance-stats.test.mjs`、断网冒烟 JSON、Docker 与端口检查 |
| 2026-11-06 | v1.2 | 管理后端补至 59 项并刷新覆盖率；共享和管理后端编译告警清零；更新最终测试与证据入口 | 双后端 Maven 全量测试、显式弃用/告警编译、JaCoCo XML |
| 2026-11-06 | v1.1 | 登记 OP-01 至 OP-05 的实现与测试结果；首页契约选择方案 A；专项入口实际执行；OP-06、OP-07 按真实环境阻塞 | 双后端全量测试、真实来源、独立 PostgreSQL 18.4、端口与 Docker 检查 |
| 2026-11-05 | v1.0 | 根据后端测试报告建立参数错误、首页契约、环境专项、管理测试、构建工具链、完整联调和性能长尾七个优化工作包 | [后端测试报告（2026-11-05）](./backend-test-report-2026-11-05.md)、`GAP-024`、`GAP-025` |

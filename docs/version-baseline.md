# sanye_anime AI PC 客户端技术版本基线

| 项目 | 内容 |
| --- | --- |
| 文档版本 | v0.22 |
| 文档状态 | 基线（按当前本机工具链执行兼容性验证） |
| 适用范围 | Spring 服务端、Vue 客户端、RuoYi 管理平台和基础设施 |
| 关联文档 | [产品总体架构](../product/overall-architecture.md)、[技术架构](./technical-architecture.md)、[开发计划](./development-plan.md)、[决策记录](./decision-log.md)、[差距登记表](./gap-register.md) |
| 更新时间 | 2026-11-06 |

更新记录：2026-11-06，v0.22，完成管理端会话与仪表盘性能优化。`RedisCache.getCacheObjects(...)` 每批读取 200 个键，坏 JSON 隔离清理，集合删除使用非阻塞 `UNLINK`；仪表盘三个独立下游统计使用 Java 21 虚拟线程并行，执行器随 Bean 关闭。管理后端 77/77、26 个测试模块 0 失败、显式弃用/未检查告警为 0；完整本地栈沿用 v0.20 的 10 端口和 3600 请求证据。

更新记录：2026-11-06，v0.19，修复 Spring Cloud Gateway 5 的 Netty 混装。删除父 POM 对 Netty `4.1.137.Final` 的覆盖，恢复 Spring Boot 4.0.9 管理的 `4.2.19.Final`，使 Reactor Netty 1.3.8 可加载 `MultiThreadIoEventLoopGroup`。网关路由配置迁移到 `spring.cloud.gateway.server.webflux.routes`；全量共享后端 359 项中 353 通过、6 项条件跳过、0 失败，11 个核心场景 660 次运行态请求全部成功。

更新记录：2026-11-05，v0.18，完成 WP-09 当前工具链最终复核。Node.js 26.5.0、pnpm 10.15.0、Java 21.0.12、Maven 3.9.16 与当前 Android SDK 下，主服务 12 模块 347 项（341 通过、6 项既有跳过）、管理服务 43/43、Android 29 套 179 项（177 通过、2 项既有跳过）、`lintDebug`、debug/release 构建与资源一致性均通过。Android 最低 API 为 29，最终门禁修复 `SensitiveDataPolicy` 使用 API 33 才支持的 `URLDecoder.decode(String, Charset)`；当前 APK 是构建产物，不是签名发布候选。

更新记录：2026-11-04，v0.17，两套后端完成 Spring Boot 4 迁移：Spring Boot 4.0.9、Spring Framework 7.0.10、Spring Cloud 2025.1.4、Spring Cloud Alibaba 2025.1.0.0，Gateway 使用 `spring-cloud-starter-gateway-server-webflux`，管理后端使用 MyBatis Spring Boot 4.1.0、PageHelper 4.1.1、springdoc 3.2.0 与 `druid-spring-boot-4-starter`。主服务 340 项、管理服务 43 项 Maven 测试通过；旧 Spring Framework 6.2 严重漏洞豁免已删除。

更新记录：2026-10-26，v0.16，将三个前端工程的 Vite 固定版本升至 6.4.4、桌面与桌宠 Electron 升至 44.9.1，并将间接依赖 undici 统一到 7.30.1，消除本轮 pnpm 审计中有修复版本的高危阻断。类型检查、前端构建与桌面源码回归已通过；新 Electron 发行二进制的本机包级验收及远端 CI 结果另行登记，不以依赖版本更新推断发行物可用。

## 本轮版本补充（2026-10-13）

本机工具链保持 Java 21.0.12。云端 CI 与候选编译统一使用已登记的 Microsoft JDK 21.0.11，候选材料记录实际版本；编译器白名单仅含这两个精确补丁，运行镜像另由摘要锁定。源码回归通过不等同目标运行时验收。

恢复工具的固定 MinIO JavaScript SDK 从 8.0.6 升至 8.0.7，其上游更新 XML 解析依赖，实时 pnpm 审计移除一条对应中等告警。其余跨主版本依赖和 Spring 框架风险未通过盲目覆盖版本处理，仍见[差距登记](./gap-register.md)。

更新记录：2026-10-13，v0.15，登记云端候选编译补丁白名单和 MinIO 安全补丁；依据父配置、候选工具、锁文件、实时审计与[评审记录](./document-review.md)。


## 当前核对（2026-09-10）

本次按当前工具链重新执行前端与双后端基础回归，结果见[当前审计](./current-status-audit.md)。工作区包含未提交变更，HEAD 不是全部被测源码的版本标识；候选发布须另外固定干净提交、锁文件、镜像摘要与配置版本。

更新记录：2026-09-10，v0.9，按当前代码与进度校正本文事实或证据范围；依据上述源码、任务与审计引用。

更新记录：2026-09-10，v0.10，交付分支按 [Trivy 运行](https://github.com/sanye66/sanye-anime/actions/runs/34459216085) 修正 Tomcat 与 RabbitMQ 客户端安全补丁：两套后端统一 Tomcat 10.1.59（修复下限 10.1.58 的 Maven Central 构件返回 404，10.1.59 可下载），业务后端 AMQP 客户端 5.33.1；桌面打包链统一 electron-builder/Squirrel 26.15.3，保留签名补丁。CI 使用下载源可用的 Microsoft JDK 21.0.11，本机及候选严格版本仍为 21.0.12，详见 [CI/CD](./ci-cd.md)。

更新记录：2026-09-21，v0.11，桌面打包链维持 `electron-builder` 26.15.3 并保留 Squirrel：临时安装器先签名后执行的补丁由 `patches/app-builder-lib@26.15.3.patch`（`packager.signIf`）承载，签名失败直接终止；26.0.12 依赖的 `app-builder-lib <26.15.0` 及 `tar`、`builder-util-runtime` 存在 high/critical 告警，不能通过 `pnpm audit --audit-level high`。原因、补丁边界和依赖升级复核要求见[本地桌面专项](./local-desktop.md)。两套后端 Tomcat 10.1.59 与 AMQP 客户端 5.33.1 维持 v0.10 结论。

更新记录：2026-09-21，v0.12，按交付分支 Trivy 结果修正业务后端两个传递依赖：AMQP 客户端 5.33.1 → 5.34.0（CVE-2026-75516，高），Bouncy Castle `bcprov-jdk18on` 1.84 → 1.85（CVE-2026-8763 严重、CVE-2026-13506 高）。两个目标版本均经 Maven Central 确认可下载；升级后 `mvn -f sanye_server/pom.xml test` 通过，`mvn dependency:tree -Dincludes=org.bouncycastle:*,com.rabbitmq:*` 确认解析为 1.85 与 5.34.0。Tomcat 10.1.59 维持 v0.10 结论；远端 Trivy 复跑结果以交付分支 CI 为准。

更新记录：2026-10-10，v0.13，按交付分支 Trivy 结果把 Jackson 由 2.21.5 升到 2.21.7（CVE-2026-89407、CVE-2026-89425，均为高；报告给出的修复版本为 2.18.11／2.21.7／2.22.3），两套后端各改一处属性：`sanye_server` 的 `jackson-bom.version`、`sanye_admin_server` 的 `jackson.version`。本机 `mvn -B -ntp -f sanye_server/pom.xml test` 与 `mvn -B -ntp -f sanye_admin_server/pom.xml test`（JDK 21.0.12）均 BUILD SUCCESS，`dependency:list` 回读 `jackson-core`／`jackson-databind` 为 2.21.7。升级后剩余的 2 条严重命中——`spring-webmvc` CVE-2026-47884 与 `spring-webflux` CVE-2026-47890——只在 Spring Framework 7.x 线修复，而 6.2.x 线已到 6.2.19 仍无回补版本，故按登记式豁免写入 [sanye_deploy/audit-exemptions.json](../sanye_deploy/audit-exemptions.json)（`reviewBy` 2027-01-10），随 Spring Boot 4.x 迁移一并消除；Tomcat 10.1.59、AMQP 客户端 5.34.0 与 Bouncy Castle 1.85 维持 v0.10／v0.12 结论。

更新记录：2026-10-10，v0.14，按 `文件系统漏洞门禁` 首次远端判定结果（5 条唯一命中：严重 4／高 1）补一轮依赖修正。`org.jsoup:jsoup` 1.18.3→1.23.2 修 CVE-2026-75140（高，修复版本 1.23.2），三处声明同步：`sanye_server/sanye-server-anime/pom.xml`、`sanye_server/sanye-server-search/pom.xml` 与 `sanye_android/android/app/build.gradle`；安卓侧包内容随之变化，`versionCode` 44→45、`versionName` 5.3→5.4 以便与已交付的 v44 区分，并重建 debug（11,451,490 字节）与未签名 release（2,738,725 字节），`aapt dump badging` 复核 `versionCode 45`／`versionName 5.4`、仅 debug 带 `application-debuggable`。Spring 侧除 CVE-2026-47884 外又暴露两条同批命中：CVE-2026-47890 同时命中 `spring-webmvc` 与 `spring-webflux`、CVE-2026-47892 命中 `spring-webflux`，均按「漏洞 ID ＋ 包名」逐包登记豁免（复核期限同为 2027-01-10）。本机证据：`mvn -B -ntp -f sanye_server/pom.xml test`（jsoup 1.23.2）BUILD SUCCESS、`pnpm test:audit-trivy`（13 通过）、安卓 `gradlew :app:assembleDebug :app:testDebugUnitTest :app:lintDebug :app:assembleRelease`（BUILD SUCCESSFUL，lint 0 error／7 warning，单测 32 项 31 通过 1 跳过 0 失败）。

## 1. 版本选择结论

本项目采用以下兼容基线：

```text
Java 21.0.12 LTS
  -> Spring Boot 4.0.9
  -> Spring Cloud 2025.1.4
  -> Spring Cloud Alibaba 2025.1.0.0
```

Spring Cloud Alibaba `2025.1.0.0` 与 Spring Cloud `2025.1.4` 已作为两套后端的统一基线。RuoYi、MyBatis、Druid、springdoc、Jackson 3 和测试包的 Boot 4 适配由两套父 POM 锁定。

### 1.1 版本状态

| 状态 | 含义 |
| --- | --- |
| `baseline` | 项目默认版本，初始化工程必须使用 |
| `managed` | 由上层 BOM 管理，不允许模块单独覆盖 |
| `pinned` | Docker 镜像或前端依赖必须锁定具体版本 |
| `review` | 需要在正式开发前做兼容性验证 |
| `deferred` | 不进入 MVP，只有满足决策条件后才引入 |

## 2. 服务端版本基线

| 技术 | 版本选择 | 状态 | 版本规则 |
| --- | --- | --- | --- |
| JDK | 21.0.12 LTS | baseline | Java 21 编译目标，当前本机 Microsoft JDK 21.0.12；统一时区和编码 |
| Maven | 3.9.16 | baseline | 与当前本机构建工具保持一致 |
| Spring Boot | 4.0.9 | baseline | 业务后端、管理后端和测试包统一使用 Boot 4；安全补丁由两套父 POM 管理 |
| Spring Cloud | 2025.1.4 | managed | 由 BOM 统一管理，实际 OpenFeign/LoadBalancer 构件为 5.0.4 |
| Spring Cloud Alibaba | 2025.1.0.0 | baseline | 所有微服务使用同一版本 |
| Spring Cloud Gateway | 5.0.4 | managed | 使用 `spring-cloud-starter-gateway-server-webflux`，随 Spring Cloud 2025.1.4 管理 |
| OpenFeign | 随 Spring Cloud 2025.1.x | managed | 不单独指定版本 |
| MyBatis Spring Boot | 4.1.0 | managed | 管理后端使用 MyBatis Starter 4.1.0 与 MyBatis 3.5.19，不使用旧 Boot 3 starter |
| Lombok | 1.18.36+ | review | 必须验证 JDK 21 编译和 IDE 注解处理 |
| Jackson | 业务 2.21.7；管理 Jackson 3.1.7 + annotations 2.21 | managed | 业务后端保留 Jackson 2.21.7 安全补丁；管理后端使用 Boot 4 默认 Jackson 3 数据绑定，脱敏序列化器已迁移到 `tools.jackson.databind.ValueSerializer` |
| Spring Framework | 7.0.10 | managed | 随 Spring Boot 4.0.9 管理；旧 Spring Framework 6.2 三条严重漏洞豁免已从 [audit-exemptions.json](../sanye_deploy/audit-exemptions.json) 删除 |
| jsoup | 1.23.2 | pinned | HTML 元数据解析：`sanye-server-anime`／`sanye-server-search` 的 `pom.xml` 与 `sanye_android/android/app/build.gradle` 各自声明；1.18.3 存在 CVE-2026-75140（高，修复版本 1.23.2） |
| Netty | 4.2.19.Final | managed | 由 Spring Boot 4.0.9 BOM 统一管理，禁止降回 4.1；Reactor Netty 1.3.8 的运行时 API 与网关实测均依赖 4.2 线 |
| Apache HttpCore 5 | 5.4.3 | managed | 微服务父工程统一覆盖 Nacos Client 的传递依赖版本 |
| Commons FileUpload | 1.6.0 | managed | 微服务父工程统一覆盖 OpenFeign 表单支持的传递依赖版本 |
| Bouncy Castle | 1.85 | managed | 微服务父工程统一覆盖 Spring Cloud 的传递依赖版本；1.84 存在 CVE-2026-8763（严重）与 CVE-2026-13506（高） |
| RabbitMQ AMQP 客户端 | 5.34.0 | managed | 微服务父工程按 Spring Boot 的 `rabbit-amqp-client.version` 覆盖；5.33.1 存在 CVE-2026-75516（高） |
| Apache POI | 5.4.0 | managed | 管理后端父工程统一管理，包含 Commons Compress 1.27.1 安全版本 |
| Commons Compress | 1.27.1 | managed | 随 Apache POI 5.4.0 管理，不在业务模块单独覆盖 |
| HikariCP | 随 Spring Boot 4.0.x | managed | 统一连接池配置 |
| Apereo CAS Client | 待定 | review | 与 Spring Boot 4.0、JDK 21 的兼容性验证后锁定；确认 CAS 服务器版本与协议（v3 serviceValidate） |
| LangChain4j | 1.x（待定） | review | 与 Spring Boot 4.0、JDK 21、ES Java Client 的兼容性验证后锁定；包含 spring-boot-starter 与模型适配器 |

### 2.1 服务端基线规则

- 所有 Spring 依赖通过 Spring Cloud Alibaba BOM、Spring Cloud BOM 和 Spring Boot BOM 管理。
- 业务模块的 `pom.xml` 不允许随意覆盖 BOM 中的版本。
- Java 编译目标、测试运行时和 Docker 运行时统一使用 Java 21；本机补丁版本为 21.0.12，CI 与容器的实际补丁版本必须随验证记录登记。
- 2026-09-09 按用户确认切换本机工具链；历史 Java 17 构建记录保留原版本。本轮 Java 21 干净构建与测试结果以 [开发任务清单](./development-tasks.md) 为准。
- 第一个服务启动前必须完成依赖树检查，确认不存在同一组件多个主版本。
- 生产补丁升级必须先在 `dev` 和 `test` 环境验证，再进入 `release`。

## 3. 微服务治理组件

| 技术 | 版本选择 | 状态 | 说明 |
| --- | --- | --- | --- |
| Nacos Server | 3.0.3 | pinned | 注册中心和配置中心统一版本 |
| Nacos Client | 随 Spring Cloud Alibaba 2025.0.0.0 | managed | 不在业务模块手动覆盖 |
| Sentinel Core | 1.8.8 | baseline | 限流、熔断和降级 |
| Sentinel Dashboard | 1.8.8 | pinned | 仅管理环境部署，生产访问受限 |
| Spring Cloud LoadBalancer | 随 Spring Cloud 2025.0.x | managed | 不单独指定版本 |
| Spring Cloud OpenFeign | 随 Spring Cloud 2025.0.x | managed | 服务间调用统一版本 |

### 3.1 Nacos 规则

- Nacos Server 和 Client 不跨大版本混用。
- 配置按 `local`、`dev`、`test`、`staging`、`prod` 分环境管理。
- 敏感信息不明文写入配置文件。
- 配置变更必须有版本、操作人和回滚记录。

### 3.2 Sentinel 规则

- Sentinel 只负责流量治理，不承担业务权限判断。
- 生产规则不能只保存在本地内存，需要有持久化策略。
- 登录、搜索、AI 发送、文件上传和管理操作必须建立独立规则。
- Dashboard 不对公网开放。

## 4. 数据和中间件版本基线

| 技术 | 版本选择 | 状态 | 兼容约束 |
| --- | --- | --- | --- |
| PostgreSQL | 16.x | pinned | 首版不跨 PostgreSQL 大版本升级 |
| PostgreSQL JDBC | 42.7.12 | managed/review | 父工程统一管理，与 JDK 21、PostgreSQL 16 验证 |
| Redis Server | 7.4.x | pinned | 单机开发和生产集群使用同一主版本 |
| Lettuce | 随 Spring Boot 3.5.x | managed | 不混用不同 Redis 客户端 |
| Elasticsearch | 8.17.x | pinned | ES、Kibana 和 Java Client 使用同一小版本 |
| Kibana | 8.17.0 | pinned | Elasticsearch 可视化控制台，与 ES 保持同一小版本 |
| Elasticsearch Java Client | 8.17.x | baseline | 不使用跨主版本客户端 |
| RabbitMQ | 4.1.x | pinned | 使用 Erlang 27.x 运行时 |
| Erlang | 27.x | pinned | 与 RabbitMQ 镜像匹配 |
| MinIO | 固定发布日期镜像 | pinned | 禁止使用 `latest` |

### 4.1 PostgreSQL 规则

- PostgreSQL 16 作为首版稳定基线，不因为开发环境方便直接使用更高主版本。
- 表结构通过迁移脚本管理，禁止手工修改生产表结构。
- 所有核心表必须有创建时间、更新时间和必要的状态字段。
- 数据库连接、事务隔离、备份和恢复在 test 环境先验证。

### 4.2 Redis 规则

- Redis 只做缓存、短期状态、额度和幂等，不作为唯一事实数据源。
- 管理端按模式枚举键必须使用 `SCAN`；禁止在在线请求路径执行阻塞式 `KEYS`。批量删除按批处理并使用 `UNLINK`，避免大集合和同步内存释放造成 Redis 主线程停顿；单键临时状态仍可使用 `DEL`。
- 已知键集合的多对象读取使用有上限的 `multiGet` 批次（当前为 200）；批内反序列化失败必须逐键隔离，不能因单条旧缓存放弃全部有效会话。
- Key 命名、过期时间和数据类型统一登记。
- 额度和幂等使用原子操作。
- 生产环境关闭不必要的高风险命令权限。

### 4.3 Elasticsearch 规则

- Elasticsearch 8.17.x、Kibana 8.17.x 和 Java Client 8.17.x 必须保持同一小版本。
- 使用索引别名完成重建和切换。
- 作品主数据以 PostgreSQL 为准，ES 只保存可重建的搜索副本。
- 升级 ES 前必须做全量索引重建和回滚演练。

### 4.4 RabbitMQ 规则

- RabbitMQ 4.1.x 使用 Erlang 27.x。
- 生产者和消费者都必须携带事件 ID。
- 重试队列、死信队列和消费幂等作为首版必选能力。
- RabbitMQ 升级必须验证消息确认、顺序、重试和死信行为。

### 4.5 MinIO 规则

- MinIO 使用固定发布日期镜像，例如项目初始化时锁定一条经过验证的 `RELEASE.*` 标签。
- 禁止使用 `latest`、浮动日期或未记录来源的镜像。
- 生产 Bucket 默认私有，使用短期签名地址访问。
- 升级前必须验证对象读写、分片上传、删除和权限策略。

## 5. 任务、容器和管理平台版本基线

| 技术 | 版本选择 | 状态 | 说明 |
| --- | --- | --- | --- |
| XXL-JOB Core | 3.1.0 | baseline | 执行器依赖统一版本 |
| XXL-JOB Admin | 3.1.0 | pinned/review | 与执行器保持同版本 |
| Docker Engine | 27.x | pinned | 开发、测试环境统一主版本 |
| Docker Compose | v2.32.x | pinned | 使用 Compose Specification |
| Prometheus | 3.x（待定） | pinned | 指标采集，镜像锁定后登记 |
| Grafana | 11.x（待定） | pinned | 指标看板与告警，镜像锁定后登记 |
| RuoYi-Vue | 3.9.x | review | 管理平台独立锁版本 |
| RuoYi 前端 Node.js | 26.5.0（非 LTS） | pinned | 与当前本机管理平台构建环境一致 |
| Node.js | 26.5.0（非 LTS） | pinned | Vue 客户端和 RuoYi 管理平台统一运行时 |
| pnpm | 10.15.0 | pinned | 前端依赖安装和锁文件统一 |
| Vue | 3.5.13 | pinned/baseline | 三个前端工程统一版本 |
| TypeScript | 5.7.3 | pinned/baseline | 三个前端工程统一类型系统 |
| Vite | 6.4.4 | pinned/baseline | 三个前端工程统一构建工具 |
| Element Plus | 2.14.5 | pinned/baseline | `sanye_admin` 管理前端组件库 |
| Electron | 44.9.1 | pinned/review | `sanye_pet` 桌宠壳层和 `sanye_desktop`；源码回归通过，Windows 包级验收待环境 |
| Playwright | 1.62.1 | pinned/baseline | E2E 测试工具，Node.js 26.5.0 环境 |

### 5.1 PC 客户端形态

`sanye_client` 保持 PC Web 形态：

```text
Vue 3.5.13 + TypeScript 5.7.3 + Vite 6.4.4 + Node.js 26.5.0（非 LTS）
```

`sanye_pet` 是独立 Electron 桌宠，不改变 `sanye_client` 的 PC Web 产品形态。Electron 44.9.1 已通过类型检查和前端生产构建；新版本二进制的多屏、缩放、锁屏唤醒、安装签名、升级和回滚仍按待环境处理。

### 5.2 RuoYi 兼容边界

RuoYi 版本不能直接假定与 Spring Cloud Alibaba 版本共用同一个父工程。首版按管理平台独立构建和部署处理：

- RuoYi 使用自身锁定的 3.9.x 版本线。
- RuoYi 不直接覆盖业务服务的 Spring Cloud BOM。
- 管理平台与业务服务通过明确的业务能力协作。
- 如果采用 RuoYi-Vue-Plus 或其他 Boot 3 分支，必须另建兼容性验证记录，不能混用标准 RuoYi 依赖。

## 6. 版本锁定文件

项目初始化后必须提交以下锁定文件：

| 文件 | 作用 |
| --- | --- |
| `pom.xml` | Java 服务父工程、BOM 和插件版本 |
| `.mvn/wrapper/maven-wrapper.properties` | Maven Wrapper 版本 |
| `package.json` | Vue 客户端和 RuoYi 管理平台前端版本范围 |
| `pnpm-lock.yaml` | 前端完整依赖版本 |
| `compose.yaml` | 本地基础设施镜像标签 |
| `.tool-versions` 或等价文件 | JDK、Node.js、Maven 和 pnpm 版本 |
| `sanye_deploy/images.lock` | 测试和生产镜像摘要或固定标签 |
| `docs/version-record.md` | 每次版本升级的验证结果和回滚记录 |

## 7. 版本升级规则

### 7.1 允许的升级

- 安全补丁升级：发现高危漏洞时可以加急验证。
- 同一小版本内的补丁升级：通过构建、测试和灰度后合并。
- 依赖升级必须关联变更原因、影响范围和验证结果。

### 7.2 需要技术评审的升级

- Spring Boot、Spring Cloud、Spring Cloud Alibaba 主版本或小版本升级。
- PostgreSQL、Redis、RabbitMQ、Elasticsearch、Nacos 的主版本升级。
- RuoYi 大版本升级。
- JDK 21 升级到新的 LTS 大版本。
- 前端框架、构建工具和 Electron 主版本升级。

### 7.3 禁止事项

- 禁止使用 `latest` 镜像。
- 禁止业务模块自行覆盖 BOM 管理的依赖。
- 禁止只在开发机验证后直接升级生产。
- 禁止在同一个发布中同时升级 Spring 基座、数据库和消息中间件主版本。
- 禁止没有回滚方案的生产依赖升级。

## 8. 首次落地验证清单

### 8.1 RuoYi 管理后端当前验证结果

- [x] `sanye_admin_server` 已建立独立 Maven 根工程和 6 个功能模块。
- [x] Java 包名统一为 `com.sanye.admin`，启动类为 `SanyeAdminServerApplication`。
- [x] 历史证据：使用 JDK 17 执行 `mvn -f sanye_admin_server/pom.xml test`，管理后端编译与权限契约测试通过；不替代本轮 Java 21 验证。
- [x] PostgreSQL 初始化脚本、Quartz 初始化脚本和环境变量配置已建立。
- [x] PostgreSQL、Redis、本地 CAS Mock、真实管理登录和权限链路已完成本地联调。
- [x] `sanye_admin` 前端主要 P0 页面已绑定真实管理接口。
- [ ] 正式环境凭据、容器联动、真实 CAS、外部中间件和发布流程仍待环境验收。

- [ ] Java 21、Spring Boot 4.0.9、Spring Cloud 2025.1.4、Spring Cloud Alibaba 2025.1.0.0 可以完成最小服务启动。
- [ ] Nacos 3.0.3 可以完成服务注册和配置读取。
- [ ] Sentinel 1.8.8 可以对 AI 和登录功能生效。
- [ ] PostgreSQL 16、Redis 7.4、RabbitMQ 4.1、Elasticsearch 8.17、MinIO 固定镜像可以通过 Docker 启动。
- [ ] XXL-JOB 3.1.0 Admin 和执行器可以完成一次任务执行。
- [ ] RuoYi-Vue 3.9.x 可以独立启动并完成权限登录。
- [x] 三个前端工程可以使用 pnpm 10.15.0、Vue 3.5.13、TypeScript 5.7.3 和 Vite 6.4.4 完成类型检查与生产构建。
- [x] `sanye_pet` 使用 Electron 44.9.1 完成类型检查与前端生产构建；新二进制系统兼容和安装发布仍待环境。
- [x] 前端直接依赖均固定版本，`pnpm audit --audit-level high` 无已知漏洞。
- [ ] 版本升级和回滚记录模板已经建立。

## 9. 保留的外部验证项

以下项目不能仅靠文档确认，必须在代码、依赖、镜像或外部服务可用后验证，具体出口见 [gap-register.md](./gap-register.md)：

1. Spring Cloud Alibaba 2025.0.0.0 与最终 Spring Boot 3.5.x 补丁版本的启动和构建兼容性。
2. RuoYi-Vue 3.9.x 与独立管理平台部署方式的兼容性。
3. MinIO 具体 `RELEASE.*` 镜像标签和安全扫描结果。
4. Elasticsearch 8.17.x 与最终 Java Client 的启动、索引和重建验证。
5. AI 模型供应商、调用 SDK、模型成本、速率限制和服务协议。
6. 生产 Docker Engine、Compose 和基础设施镜像的安全扫描结果。
7. CAS 服务器（自建或外部）与 CAS Client 的 ticket 校验、单点登出和账号映射验证。
8. LangChain4j 与模型适配器、会话记忆持久化和 ES RAG 检索的启动与流式验证。

## 10. 文档体系版本基线（v0.3）

企业级文档体系完善后，契约类文档作为唯一基准，版本状态如下（详见
[docs/README.md](./README.md) 文档地图与 [document-review.md](./document-review.md) 二轮评审）：

| 文档 | 版本 | 状态 | 唯一基准 |
| --- | --- | --- | --- |
| 工程文档体系总览 docs/README.md | v2.0 | 基线 | 文档地图与闭环模型 |
| 接口与字段契约 api-contract.md | v0.2 | 基线 | 接口/字段/错误码/响应示例 |
| 数据库设计 database-design.md | v1.0 | 基线 | 表/字段/迁移 |
| 安全设计 security-design.md | v1.0 | 基线 | 安全规则/密钥/审计 |
| 环境配置 environment-config.md | v1.0 | 基线 | 环境变量/连接 |
| 测试策略 testing-strategy.md | v1.0 | 基线 | 测试分层/门禁/报告 |
| 质量门禁 quality-gates.md | v1.0 | 基线 | 五道门禁清单 |
| 发布管理 release-management.md | v1.0 | 基线 | 发布检查清单/回滚 |
| CI/CD ci-cd.md | v1.0 | 基线 | 流水线/门禁/产物 |
| 需求追溯矩阵 traceability-matrix.md | v1.0 | 基线 | 需求→任务→测试追溯 |

新增文档维护规则：契约类文档（接口/数据/安全/环境）变更必须同步
[document-review.md](./document-review.md) 评审记录，并更新 docs/README.md 索引。

## 更新记录

| 日期 | 版本 | 变更 | 依据 |
| --- | --- | --- | --- |
| 2026-11-06 | v0.22 | 会话批量读取与 `UNLINK`，仪表盘下游并行聚合；管理后端 77 项 | 管理全量测试、会话与仪表盘并发定向回归、零告警编译 |
| 2026-11-06 | v0.21 | 管理端 Redis 配置、监控和公共键枚举迁移到现行 API；管理后端 71 项 | 管理全量测试、定向 Redis 回归、零告警编译 |
| 2026-11-06 | v0.20 | 验证 Spring Security 7 权限集合、Redis 缓存管理器和 FastJson 会话序列化兼容；管理后端 64 项 | 管理全量测试、登录令牌读写、24 个管理路由、完整性能采样 |
| 2026-11-06 | v0.19 | Netty 恢复 Boot BOM 管理的 4.2.19；修复网关运行时类缺失与 Gateway 5 路由命名空间 | Maven 依赖树、网关测试 24/24、运行中 7 个核心路由、共享后端 359 项测试 |
| 2026-08-21 | v0.4 | 同步当前服务端、基础设施和管理平台版本基线 | 本地联调与文档评审 |
| 2026-08-26 | v0.5 | 固定 Vite、Element Plus、Electron 和 Playwright 当前安全版本，明确 PC Web 与独立桌宠边界 | 三端 `package.json`、`pnpm-lock.yaml`、`pnpm typecheck`、`pnpm build`、`pnpm audit --audit-level high` |
| 2026-08-26 | v0.6 | 将两套后端统一升级到 Spring Boot 3.5.16，并固定 Jackson 2.21.5、PostgreSQL JDBC 42.7.12 安全补丁 | Maven 依赖树、Trivy HIGH/CRITICAL 扫描、两套后端测试 |
| 2026-08-26 | v0.7 | 将 Spring Cloud 升级到 2025.0.3，并统一固定 Netty、HttpCore 5、Commons FileUpload、Bouncy Castle 和 Apache POI/Commons Compress 的安全版本 | Maven 依赖树、Trivy HIGH/CRITICAL 扫描、两套后端测试 |
| 2026-09-09 | v0.8 | 按当前本机统一 Java 21.0.12、Node.js 26.5.0（非 LTS）、pnpm 10.15.0 和 Maven 3.9.16；区分历史验证与本轮验证 | 用户确认、本机工具版本、[开发任务清单](./development-tasks.md) |

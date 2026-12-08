# sanye_anime 需求追溯矩阵

| 项目 | 内容 |
| --- | --- |
| 文档版本 | v1.20 |
| 文档状态 | 基线（需求 → 任务 → 实现 → 测试 → 验收 追溯） |
| 关联文档 | [产品需求](../product/product-requirements.md)、[功能规格](../product/feature-specification.md)、[开发任务](./development-tasks.md)、[接口契约](./api-contract.md)、[测试策略](./testing-strategy.md) |
| 更新时间 | 2026-11-06 |

更新记录：2026-11-06，v1.20，补充后端优化方案追溯。参数绑定异常对应 `GlobalExceptionHandler` 与 `HttpContractTest`；首页标签对应 `HomeTab`、`AnimeController`、`AnimeCatalogService`、`HomeAggregationService` 和动漫 HTTP/缓存测试；真实来源、媒体导入、PostgreSQL、管理模块测试与 Java 21/Mockito/JaCoCo 分别由 `backend-test.ps1`、`backend-integration.yml`、模块测试和 POM 门禁承接。`GAP-024` 已关闭，`GAP-025` 仅剩完整运行栈和性能复采样。

更新记录：2026-11-05，v1.19，补充 D-044 安卓详情选集恢复追溯。`currentPreviewEpisodes` 对可信随包接管使用本地白名单放行，`tryNextSource` 在备用来源全部失败后恢复接管前详情，`adoptBundledPreview` 清理旧来源上下文。`android-bundled-fallback` 验证当前订阅详情失败后仍显示两条随包线路；`android-aggregate-search-ui`、`android-subscription-source`、`android-episode-order` 与完整 Android 前端回归继续验证来源隔离和排序。

更新记录：2026-11-05，v1.18，补充 D-043 安卓播放器中央播放控件与后台恢复提示追溯。样式与恢复分支对应 `androidApp.vue` 和 `android.css`；`android-playback-resilience` 覆盖 390px 深色截图、中央键尺寸/背景/边框、恢复卡状态、底栏显隐与继续播放，`android-ui` 和 `android-seek-alignment` 继续覆盖播放器整体布局。

更新记录：2026-11-05，v1.17，补充 D-042 安卓“我的”页视觉重构追溯。概览、入口、管理舞台与自动定位对应 `androidApp.vue` 和 `android.css`；五个业务面板继续由订阅管理、下载、缓存、备份和诊断组件承担。`android-ui-polish`、`android-dialog-accessibility`、`android-front-experience` 与 `android-theme-parity` 覆盖 320/390px、深浅主题、功能名称、唯一当前项和管理区聚焦。

更新记录：2026-11-05，v1.16，补充 D-041 安卓播放页精简追溯。外部、字幕、弹幕和投屏移除对应 `androidApp.vue`、`usePlayerChrome.ts` 与 `SanyeMediaPlayerActivity.java`；HLS 并行预热对应 `loadHlsModule`、`warmPreviewHosts` 和 `inlineMediaLoader`；布局与行为由 `android-seek-alignment`、`android-ui`、`android-playback-tracks-ui`、`android-playback-warmup` 和原生文本轨门禁验证。

更新记录：2026-11-05，v1.15，补充 WP-04 与 WP-09 当前范围追溯。WP-04 的 PC DASH、Electron DLNA 受控协议和 Windows 外部打开错误映射对应 `pc-dash-media`、`sanye_desktop/dlna.test.cjs` 与 `sanye_desktop/externalPlayback.test.cjs`，按 D-040 标记当前范围`已验证`；目标 Windows、播放器返回和实体接收方仍由 D-038 移出。WP-09 汇总类型、构建、E2E、双后端、Android、桌面、打包、依赖和文档门禁，最终 Android 兼容修复进入 `SensitiveDataPolicyTest` 与 `lintDebug` 回归。

更新记录：2026-11-05，v1.12，补充 D-038 范围裁决追溯。BT、Jellyfin/Emby、完整 ASS/SSA 样式、国际化、Android TV、实体 Android、长期外源、目标 Windows 接收方、同设备开源对比和任意远程 JavaScript 来源由 WP-08 移出当前交付；决策、产品规格、任务、差距与质量门禁同步，恢复条件集中在决策记录。

更新记录：2026-11-05，v1.13，补充番剧仓库结构化语言与播出季度追溯：产品筛选要求对应 `AnimeCatalogService`、`animeRepositoryView.vue`、V14 迁移、`catalog-discovery.test.cjs` 与服务端目录测试；20 至 50 部授权数据仍由 GAP-004 单独阻塞。

更新记录：2026-11-05，v1.14，补充 D-039 热门展示目录追溯：24 部 AniList `display-only` 元数据对应 `displayCatalog.ts`、首页、番剧仓库和来源清单；目录展示出口已满足，但不改变六部可播放白名单的媒体授权状态。

更新记录：2026-09-21，v1.10，[功能规格](../product/feature-specification.md) 的「补帧（预处理生成）」关联 D-030、P7 任务（VQ-33～VQ-36）、实现模块 `sanye_desktop/neuralInterpolation.cjs` 与 `sanye_client/src/video/neuralInterpolation.ts`；本轮按用户要求只接线未验证，证据列写作待验证，真实显卡包内运行与接收方电脑保持待环境。

更新记录：2026-09-16，v1.8，补充专项追溯：[播放质量与实时补帧要求](../product/feature-specification.md) → [实时补帧专项任务](./development-tasks.md) → [播放器实现设计](./media-player-development.md) → [像素、性能与交互验收](./media-player-test-report.md)。高刷新率设备与已安装客户端验收仍待环境。

更新记录：2026-09-16，v1.9，D-027 与[播放质量要求](../product/feature-specification.md)关联[质量改进任务](./development-tasks.md)、[双向光流与增强设计](./media-player-development.md)、`e2e/player-quality.test.cjs` 和[验证证据](./media-player-test-report.md)。高刷物理呈现、RIFE 与长片质量保留待环境。

## 当前核对（2026-09-10）

下表是需求到实现的历史追溯，不是全部需求当前环境验收通过的证明。当前基础回归见[审计](./current-status-audit.md)，可靠事件、XXL-JOB、独立恢复和交付状态见[任务清单](./development-tasks.md) T-R-02 至 T-R-07。真实 CAS、模型及媒体、桌宠系统验收仍各自待环境。

更新记录：2026-09-10，v1.7，按当前代码与进度校正本文事实或证据范围；依据上述源码、任务与审计引用。

## 1. 使用说明

- 每个产品能力行给出：产品编号 → 功能规格 → 任务 → 实现接口/模块 → 测试证据 → 验收状态。
- 验收状态：已完成（含证据）/ 进行中 / 待环境 / 待开始。
- 追溯用于：需求变更影响分析、发布验收、缺口识别（未实现的需求必须登记 gap-register）。

## 2. 核心能力追溯

| 产品项 | 功能规格 | 任务 | 实现 | 测试证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| C-P0-02 首页 | AI-0xx/首页 | T-C-02、T-D-01、T-D-05 | GET /api/v1/home（Redis 缓存+单飞+TTL 抖动）、/schedule/week | 冒烟、接口体检 B、E2E 首页/排期 | 已完成 |
| C-P0-03 搜索 | 搜索 | T-D-03 | GET /api/v1/search（ES 空或失败回源公开目录）、外部候选 | 当前 SearchService 测试、外部候选自包含 E2E；旧 4002 为历史证据 | 已完成（本地 ES 已验证，正式环境待验收） |
| C-P0-04 番剧仓库 | 仓库 | T-D-02、WP-05、D-039 | GET /api/v1/anime（类型/状态/标签/形态/季序/语言/播出季度/年份/排序+分页，PG 数据面）；管理端可维护语言与季度；24 部展示元数据可本地分页 | 目录专项 6/6、目录与管理服务定向 41/41、E2E 29 个脚本、来源清单逐项核对 | 已验证（展示范围）；六部可播放白名单媒体授权仍独立待环境 |
| C-P0-05 作品详情 | 详情 | T-D-04 | GET /api/v1/anime/{id}（角色/相似/排期/来源） | 单测、冒烟、体检 B、E2E 详情 | 已完成 |
| C-P0-06 AI 对话 | AI-0xx | T-C-03/04、T-E-01/02/04/07 | /api/v1/ai/*（会话/消息 SSE/额度/记忆/推荐/剧透） | 单测、冒烟、E2E AI 链路、体检 D | 进行中（真实模型额度待环境 GAP-006） |
| C-P0-07 详情↔AI 上下文 | AI-014 | T-C-02、T-E-02 | contextAnimeId 传递 | E2E AI 上下文携带 | 已完成 |
| C-P0-08 登录/收藏/我的 | MINE-0xx | T-F-01/02（设备级过渡） | /api/v1/users/me/favorites、/history；CAS 待接入 | 冒烟、E2E 我的页/收藏 | 过渡完成，CAS 待环境 |
| C-P0-09 页面状态全覆盖 | page-state-matrix | T-C-01/03、T-D-02、T-E-02、T-F-04 | 前端各视图加载/空/错误/权限态 | 按钮体检、E2E 守卫 | 已完成（按钮体检 425 项）——独立执行基线 |
| O-P0-01..05 官网 | 官网规格 | T-D-06、T-D-07 | /api/v1/public/home、/public/legal、官网四页 | 冒烟、E2E 官网、体检 B | 进行中（法律文案 GAP-013 待审查） |
| A-P0-01..07 管理端 | 管理规格 | T-F-03/04/05、T-B-06 | /api/v1/admin/*（登录/内容/官网正文/反馈/任务/任务日志/仪表盘/用户管理/审计） | 冒烟 77、E2E 管理端、体检 H | 进行中（本地完成，生产 CAS/凭据待环境） |
| 用户管理 | A-P0-05 | 管理端用户管理页 | /api/v1/admin/system/user/list、changeStatus、resetPwd | 冒烟 77、用户管理专项 8/8 | 已完成 |
| 权限与审计 | A-P0-06 | 管理端审计页（操作日志/登录日志） | /api/v1/admin/monitor/operlog、logininfor | 冒烟 77、审计专项 7/7 | 已完成 |
| 匿名额度 | AI-0xx | T-C-03、T-E-02 | /api/v1/ai/quota（Redis 计数） | 冒烟额度 3002、压测幂等 | 已完成 |
| 安全基线 | TD-10/6.7 | T-G-02（两批） | 输入校验/注入防护/文件白名单/权限 | 单测、冒烟、体检、security-design §7 | 进行中（refresh 与生产文件安全待环境） |
| 监控告警 | 监控方案 | T-G-03（两批） | /actuator/prometheus、告警规则、故障手册 | 冒烟指标、故障注入 21 项 | 已完成 |
| 性能基线 | TD-13 | T-G-05 | 线程池/连接池配置 + load-test | 压测记录 | 已完成（弱网演练待环境） |
| 故障韧性 | 监控方案 10 | T-G-06 | 网关统一错误包、fault-injection | 故障注入 21/21 | 已完成 |
| 作品持久化 | - | T-B-04 | PG 数据面（V3/V4 迁移+种子） | 单测 13、重启保留实测 | 已完成 |
| 内容 CRUD | A-P0-03 | T-F-03 深化 | /api/v1/manage/anime CRUD | 单测、冒烟 5 项、E2E 2 项 | 已完成 |
| 官网正文编辑 | O-P0-05 | T-D-07 | /api/v1/manage/legal + /public/legal | 单测 8、冒烟、E2E 闭环 | 已完成 |
| AI 偏好配置 | AI-0xx | 模型配置页 | /api/v1/ai/model-info、/preferences | 单测 10、冒烟、E2E | 已完成 |
| 排期真实绑定 | C-P0-02 | T-D-05 | /api/v1/schedule/week | 单测 7、冒烟、E2E | 已完成 |
| 补帧（预处理生成） | **已下线并删除（2026-09-22）** | VQ-33～VQ-36、D-030 | 原实现 `sanye_client/src/video/neuralInterpolation.ts`、`sanye_desktop/neuralInterpolation.cjs`、`prepareInterp.cjs`（随包 RIFE v4.6/ncnn Vulkan）**均已删除** | 无（能力下线，相关测试与验收入口同时删除） | 不适用；播放期实时补帧由 `interpolationRenderer.worker.ts` 承担，运动估计见 P13（WebGPU/CPU 双路径） |
| 当前范围裁决 | 功能规格 1.1、安卓需求当前范围 | WP-08、D-038 | [决策记录](./decision-log.md#11-d-038-剩余范围逐项裁决) | 跨文档范围检索、`pnpm docs:check`、`git diff --check` | 已验证（10 项均移出，恢复条件已登记） |
| 安卓播放页精简与起播 | 安卓需求 v0.89、功能规格 v0.62 | D-041 | `androidApp.vue`、`usePlayerChrome.ts`、`SanyeMediaPlayerActivity.java`、`inlineMediaLoader.ts` | `android-ui`、`android-seek-alignment`、`android-playback-tracks-ui`、`android-playback-warmup`、`android-native-subtitle-state` | 源码与隔离浏览器已验证；实体手机、真实外源与弱网待环境 |
| 安卓“我的”页视觉重构 | 安卓需求 v0.90、功能规格 v0.63 | D-042 | `androidApp.vue`、`android.css`、`subscriptionManager.vue`、`androidDownloads.vue`、`androidBackup.vue`、`androidDiagnostics.vue` | `android-ui-polish`、`android-dialog-accessibility`、`android-front-experience`、`android-theme-parity` | 源码与隔离浏览器已验证；实体手机、TalkBack 与真实字体设置待环境 |
| 安卓播放器中央播放与后台恢复 | 安卓需求 v0.91、功能规格 v0.64 | D-043 | `androidApp.vue`、`android.css` | `android-playback-resilience`、`android-ui`、`android-seek-alignment` | 源码与隔离浏览器已验证；实体手机触感和 TalkBack 待环境 |
| 安卓详情页选集恢复 | 安卓需求 v0.92、功能规格 v0.65 | D-044 | `androidApp.vue`、`catalogSnapshot.ts`、`source.ts` | `android-bundled-fallback`、`android-aggregate-search-ui`、`android-subscription-source`、`android-episode-order`、`android-ui` | 源码与隔离浏览器已验证；真实外部来源与实体设备待环境 |

## 3. 待环境/待开始需求

| 产品项 | 需求 | 阻塞 | 登记 |
| --- | --- | --- | --- |
| C-P0-03 搜索联调 | ES 命中/高亮 | ES 8.17、Kibana 和 6 条正式业务文档已导入；search 服务实际命中/高亮本地联调通过，正式环境待验收 | GAP-003、T-D-03 |
| C-P0-08 CAS 完整接入 | 登录/SLO/ticket 防重放 | CAS 服务器 | GAP-015、T-F-01 |
| AI 供应商正式接入 | 真实模型/成本/降级 | 硅基流动 Qwen 请求当前 HTTP 402，需恢复额度并完成受控评测 | GAP-006 |
| 法律文案发布 | 隐私/条款正式文案 | 法律审查 | GAP-013 |
| 正式发布 | 域名/TLS/发布 | 运行环境 | GAP-014、release-management |

## 4. 缺口校验

- 产品需求中“已冻结 P0”项必须在本矩阵有对应任务与状态；缺失即登记 gap-register。
- 任务“已完成”必须有测试证据（本矩阵“测试证据”列指向报告/数量）。
- 状态为“待环境”的任务不标记完成，避免验收误判。

## 更新记录

| 日期 | 版本 | 变更 | 依据 |
| --- | --- | --- | --- |
| 2026-08-19 | v1.0 | 建立需求追溯矩阵：核心能力/待环境/缺口校验 | 企业级文档完善 |
| 2026-08-21 | v1.1 | 同步 ES 数据导入、AI 供应商事实和本地/生产验收边界；将带外部门禁的能力标为进行中 | 中间件数据导入与发布审计 |
| 2026-08-24 | v1.5 | 同步清理临时数据后的按钮体检当前基线 425/425、全量 Playwright 540/540，并保留季度独立封面与正式作品白名单的验收追溯 | `e2e/e2e-buttons.mjs`、`pnpm e2e:all`、`e2e/e2e-media-player-live.mjs` |
| 2026-08-24 | v1.5 | 将搜索联调当前 ES 数据基线修正为 6 条正式业务文档 | V7/V8 迁移、ES 重建和搜索专项验证 |
| 2026-08-24 | v1.6 | 增加清晰度选择专项 3/3、真实 HLS 专项 34/34 和全量 Playwright 548/548 的当前验收追溯；套件内按钮基线为 428/428 | `e2e/e2e-media-quality.mjs`、`e2e/e2e-media-player-live.mjs`、`pnpm e2e:all` |

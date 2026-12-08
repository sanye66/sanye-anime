# sanye_anime 安卓客户端全面审查与后续优化执行总表

| 项目 | 内容 |
| --- | --- |
| 文档版本 | v1.1 |
| 文档状态 | 本轮本地优化完成；PAO-LOCAL-16 持续拆分仅完成首步，真实设备与发行验收待执行 |
| 唯一基准 | 否；任务状态引用[开发任务清单](./development-tasks.md)，真实开源和安全差距引用[开源对齐问题总表](./open-source-alignment-audit.md) |
| 更新时间 | 2026-11-09 |
| 审查对象 | `sanye_client/src/platform/android`、`sanye_android`、安卓前端 E2E、JVM 单测、lint、APK 构建与交付脚本 |
| 关联文档 | [安卓开发计划](./android-development-plan.md)、[安卓原生工程](../sanye_android/README.md)、[PC 与安卓测试用例](./pc-android-test-cases.md)、[质量门禁](./quality-gates.md)、[差距登记](./gap-register.md) |

本文对安卓客户端做一次从页面到原生桥、Media3、缓存、下载、来源解析和发行链的全面审查。这里只列优化空间和执行方法，不新增第二套完成状态。真实设备、长期外网、发行签名和固定版开源对比仍按[开源对齐问题总表](./open-source-alignment-audit.md)管理。

## 1. 当前本地基线与结论

当前 Android 工程为 `versionCode 56`、`versionName 6.5`、`minSdk 29`、`targetSdk 36`，使用 Media3 1.8.0。最近可复核的调试 APK 构建、资源一致性、JVM 单测、lint 和包信息检查通过，但 `deviceAcceptance=not-run`；调试签名和模拟器不能替代实体手机、厂商系统、真实解码器与长期网络验收。

| 能力域 | 当前实现 | 已有本地证据 | 仍需环境 |
| --- | --- | --- | --- |
| 页面与交互 | 独立 Android Vue 入口、底部导航、搜索/仓库/详情/我的、320/390px 紧凑播放器、亮暗主题 | Android 前端整组 71/71、UI/主题/按钮/对话框门禁 | 真机触摸、TalkBack、系统字体和厂商手势 |
| WebView HLS | hls.js、清晰度切换、清单预热、共享分片缓存、失败换线、后台返回恢复 | 质量选择、预热、播放连续性、恢复和来源回退门禁 | 真实 CDN、弱网、WebView 解码差异、长播 |
| 原生 Media3 | HLS/DASH/MP4/WebM/MKV、硬解失败软件回退、后台播放、PiP、媒体会话、音轨/字幕 | JVM 策略、模拟器、真实媒体控制和播放门禁 | 实体 GPU/Codec、HDR/HEVC/AV1、蓝牙/来电/锁屏 |
| 画质增强 | WebView Anime4K 轻量档；原生 Media3 性能/质量两档、持续丢帧降档、热状态降档 | enhancement、thermal、budget、实际像素与降档门禁 | 真机温度、功耗、复杂真实动漫画面 |
| 下载与离线 | MP4 文件断点下载；HLS/DASH Media3 Download；2 GiB 总缓存、32 任务、校验、恢复、离线起播 | DownloadStore、FetchPolicy、下载 UI、离线播放门禁 | 杀进程、重启、磁盘满、加密流、真实长任务 |
| 本地数据 | SQLite 片库/历史/设置、原子队列、来源身份、备份恢复、恢复日志 | 真实模拟器重启、JVM 与前端备份/历史竞态门禁 | 覆盖安装、降级、真实磁盘损坏和系统杀进程 |
| 来源与订阅 | Android 原生 HTTP/HTML/JSON 解析、HTTPS/公网地址限制、并发搜索、取消和缓存 | 来源/订阅/聚合搜索/安全边界门禁 | 验证码、动态 JS、Cloudflare、长期站点改版 |
| 封面与图片 | 浏览器 Cache API 240 项/32 MiB/单图 2 MiB；原生安全下载、格式签名识别、并发限制 | 封面缓存与真实源站模拟门禁 | 完整图床矩阵、超大图、低内存压力 |
| 提醒与系统能力 | 原生通知、重建/校时/时区重排、ICS 降级、DLNA、系统文件保存 | instrumentation、JVM、页面与协议门禁 | 实体手机权限、厂商后台策略、真实电视/文件选择器 |
| 发行 | release 开启 R8/资源压缩；无签名材料时 debug APK 明确为测试包 | 资源 27/27、单测、lint、签名和包信息 | 正式签名、覆盖升级、应用商店/侧载策略 |

全面结论：安卓本地源码能力已经完整覆盖主链路，但当前仍存在**固定资源策略、部分恢复策略未与 PC 对齐、下载完整性检查写放大、重要专项未进入 CI 聚合、页面/原生类过大和实体设备证据缺失**。后续应先做可量化的本地稳定性，再进入真机、真实网络和发行验收。

## 2. 仓库内优化落地状态（2026-11-09）

本轮已推进全部 18 个工作项，其中 17 项完成本轮定义，`PAO-LOCAL-16` 的超大类拆分属于持续维护任务并完成首步。下表的“已完成”只指源码、JVM/前端测试、lint 和 APK 构建完成；实体手机、真实解码器、弱网、长期来源、正式签名和同机开源对比仍按 `PAO-ENV` 执行。

| 编号 | 本地状态 | 实现与证据 | 仍待环境 |
| --- | --- | --- | --- |
| PAO-LOCAL-01 | 已完成 | `Media3MemoryPolicy` 按 2/4/8 GiB、低内存标记和严重热状态分档；播放器、后台与离线统一下发档位字段 | 真机 PSS、native heap 与温升 |
| PAO-LOCAL-02 | 已完成诊断 | `Media3CodecCapabilities` 输出 H.264/HEVC/AV1 声明支持、解码器名和“声明不等于可播”原因；1080p 安全上限保留 | HEVC/AV1/HDR/10bit 真机片源 |
| PAO-LOCAL-03 | 已完成 | Android WebView HLS 复用 `HlsRecoveryBudget`，网络/解码额度、30 秒稳定补充、跳播和后台不累计均与 PC 共用测试 | 真实弱网和 WebView 解码故障 |
| PAO-LOCAL-04 | 已完成 | `androidPlaybackRoute` 统一 Web/Media3/blocked 原因；WebView HLS 持续失败提供一次“用原生播放器重试”，无自动循环 | 真实线路跨端差异 |
| PAO-LOCAL-05 | 已完成 | 队列写入 `checksum + size + mtime` 验证戳；文件未变化复用校验，显式完整性检查可强制重算 | 2 GiB 真机文件与杀进程 |
| PAO-LOCAL-06 | 已完成诊断 | 下载页快照增加 queue、DownloadIndex、缺失/孤儿索引、cache keys 对账字段 | 长期 LRU/系统清理压力 |
| PAO-LOCAL-07 | 已完成 | 下载、流缓存、queue 字节、64 MiB 预留和 2 GiB 上限分域输出，不再把逻辑字节与磁盘字节混算 | 实际磁盘满与权限失败 |
| PAO-LOCAL-08 | 已完成 | 原生内联清单保留请求头隔离、1 MiB/正文校验、单飞缓存与退出取消；相关测试已进入 CI 矩阵 | 真实 CDN 异常响应 |
| PAO-LOCAL-09 | 已完成 | 搜索调度器拆为 `SourceSearchScheduler`，返回排队、执行、取消、拒绝、积压和 p95 所需原始计数 | 多日真实来源压力 |
| PAO-LOCAL-10 | 已完成 | SQLite 开启 WAL、5 秒 busy timeout、外键；新增 journal/page/free/WAL/SHM 和列表/历史/标题查询计划诊断 | 1 万条真实夹具和低磁盘压力 |
| PAO-LOCAL-11 | 已完成 | 封面缓存新增对象 URL 创建、释放、未释放和 pending 计数；现有 240 项/32 MiB 预算保留 | 长列表真机内存压力 |
| PAO-LOCAL-12 | 已完成 | Android 排期标记上限 120；搜索、弹幕、选集和进度复用有界/迁移策略；按前缀输出存储诊断 | 真实配额和多标签/系统杀进程 |
| PAO-LOCAL-13 | 已完成 | 诊断页输出设备、能力、内存档、路由、Media3、性能、生命周期、启动、下载、数据库、来源队列、封面和脱敏错误快照；版本 4 | 真机问题复现样本 |
| PAO-LOCAL-14 | 已完成 | 测试矩阵脚本校验 `55` 个 CI 项和 `7` 个 `manual-live` 项，缺失或重复分类会失败 | 模拟器/真机 live 调度 |
| PAO-LOCAL-15 | 已完成 | `check-android-size.mjs` 校验 APK、DEX、assets、原生库、SHA 和 source commit；CI 在构建后 `--require` 执行 | 正式签名包体积 |
| PAO-LOCAL-16 | 已完成第一步 | 搜索调度从 `SanyeSourcePlugin` 拆出；本轮另拆内存、编解码、路由、存储、生命周期与启动预算模块 | 剩余播放 Activity/SQLite 大模块 |
| PAO-LOCAL-17 | 已完成仪表 | 新增 WebHLS、Media3、系统播放和增强会话的幂等所有权计数，进入诊断快照 | 20 次真机前后台/PiP 压测 |
| PAO-LOCAL-18 | 已完成埋点 | 记录模块加载、挂载、首页/历史/设置完成、预热调度和媒体首帧相对耗时 | p50/p95 真机与 3G/离线 |

本轮本地证据：Android 确定性前端回归 `232` 项中 `231` 通过、`1` 项既有条件跳过、`0` 失败；测试矩阵为 `55` 个 CI 项和 `7` 个 `manual-live` 项。Gradle `30` 套共 `184` 项、`0` 失败、`2` 项既有跳过，`lintDebug`、资源 27/27、debug/release 构建和体积门禁通过。最终 debug APK `31,919,159` 字节；unsigned release `5,437,231` 字节。`deviceAcceptance=not-run`，调试签名不是正式发行；APK 哈希见[安卓原生工程](../sanye_android/README.md)本轮记录。

## 3. 原始仓库内操作清单

优先级：`P0` 为稳定性或不可替代的功能风险，`P1` 为明显长期风险，`P2` 为有数据后再做。工作量 `S/M/L` 为相对估计。

| 编号 | 优先级 | 工作量 | 审查发现与操作 | 建议改动 | 验收条件 |
| --- | --- | --- | --- | --- | --- |
| PAO-LOCAL-01 | P0 | M | Media3 缓冲固定为 30/35 秒、144 MiB，低内存设备与高性能设备使用同一预算 | 新增 `Media3MemoryPolicy`，读取 `ActivityManager.isLowRamDevice`、`MemoryInfo.totalMem`、热状态和当前分辨率；先分低内存/标准/高性能三档，数值由真机内存曲线校准，不直接提高现有标准默认 | 策略单测覆盖 2/4/8 GiB 与低内存标记；低内存档缓冲/字节上限更低；无整数溢出；播放、后台和下载均读取同一档位 |
| PAO-LOCAL-02 | P1 | M | 原生 Media3 固定 `MAX_VIDEO_WIDTH/HEIGHT=1920/1080`，高分辨率设备也无法选择更高档；强行放开又可能造成硬解失败 | 用 `MediaCodecList`、显示能力、热状态和用户档位形成能力矩阵；默认保留 1080p 安全上限，只有通过真实解码验收的设备/编码组合才允许更高档 | H.264/HEVC/AV1、HDR/10bit 的支持、不支持与未知状态均可诊断；不支持时明确降级；不把声明支持当作实际可播 |
| PAO-LOCAL-03 | P1 | S | Android WebView HLS 只有 `HlsMediaRecovery` 的单次解码恢复，尚未使用 PC VQ-79 的连续稳定播放额度补充 | 复用 `HlsRecoveryBudget`；网络/解码连续故障仍快速换线，稳定播放 30 秒后补充额度；跳播、后台与缓冲停滞不累计 | 与 PC 相同的预算单测通过；Android 页面级 HLS 连续错误、稳定恢复、换集和销毁回归通过 |
| PAO-LOCAL-04 | P1 | M | 普通 HLS 默认走 WebView，只有后台播放、下载、请求头、DASH/WebM/MKV 等条件才走原生 Media3；缺少统一路由诊断和 WebView 解码失败后的可控回退 | 记录每次使用 WebView/Media3 的原因、解码器、容器和失败阶段；WebView HLS 持续失败时提供“用原生播放器重试”，避免自动循环切端 | 诊断能区分策略选择、解码失败、网络失败和用户选择；回退最多一次、保留进度、无双重播放 |
| PAO-LOCAL-05 | P1 | M | `DownloadStore` 启动和每次播放 MP4 前会读取完整文件并计算 SHA-256，最大 2 GiB 文件会造成启动/进入播放的显著 IO 放大 | 保存 `size + mtime + checksum` 验证戳；文件未变化时复用已验证状态，文件变化或显式完整性检查时重新哈希；首次完成仍做完整哈希 | 大文件启动/播放不再重复全量哈希；篡改、截断、mtime/size 变化会重新失败；删除/重试/恢复测试不回归 |
| PAO-LOCAL-06 | P1 | M | 文件下载队列与 Media3 `SimpleCache` 分别维护任务和实际缓存；LRU 清理、任务缺失和孤儿文件之间需要更完整的对账诊断 | 启动和进入下载页时对账 queue、DownloadIndex、cache 目录；记录孤立 cache、缺失下载、失败任务和可回收字节；只清理确认无主的数据 | UI 不显示“完成但不可播”；孤立文件有可恢复清理策略；不会删除其他任务或用户文件；账本与磁盘计数一致 |
| PAO-LOCAL-07 | P1 | M | 磁盘预算分散在 2 GiB 文件/流媒体总上限、64 MiB 预留、Web HLS 单会话分片缓存、封面 32 MiB 等位置，缺少统一总量视图 | 增加“内存预算 vs 磁盘预算”诊断；磁盘域按任务、HLS/DASH cache、封面缓存分别统计，不混算浏览器内存分片缓存；保留现有单项上限 | 下载页可显示实际占用与上限；清理一个域不影响另一个域；数据缺失或权限失败时返回明确 unknown |
| PAO-LOCAL-08 | P2 | S | Android 清单预取最多 8 条、TTL 15 秒，但正文校验主要依赖请求成功，和 PC 的 1 MiB 上限/内容验证策略不完全一致 | 统一预取身份、正文上限和 `#EXTM3U` 前缀校验；保留 Android 原生请求头能力；离开页面取消所有 Map 和在途控制器 | 主/子清单可预热；HTML/JSON/空正文提前取消；替换、取消、过期和销毁均无残留请求 |
| PAO-LOCAL-09 | P1 | M | 来源搜索、预览、首集探测和 UI 取消使用多个线程池/时限边界，记录有 6 秒/15 秒、搜索并发和取消状态；缺少数日运行后的队列公平性与积压诊断 | 统一记录每请求排队时长、执行时长、取消阶段、线程池拒绝和结果采用情况；保证前台搜索优先、旧代次不能占满队列 | 同时搜索/预览/保存进度/打开详情时无永久占用；取消后线程可复用；慢来源不阻塞快来源；压力测试后队列归零 |
| PAO-LOCAL-10 | P1 | M | SQLite 已有片库/历史/标题索引，但没有统一的 WAL、busy timeout、查询计划和 DB 体积检查记录 | 审计 `SQLiteOpenHelper` 打开配置；在真实大数据夹具中执行 `EXPLAIN QUERY PLAN`，确认列表/历史/身份迁移走索引；评估 WAL、busy timeout 与增量 VACUUM | 1 万片库/历史记录下列表和首页达到预算；无全表排序；并发保存进度不出现 SQLITE_BUSY 长尾；旧库迁移与降级保留数据 |
| PAO-LOCAL-11 | P1 | M | 封面缓存已有 240/32 MiB 与对象 URL 释放逻辑，但需要覆盖长列表卸载、失败回退、并发可见优先级和清理期间已加载图片 | 保留现有预算，增加对象 URL 创建/释放计数与缓存代次测试；组件卸载和切页后不遗留 Blob URL；清理后旧请求不回填 | 大量封面滚动/切页后未释放对象 URL 为 0；可见图片优先；清缓存后旧代次不恢复；真实封面失败时占位稳定 |
| PAO-LOCAL-12 | P1 | S | Android Web 存储仍会保存搜索记忆、排期标记、弹幕地址、选集/播放进度等，PC VQ-86/VQ-87 的回收逻辑尚未全部覆盖 Android 特有前缀 | 复用统一存储预算；增加 Android 排期标记、弹幕地址和搜索记忆的数量/日期上限；损坏项按域清理，不触碰 SQLite 主数据 | 大量导航/搜索/切集后 localStorage 键数受限；旧格式兼容；清理不影响订阅、收藏、历史和备份 |
| PAO-LOCAL-13 | P1 | M | 诊断信息分散在 `__sanyePlaybackStats`、`__sanyePlaybackTally`、Media3 事件、系统播放、下载与来源日志，缺少单次可复制快照 | 汇总 `AndroidPlayerDiagnosticsSnapshot v1`：设备/API、路由、容器/编码、首帧、掉帧、缓冲、热状态、增强档、后端、缓存、下载和关键错误；脱敏 URL 与请求头 | 一次导出可重建播放问题；统计字段有上限；敏感信息过滤；WebView/Media3/离线三类播放均能生成 |
| PAO-LOCAL-14 | P1 | M | 当前 `e2e/android-*.test.cjs` 有 58 个文件；Android CI 文本未直接登记其中 13 个，其中既有应纳入的本地测试，也有必须显式可选的 live 测试 | 建立测试矩阵：本地确定性的 `default-repository-config`、`enhancement`、`inline-media`、`quality-selection`、`search-versions-ui`、`seek-alignment` 纳入 CI；模拟器、真实来源、同机对比、本地数据 live 测试明确 opt-in 和调度方式 | 每个 Android 测试文件都有 `ci / nightly / manual-live` 分类；本地测试无遗漏；live 测试未运行时不会误报通过 |
| PAO-LOCAL-15 | P1 | M | 当前没有 Android 产物体积门禁；最近 debug APK 约 31.9 MB，release 未签名包约 5.6 MB，体积回退不能自动阻断 | 记录 debug/release APK、DEX、`assets/public`、原生库和 Web 入口大小；设置与当前基线相称的预算；R8 映射、签名和包信息一起归档 | `pnpm perf:check` 或安卓构建门禁能阻断异常增长；release 包更小；输出大小与 commit/APK SHA 对应 |
| PAO-LOCAL-16 | P2 | L | `SanyeMediaPlayerActivity`、`SanyeSourcePlugin`、`SanyeCatalogPlugin` 均约 55–70 KB，`androidApp.vue` 仍为超大页面；单次修改回归面过大 | 按已稳定边界拆分：播放会话/UI/字幕/增强、来源 HTTP 与解析、SQLite 查询、下载；一次只搬一块，保持行为和门禁 | 每轮拆分前后同一门禁通过；新模块有独立测试；无公共协议变化；禁止纯文件搬迁掩盖逻辑变化 |
| PAO-LOCAL-17 | P1 | M | WebView HLS、Media3、后台播放、PiP、系统媒体会话和页面切集拥有多个生命周期代次，缺少统一泄漏与重复播放仪表 | 建一张生命周期所有权表；记录每个 session、播放器、监听器、Socket、Executor、缓存的数据 owner 和关闭点；加进程内计数断言 | 连续 20 次切集/前后台/PiP/退出后旧播放器、旧请求、监听器计数为 0；无双重音频或残留通知 |
| PAO-LOCAL-18 | P2 | M | APK 构建已并行预热清单和模块，但启动阶段仍缺少明确预算和降级顺序；Web、原生模块、清单、封面和版本核查可能竞争网络/CPU | 记录冷启动、首屏可操作、点击到首帧、首片完成的分段耗时；按当前页面可见性取消低优先级预热；慢网络下先首页后后台增强 | 冷启动与点击到首帧有 p50/p95；离线、3G、正常网络无 ANR；离开页面后预热请求取消 |

### 3.1 推荐顺序

1. **播放稳定性**：`PAO-LOCAL-01`、`02`、`03`、`04`、`17`。
2. **下载与存储**：`PAO-LOCAL-05`、`06`、`07`、`12`。
3. **可观测性与测试门禁**：`PAO-LOCAL-09`、`13`、`14`、`15`、`18`。
4. **体验维护**：`PAO-LOCAL-08`、`10`、`11`、`16`。
5. **真机与发行**：完成下一节环境矩阵后再关闭相应差距。

每项独立提交，遵循“实现 + 单测/模拟器门禁 + 文档回填”；不得把调大缓存、放开分辨率与真实设备验收混在同一个提交。

## 4. 必须使用实体设备、真实网络或发行环境的验收

| 编号 | 环境项 | 执行矩阵 | 关闭条件 |
| --- | --- | --- | --- |
| PAO-ENV-01 | 设备与系统 | 至少覆盖 Android 29、31、33、35、36；低端、中端、高端各一台；至少两个主要厂商 | 安装、冷启动、搜索、播放、前后台、PiP、下载和通知无崩溃；厂商差异有记录 |
| PAO-ENV-02 | 编解码与 HDR | H.264、HEVC、AV1 可用性矩阵；4K、HDR10、10bit、MP4/HLS/DASH/MKV | 硬解成功/失败/回退可诊断；颜色、音画、字幕、内存和温度正确；不支持时明确降级 |
| PAO-ENV-03 | 30 分钟整集长播 | 本地/固定来源 30 分钟，Wi-Fi 与移动网络分别记录；亮度固定，记录电量和热状态 | 无持续掉帧、音画漂移、过热崩溃、内存单调累积；结束后 Player/Cache/线程回落到基线 |
| PAO-ENV-04 | 弱网与切换 | 1.5 Mbps/200 ms、动态限速、10 秒断网、Wi-Fi/Cellular 切换、分片 5xx/超时 | 自动降档/换线有提示；恢复后继续播放；无限重试、黑屏和错误状态锁为 0 |
| PAO-ENV-05 | 后台与音频焦点 | 锁屏、切后台、PiP、蓝牙耳机断开、来电/导航播报、音频焦点丢失/恢复 | 不叠音、不偷偷恢复、不丢失媒体会话；通知/媒体键与页面状态一致 |
| PAO-ENV-06 | 下载与磁盘 | 杀进程、重启、飞行模式、断网恢复、空间不足、只读/损坏缓存、64 MiB 保留边界、2 GiB 上限 | 任务可恢复或明确失败；不产生“完成但不可播”；不删除无关缓存；文件校验通过 |
| PAO-ENV-07 | 本地数据与升级 | 旧版本覆盖升级、版本回退、备份导入、进程被杀、数据库损坏与磁盘不足 | 收藏/历史/设置/来源身份按设计保留；迁移和降级无数据丢失；错误可恢复 |
| PAO-ENV-08 | 通知与厂商后台 | 通知权限拒绝/撤销、重启、时区变化、省电模式、厂商后台限制 | 到点提醒或 ICS 降级可用；旧广播不重复；用户可理解失败原因 |
| PAO-ENV-09 | DLNA 与外部播放器 | 至少两类真实电视/接收方；系统文件选择器、外部播放器取消/返回/不支持格式 | 投送、播放、停止和超时可操作；外部交接不泄露请求头/凭证；失败有明确出口 |
| PAO-ENV-10 | 可访问性与触控 | TalkBack、200% 字体、外接键盘、320/390/430px、横竖屏、边缘手势、戴手套/湿手 | 控件可聚焦、可命名、44px 命中、无裁切；Dialog 焦点闭合；关键操作可完成 |
| PAO-ENV-11 | 正式发行 | 使用可信 release 签名；debug/unsigned 不作为正式包；覆盖安装与全新安装 | APK 签名、版本、哈希、资源、权限和安装策略通过；升级保留数据；回滚路径可执行 |
| PAO-ENV-12 | 固定版开源对比 | Animeko v6.4.0、Kazumi 2.4.2 与当前 APK 同设备、同网络、同来源、同集、同起播位置，至少 20 次交错 | 记录首帧、卡顿、丢帧、热量、内存、音画、字幕和人工画质；不以本包内部 A/B 代替上游对比 |
| PAO-ENV-13 | 真实来源长期性 | 至少多日、多个来源、登录/验证码/Cloudflare/Cookie/动态 JS 分类记录 | 可播、待验证、不可播状态明确；不把单次成功或单站成功外推为来源整体稳定；不以降安全门槛换取可用率 |

## 5. 安卓统一测量协议

每次性能或画质结论至少记录：

1. 设备厂商、型号、SoC、GPU、RAM、Android/API、WebView 版本、屏幕分辨率与刷新率。
2. APK versionCode/versionName、SHA-256、debug/release、签名类型、assets 与 source commit。
3. 来源类型、授权状态、页面/媒体 URL 脱敏、容器、编码、分辨率、HDR/10bit、音轨和字幕。
4. 播放路径：WebView hls.js、原生 Media3 在线、Media3 离线、系统外部播放器；以及选择原因。
5. 搜索、解析、点击、首帧、首片、30 秒推进、整集进度；p50/p95/最大值和失败样本。
6. 请求数、超时、取消、ACCEPTED/UNKNOWN/FAILED、来源线程池排队和多源版本核查。
7. 生成/提交/实际显示帧、丢帧增量、卡顿、音画偏差、增强档和热状态。
8. 应用 PSS/Java heap/native heap、Media3 buffer/cache、WebView 缓存、封面缓存、下载占用、线程数和耗电。
9. 事件前后台、锁屏、PiP、耳机、来电和网络切换时间点。

当前可执行入口：

```powershell
pnpm --filter @sanye/sanye_client build:android
Push-Location .\sanye_android
npm run sync
.\android\gradlew.bat --offline :app:testDebugUnitTest :app:lintDebug :app:assembleDebug
Pop-Location
pnpm verify:android-assets
node --test e2e/android-player-stability.test.cjs e2e/android-playback-continuity.test.cjs e2e/android-playback-resilience.test.cjs
pnpm test:packaging
pnpm docs:check
```

实体设备、真实来源、模拟器实机和同机开源对比必须在报告中分开记录；源码测试、浏览器桥接、JVM 单测、lint、debug APK 和模拟器分别代表不同证据层级。

## 6. 不建议在缺少数据时执行的操作

| 操作 | 原因 |
| --- | --- |
| 直接把 Media3 缓冲和 144 MiB 目标进一步放大 | 会在低内存设备增加 GC、后台被杀和发热风险；必须先测 PSS、native heap 与卡顿 |
| 直接放开 1080p 上限到 4K/1440p | 解码器和屏幕都不保证支持；错误编码组合可能更卡、更热 |
| 普通 HLS 全部强制改走 Media3 | 会改变字幕、弹幕、增强和进度行为；当前 WebView 路由有既有兼容证据 |
| 为兼容来源放宽 HTTPS、公网地址或请求头限制 | 会打开私网访问、凭证泄露和任意请求风险 |
| 为减少下载校验频率永久跳过完整性 | 必须保留文件变化检测和显式全量校验，不能用性能换取静默损坏 |
| 通过模拟器或 debug APK 关闭真机、签名和发行差距 | 这些证据层级不能互相替代 |
| 以当前项目内部旧包 A/B 代替 Animeko/Kazumi 同机比较 | 只能证明本项目前后变化，不能证明开源对齐 |

## 7. 建议交付批次

| 批次 | 内容 | 本地出口 |
| --- | --- | --- |
| A. 播放资源与恢复 | `PAO-LOCAL-01`～`04`、`17` | 策略单测、WebView/Media3 页面回归、生命周期计数 |
| B. 下载与本地数据 | `PAO-LOCAL-05`～`07`、`10`、`12` | 下载/缓存对账、大文件哈希预算、SQLite 查询计划、存储边界 |
| C. 性能与诊断 | `PAO-LOCAL-09`、`11`、`13`、`15`、`18` | 来源压力、封面释放、诊断快照、产物体积、启动预算 |
| D. 测试与维护 | `PAO-LOCAL-08`、`14`、`16` | 清单安全、CI 覆盖矩阵、模块拆分行为对照 |
| E. 设备与发行 | `PAO-ENV-01`～`13` | 真机、网络、后台、下载、签名、开源对比和长期来源 |

完成一个批次后，应在[开发任务清单](./development-tasks.md)登记实现、测试和剩余边界，再更新本文“当前状态”，不得在未执行环境矩阵时把对应 `PAO-ENV` 项写成完成。

## 8. 回滚与安全检查

- 缓存预算、解码器选择、播放路由和下载验证必须分别可回退，不能共享一个不可逆开关。
- 本地数据库迁移先备份/日志；回退只允许保留旧结构可读的数据，不删除用户收藏、历史、订阅或备份。
- HLS/DASH 下载必须继续校验 MIME、HTTPS、公网地址、大小、任务 ID 和文件闭包。
- 外部播放器不传递凭证头或本地字幕；DLNA 只允许受控公网 HTTPS 媒体和私网 MediaRenderer。
- 正式包必须使用可信 release 签名；debug/unsigned APK 只能作为本地测试产物。


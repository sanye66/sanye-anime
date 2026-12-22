# sanye_anime 安卓独立版开发计划

更新记录：2026-12-16，v1.53，暂停后恢复、错误重试与播放结束操作统一使用至少 44 CSS 像素高的触控区；定向回归覆盖横屏线路重试及 320/390 像素窄屏下的下一集、重播和取消自动连播。实体触控待环境。

更新记录：2026-12-16，v1.52，在线来源断开后保留随包线路并允许就地重试；来源身份变更时直接打开来源选择器，保留关键词。浏览器桥接回归覆盖断开、延迟恢复及来源重选。

更新记录：2026-12-16，v1.51，串行落盘安卓播放和外观设置。界面即时响应，保存完成后从最近成功状态恢复失败项，并保留待提交的操作。`e2e/android-button-response.test.cjs` 覆盖主题保存失败期间用键盘开启后台播放及后续提交。

更新记录：2026-12-15，v1.50，新增独立反馈表单和 `SanyeFeedback` 系统分享桥接，同时提供剪贴板与手动复制。反馈内容不经过站内接口。浏览器隔离验收和 Android 编译入口分别见 `android-dialog-accessibility.test.cjs` 与 `:app:assembleDebug`，系统分享接收方和真机触控待环境。

更新记录：2026-11-09，v1.49，完成安卓优化总表 18 个本地项的代码、诊断或结构首步。Media3 内存按设备/热状态分档，编解码能力矩阵与 WebView 恢复/路由回退接入；下载 SHA-256 使用 size/mtime 戳复用并输出缓存对账；SQLite、来源队列、封面对象地址、Android 本地存储、生命周期和启动分段进入诊断。Android 确定性前端 231/232（1 项既有跳过）、Gradle 184 项（2 项既有跳过）、lint、debug/release、资源 27/27 和 APK 体积门禁通过；测试矩阵为 55 个 CI 项、7 个手工 live 项，实体设备与发行验收待环境。

更新记录：2026-11-06，v1.48，新增[安卓客户端全面审查与后续优化执行总表](./android-client-optimization-roadmap.md)。审查覆盖 WebView HLS、原生 Media3、画质增强与热预算、下载缓存、SQLite、本地存储、封面、来源解析、CI 覆盖、APK 体积、真机矩阵和固定版开源对比；本文继续维护实施状态，不复制总表完成状态。

更新记录：2026-11-05，v1.47，调整 Android 测试包交付方式。一键打包只生成带版本号的交付文件夹，文件夹内包含 APK、构建报告、安装说明和 `icon.ico`；桌面固定快捷方式 `三叶动漫-安卓测试版.lnk` 指向最新文件夹。Android 构建不再生成 ZIP 压缩包。`pnpm test:packaging` 6/6 通过；实际生成 `三叶动漫-安卓测试版-v56-6.5-20261105-180251-830`，APK 31,919,159 字节、SHA-256 `C25222BE17C85B45C9CFCDE85FCC68379116AF2C33DD5C295B6717E6ED135A8B`，快捷方式目标回读、27/27 资源、v2 调试签名和包信息检查通过，`sanye_android/dist` 下无 ZIP。实体手机安装与运行仍待环境。

更新记录：2026-11-05，v1.46，修复安卓详情页选集消失。根因是当前订阅详情失败后回退随包线路，后续备用来源尝试逐条用空选集覆盖详情；现在随包接管使用可信本地选集标记，备用来源全部失败后恢复接管前详情，并在选集标题显示线路/集数。来源身份异常时显示重新读取入口。`build:android`、随包回退 4/4、聚合与订阅选集 9/9、完整 Android 前端 71/71 和资源 27/27 通过；真实来源与实体设备仍待环境。

更新记录：2026-11-05，v1.45，优化安卓播放器中央播放键和后台返回提示。中央键改为低透明柔光核心；后台恢复时隐藏中央键与底栏，使用单一恢复卡片承载暂停状态、恢复说明和继续动作，恢复后还原底栏。390px 深色截图、控件尺寸/背景/边框、恢复交互和控制条显隐回归通过；实体手机触感与 TalkBack 仍待环境。

更新记录：2026-11-05，v1.44，重做“我的”页为本机追番控制台。顶部概览显示本机作品、收藏和观看记录，来源订阅作为首要入口，下载、缓存、备份、诊断作为次级服务；切换后自动滚动并聚焦管理区。订阅列表、缓存与应用设置统一视觉层级，后台播放改为应用内开关。`typecheck`、`build:android`、现有五个业务面板可访问性、深浅主题与 320/390px 版式回归通过；实体手机、TalkBack 和真实系统字体设置仍待环境。

更新记录：2026-11-05，v1.43，精简安卓播放页并优化起播。WebView 与原生工具移除外部播放器、字幕、弹幕和投屏入口，HLS/原生文本轨统一关闭，音轨入口仅在多个音轨出现时显示。竖屏控制条固定为播放、时间、音量、选集和放大；时间占用独立自适应列，与右侧 44px 控件垂直居中，下一集等低频工具移至放大态。HLS 播放器模块、清单预读与页面渲染改为并行，详情页最多预热三个媒体主机的清单且不预取分片。根工作区 typecheck/build、Android 前端整组 71/71、资源 27/27、Gradle 29 套 179 项中 177 通过/2 项既有跳过/0 失败、lint 0 错误/13 警告和 debug 构建通过；实体手机、真实外部来源和长时弱网仍待环境。

更新记录：2026-11-05，v1.42，首页增加 12 部热门番剧目录展示。数据来自维护者授权的 AniList `display-only` 元数据，保留真实标题、类型、题材、语言、首播季度、评分和来源封面；点击只通过系统浏览器打开来源页，不生成站内选集、播放地址、下载任务或观看历史。`build:android`、Android UI/焦点/主题 9 项和首页目录断言通过。

更新记录：2026-11-05，v1.41，按 D-038 收口安卓范围。继续维护现有触屏手机、Android 15 模拟器、WebView 和 Media3 路径；Android TV、实体设备矩阵、长期外源、目标 Windows 接收方、完整 ASS/SSA 样式和界面国际化不属于当前交付。BT、Jellyfin/Emby 和任意远程 JavaScript 不进入来源链路；静态声明式规则、受限 `web-json-api v1`、只读端点和 ASS/SSA 纯文本继续有效。被移出能力没有当前负责人或待办，详细成本与恢复条件见[决策记录](./decision-log.md#11-d-038-剩余范围逐项裁决)。

更新记录：2026-11-05，v1.40，完成 WP-07 本地数据能力。Android 15 模拟器直接调用真实插件验证收藏状态与观看历史删除、缓存目录清理在进程重启后保持，恢复日志在应用强制停止并重启后仍保留且可按匹配令牌收口；个人备份原生与前端均拒绝凭证式 URL、敏感查询键、授权头及来源规则敏感字段。Android JVM 29 套 179 项中 177 通过、2 项既有跳过、0 失败，模拟器真实插件 1/1、安卓前端 71/71。系统文件选择器、实际磁盘耗尽与真实进程终止时机继续保留环境边界。

更新记录：2026-11-05，v1.39，完成 WP-06 本地阶段出口。控制条/菜单、来源选择和订阅仓库状态迁入独立模块；动态订阅表单、备份预览、诊断文本和下载删除确认补齐焦点落点。五宽度/亮暗/200% 字体矩阵、安卓前端 71/71、下载 5/5、多轨布局和类型/构建通过。实体 TalkBack、真机触摸与现实字体设置继续`待环境`。

更新记录：2026-11-05，v1.38，开始拆分安卓大型页面状态。`androidApp.vue` 的控制条显隐、全屏自动隐藏、菜单锚点、弹层焦点、Escape/返回触发入口和卸载计时器清理迁入 `usePlayerChrome.ts`；订阅来源候选、打开关闭、焦点陷阱、选择和刷新迁入 `useAndroidSourcePicker.ts`；模板及播放动作接口保持不变。安卓前端整组 71/71、可访问性 3/3、UI 1/1、多轨 1/1、类型检查与 `build:android` 通过，播放、菜单、来源选择、自动隐藏和资源清理行为未变。页面其余搜索与个人数据状态仍待后续拆分。

更新记录：2026-11-04，v1.37，完成安卓 430px 明暗主题视觉复核。可访问性矩阵通过显式环境开关生成首页、片库、搜索、排期和“我的”共 10 张截图，人工查看未见关键内容遮挡或横向溢出；常规 CI 不生成该可选产物。播放器菜单、五个业务面板、320px 控制条与轨道菜单门禁继续通过。实体 TalkBack、真机触摸、其余隐藏状态和大型页面拆分仍待后续。

更新记录：2026-11-04，v1.36，继续完善播放器与“我的”页面的键盘和窄屏体验。播放器弹层打开后聚焦首项，Tab/Shift+Tab 在弹层内循环，Escape 关闭并返回触发按钮；控制条有焦点时不自动收起。“我的”订阅、下载、缓存、备份、诊断五个面板校验控件名称、当前项、重复 id 与图片 alt。320px 控制条仅在不足一行时换行，修复最右放大键越界和轨道菜单被播放器卡裁切；360px 起仍保持单行。安卓可访问性 3/3、`android-ui` 1/1、多轨布局 1/1、安卓前端整组 71/71 与 `build:android` 通过。实体 TalkBack、真机触摸和 430px 截图人工复核仍待环境。

更新记录：2026-11-04，v1.35，补齐安卓来源选择器的键盘与焦点生命周期。打开时记录触发按钮并聚焦弹窗，Tab/Shift+Tab 在弹窗内循环，Escape、背景关闭、选择订阅或“管理订阅”退出后均把焦点还给原触发入口。新增 `android-dialog-accessibility.test.cjs` 隔离浏览器回归 1/1 并通过 `build:android`；真实触摸和 TalkBack 仍待实体设备。

更新记录：2026-11-04，v1.34，补齐应用内追番提醒。Android 将提醒状态与平台调度拆开，使用稳定 requestCode、同 ID 幂等替换、取消先提交状态和旧广播 `id + triggerAt` 复核；启动、校时、时区与应用覆盖安装后重排未来提醒。Android 15 模拟器 3 个 instrumentation 用例全部通过，实际通知触发和重启/时区 `PendingIntent` 重登记已验证；JVM 176 项中 174 通过、2 项既有跳过、0 失败，`lintDebug` 通过。实体手机权限撤销和厂商省电策略仍待环境，ICS 备用路径保留。

更新记录：2026-11-04，v1.33，补齐离线、弹幕、投屏与后台播放。下载队列新增 Media3 MP4/HLS/DASH 缓存并直接从缓存起播；播放器增加第三方只读弹幕；原生插件通过 SSDP 发现 MediaRenderer 并控制 AVTransport；设置开启后台播放后在线/离线视频优先使用 Media3，后台保持会话并继续服从音频焦点/耳机断开。实体手机、目标接收方、多日片源和同设备对比从本轮范围删除，未制作新 APK。

更新记录：2026-11-04，v1.32，补齐 DASH 与 Android 本机日历保存。Media3 增加 `media3-exoplayer-dash`，源解析返回 `.mpd` 时使用 `application/dash+xml`，外部播放器同步识别；播放能力诊断列出 HLS/DASH/MP4/WebM/MKV。随包排期可标记，并通过 `SanyeBackupFiles.saveCalendar` 保存 ICS。类型检查、媒体分类、服务端/原生解析、Android UI 和 Gradle 门禁通过；真实 DASH 媒体、实体文件选择器和日历导入仍待环境。

更新记录：2026-11-04，v1.31，补齐本机来源规则编辑与 Android 外部播放器交接。订阅规则可在 PC/安卓共用组件内修改、校验、预览和导入导出；原生工具菜单与 WebView 可对无请求头的公网 HTTPS MP4/HLS/WebM/MKV 调用系统播放器，站内请求头或本地字幕无法可靠传递时明确拒绝。Android 隔离前端 68/68、订阅浏览器 1/1、原生策略/Gradle 单测与 lint 通过；实体设备兼容和外部播放器位置/字幕交接仍未验收。

更新记录：2026-11-03，v1.30，补齐真实来源搜索与封面。订阅搜索与 PC 共用“春物/俺ガイル/oregairu”明确简称扩展；安卓和 PC 都从搜索卡片同作品区域提取封面，支持锚点 `data-original` 与懒加载图片，并按文件签名接受被错误声明为 octet-stream／image/jpg 的合法图片。作品标题检索统一阿拉伯数字、中文季和罗马数字。Android 15 模拟器使用最终 APK 在“风车动漫”搜索“春物”，返回 11 项，前 4 项有效源站封面实际显示；错误图片主机和已失效图床保持占位，动态脚本、验证码和浮动页面仍不支持。最终 APK SHA-256 为 `EA8C1156697ED6C2C6C721D794DAAF3B9EDA17A18F021A33217F7F93A7198620`。

更新记录：2026-11-03，v1.27，补齐 WebM/MKV 容器适配。未知扩展仍按 HLS 试探，但明确 WebM/MKV 的直链在 PC/安卓前端识别、Android 原生桥、订阅解析与 Media3 路由中保持一致；远程 WebM/MKV 优先原生播放。HLS/MP4 行为不变。最终 APK SHA-256 为 `F869C413A82907A78489A100847C9C1BADB9825E6A0B02CCF50A64F0271B9E79`，构建、类型、相关媒体门禁与原生单测通过；真实容器、字幕与实体设备仍待环境。

更新记录：2026-11-03，v1.26，补入真机稳定性防线。PowerManager 热状态 MODERATE 时质量档降为性能档，SEVERE 及以上关闭增强，恢复后不自动升档；HDR 锐化不再截断高于 1.0 的线性高光；Media3 decoder fallback 保留。新增纯策略单测覆盖热状态边界。最终 APK SHA-256 为 `4A84D2F5D32C71B452DD03675BFE7CE6BBAF1DEDF49D50F65C13878C0F97BEC3`；实体手机热压触发、HDR/HEVC 和长播仍待环境。

更新记录：2026-11-03，v1.25，补齐 PC 真实播放 A/B 后修正全局策略：PC 默认从强制 WebGPU 恢复为 CPU，因为 1080p 实测 CPU 计算 14.9/18.1 ms、WebGPU 20.3/28.5 ms，双方约 120 输出帧/秒且 CPU 少丢源帧；安卓仍按设备尝试 WebGPU。安卓原生 Media3 增加 decoder fallback，硬解兼容失败时可转软件解码。新增 A/B 和 PC 播放探针进入显式环境门禁。最终 APK v56/6.5 的 SHA-256 为 `4D9880B98A49ABC7E9EB61928859C6A1B9E61122BA0F61D287913CCC407A770C`。

更新记录：2026-11-03，v1.24，安卓原生 Media3 接入 effect graph 画质档与持续预算保护。性能档只执行单 pass 色彩矩阵，质量档执行自行实现的 5 采样锐化；相同档位不重建 effect graph，效果在首次 `prepare()` 前挂载。原生缓冲改为目标 30 秒并保留 30 秒关键帧后退缓冲，内存上限 144 MiB。每秒按累计丢帧增量检查 5 秒窗口，超 8% 时质量降性能、性能再降原画。PC WebView 插帧同时改为优先请求 WebGPU 运动估计，适配器不可用时明确回退 CPU。最终 v56/6.5 APK 在 Android 15 模拟器真实来源完成质量档、全屏、暂停恢复、双击快进和连续播放；实体手机、温升、HDR/HEVC 与长时播放仍待环境。

更新记录：2026-11-03，v1.23，Android 15 无窗口模拟器完成当前 APK 真实搜索与播放验收。`wedm` 搜索约 1.86 秒、首帧约 3.88 秒、15 秒推进约 14.44 秒；“风车动漫”搜索约 2.40 秒、首帧约 3.94 秒、15 秒推进约 15.06 秒。两个来源均为 1080p 硬件解码、0 丢帧；`wedm` 2 分钟样本推进约 119.16 秒、卡顿约 0.36 秒。根据首轮截图发现竖屏播放器下方出现大块页面空白，现改为全高黑色舞台、16:9 居中视频和底部控制避让；媒体键暂停/恢复、双击快进与横屏全屏复测通过。旧固定来源真实测试改为按当前订阅配置动态解析。

更新记录：2026-11-03，v1.22，新增 Android 双击打包入口 `02-一键打包安卓APK.cmd` 和统一菜单入口；脚本自动识别 Android SDK，使用项目 JDK、构建锁、中文步骤、日志和 APK 报告，修复 Gradle Wrapper 错误地在 `sanye_android` 而非 `sanye_android/android` 工作目录执行的问题。实际一键构建通过页面资源一致性、`apksigner` v2 校验和 `aapt` 包信息校验，生成 v56/6.5 调试 APK；真机安装和设备行为仍需单独验收。

更新记录：2026-11-03，v1.21，安卓 WebView 与原生 Media3 的本地字幕导入扩展至 ASS/SSA，与 SRT/WebVTT 共用 2 MiB、10000 条、24 小时和偏移边界。ASS/SSA 解析只产出可读纯文本，移除样式覆盖、绘图指令和 HTML 标记，不加载字体、脚本或外链；系统选择器取消、真实后台、真机字体渲染和多轨呈现仍须设备验收。

更新记录：2026-10-26，v1.20，修正竖屏紧凑播放器误隐藏下一集、选集和音量入口；控制行保持 44px 触控目标及不超过 78px 的高度，画质与帧率继续在全屏菜单。播放时竖屏控制条由点按显隐，全屏仍按原定时策略自动收起。另校正隔离桥接用例对“请求档位”和“实际生效档位”的混淆。安卓前端原工作流命令 65/65 通过，含 360/390/430 宽度、进度条与播放流程；实体手机与新包运行未验收，本轮未打新包。

更新记录：2026-10-15，v1.19，补齐历史封面恢复、原始图片直读、详情剧情简介、搜索记录单条删除/全部清空及竖屏控制条显隐。72 项定向回归、类型/构建、原生 129 通过/1 跳过及 lint 0 错误；外部 CDN 起播波动仍待环境。完整收据见[安卓工程](../sanye_android/README.md) v0.92。

更新记录：2026-10-14，v1.18，交付桌面 v74 安卓调试测试包，版本 6.0/51，包含最新搜索和起播优化。APK 内资源、版本、Debug v2 签名及桌面文件哈希通过；原生 127 项通过/1 跳过，lint 0 错误。桌面文件实际安装模拟器并搜索/出帧/推进通过，收据见[安卓工程](../sanye_android/README.md) v0.91；实体手机、音频、整集与来源稳定性仍待环境。

更新记录：2026-10-14，v1.17，首条媒体预热优先、相邻集延后至播放、初始画质取消首片修复、HLS 续播避免二次定位及分片字节转换优化。63 项回归、类型/工作区/安卓构建及资源一致性通过；最终模拟器立即点击样本 6.587 秒、预热后另一网络样本 8.231 秒，持续 30 秒通过。来源失败与 CDN 波动未关闭，不报告稳定提升百分比；完整证据和桌面未更新边界见[安卓工程](../sanye_android/README.md) v0.90。


更新记录：2026-10-14，v1.16，复用网页安全连接与压缩传输、移除播放前等待、预热并复用原生清单，保留暂停/后台保护；53 项定向回归及最终桌面测试包真实安装和 30 秒播放通过。完整耗时样本、预热停留口径及冷点击/外部 CDN 未解决范围见[安卓工程](../sanye_android/README.md) v0.89。

更新记录：2026-10-14，v1.15，复测默认 19 节点，仅保留持续观看通过的 wedm，删除其余 18 节点有效规则与管理展示；刷新和旧配置/备份迁移保持清理，历史原索引不变。证据与未验收范围见[安卓工程](../sanye_android/README.md) v0.88。

更新记录：2026-10-14，v1.14，完成搜索到观看耗时、持续播放及进度圆点/触控定位专项核查，修复轨道偏移、版本检查后台占用和 HLS 续播重复取片；外部樱花节点流畅度未通过，详细样本和限制见[安卓工程](../sanye_android/README.md) v0.87。

更新记录：2026-10-14，v1.13，移除画质菜单重复标题，搜索统一同作品版本并后台剔除确认无效候选；保留分季及网络未知。实现和模拟器收据见[安卓工程](../sanye_android/README.md) v0.86。本轮不变更桌面包。

更新记录：2026-10-14，v1.12，恢复远程内嵌主链路，修复分片范围、音频焦点与单站来源隔离，默认来源按实播样本收缩；本轮 v73 的运行证据、失败来源及未验收范围见[安卓工程](../sanye_android/README.md) v0.85。旧 Media3 六部结果属于历史，不能替代新内嵌链路验收。
| 项目 | 内容 |
| --- | --- |
| 文档版本 | v1.53 |
| 文档状态 | 草案 |
| 关联文档 | [安卓需求草案](../product/android-requirements.md)、[技术架构](./technical-architecture.md)、[媒体开发设计](./media-player-development.md)、[环境配置矩阵](./environment-config.md)、[开发任务清单](./development-tasks.md) |
| 更新时间 | 2026-12-16 |

更新记录：2026-10-14，v1.11，深查播放链路并完成安卓模拟器真实 Media3 六部首页作品首帧、下一集与请求头实播验证；修复和 v72 桌面交付证据见[安卓工程](../sanye_android/README.md) v0.84。实体手机和不可用外部线路仍待环境或未完成。

更新记录：2026-10-14，v1.10，交付最新安卓测试包 v71（5.7/48），包含当前订阅选择、选集、封面和播放修复；资源、摘要与测试证据见[安卓工程记录](../sanye_android/README.md)。真机安装和实播待环境。

更新记录：2026-10-13，v1.09，按维护者要求交付最新安卓测试包 v70（安装版本 5.6、内部版本 47），版本、摘要、签名、资源和测试收据见[安卓工程记录](../sanye_android/README.md)。本轮不改来源快照，不安装、不提交推送，真机与正式签名仍待环境。

更新记录：2026-10-12，v1.08，针对连续观看、帧率、画质、稳定性与响应速度实施优化。依据 [Media3 1.8.0 DefaultLoadControl](https://github.com/androidx/media/blob/1.8.0/libraries/exoplayer/src/main/java/androidx/media3/exoplayer/DefaultLoadControl.java)、[官方轨道选择说明](https://developer.android.com/media/media3/exoplayer/track-selection)与 [Animeko](https://github.com/open-ani/animeko) 的来源快速选择流程，保持现有安全网络边界，不复制源码或引入新依赖。

- 原生替换复用 Activity、ExoPlayer、MediaSession 与网络工厂；会话代次隔离旧回调。已知选集/上下集/重试/换线移交留窗，错误移交仍记录失败。前端失败结束旧窗口，原生移交最长 15 秒兜底；不是无缝零等待。
- 缓冲策略为最小 15 秒、最大 35 秒、起播 800 毫秒、重缓冲 2 秒、目标 64 MiB；这是速度与有界资源的策略取舍，不是实测延迟结论。首帧 20/30 秒和首帧后停滞 12 秒预算保留。自动轨道软上限 1920×1080，唯一超限片源仍可播放，手动可选更高轨道；系统刷新率仅请求无缝匹配，不强制补帧/超分。
- 结束面板保留重播/下一集/返回，开启连播后 5 秒可取消倒计时；后台、小窗、暂停和切换期间抑制。原生锁定、长按临时 2 倍与目标时间反馈接入生命周期恢复；竖屏高频控件继续紧凑分区。
- 下一集解析使用与主动播放相同的订阅解析接口，在途合并、成功缓存 20 秒、最多 24 条；键包括作用域代次、规则正文和来源编号，失败不缓存、切订阅隔离迟到响应。未实现原生媒体分片预加载缓存，不把网页清单预取算作原生缓存命中。
- 诊断新增片源尺寸、片源帧率、码率、累计掉帧、解码器、已缓冲时间及定位到视频帧元数据回调耗时。格式未知省略；片源帧率不是屏幕刷新率，元数据回调不是光学呈现时间。只导出白名单有限值，不包含媒体完整地址或订阅正文。

验收入口：`e2e/android-native-playback.test.cjs`、`e2e/android-resolve-cache.test.cjs`、`e2e/android-experience.test.cjs`、既有体验/来源/恢复回归及原生 `Media3TuningTest`。收据登记到[文档评审记录](./document-review.md)。真机触摸与布局、弱网长时播放、发热、音画同步、设备刷新率和性能对比仍为待环境；未宣称所有企业级差距已消除。

更新记录：2026-10-12，v1.07，落实安卓前端体验而非继续扩张后台能力。参考 [Animeko](https://github.com/open-ani/animeko) 的来源选择流程、[CloudStream](https://github.com/recloudstream/cloudstream) 的搜索记忆与播放器交互、[Aniyomi](https://github.com/aniyomiorg/aniyomi) 的内容浏览组织，不复制品牌、素材或引入源外元数据。当前页订阅选择使用原生浏览器对话框及意图代次；分区导航保留检索和滚动位置，订阅切换清理旧作用域；搜索记忆最多 20 个作用域、每个 8 词，仅本机保存并可清除。详情线路/30 集分段/排序与播放身份使用同一选集对象，主动作支持原历史续播。

原生 Media3 使用画面内控制器，自动隐藏期限 3200 毫秒，竖屏工具行 48 dp；横屏工具行进入画面顶层并跟随控制器显隐，不再单独占 84 dp 控制区。传入有界选项清单与主题，原生仅回传选择身份，前端校验当前会话清单后解析真实媒体；选集面板先选线路再选集，当前项不重复启动。双击定位与纵向亮度/音量反馈在原生画面实现，进度条仍使用原生拖动；实际系统触摸分发、原生视觉和窗口切换待手机验收。未新增服务端分类数据、可靠跨源作品聚合、分源错误细分或原生图片缓存引擎；封面首次网络时延并未实测证明降低。验证入口为 `e2e/android-front-experience.test.cjs`、`e2e/android-search-memory.test.cjs`、既有 UI/来源/播放回归与原生单测/静态检查，收据见[文档评审记录](./document-review.md)。

更新记录：2026-10-12，v1.06，继续补齐原生来源身份、备份恢复日志、主动画中画、脱敏诊断和发布构建门禁。SQLite v8 约束见[数据库设计](./database-design.md)，接口见[接口契约](./api-contract.md)。收藏/历史写入携带规则快照，列表优先原生归属，仅对有精确旧绑定的记录迁移；真实迁移失败不按旧接口缺失吞掉。无 ADB 设备，手机小窗、解码、迁移和安装升级保持待环境，不声称整体达到企业级验收。

### 本轮可靠性升级（2026-10-12）

- 下载队列 v2 兼容 v1，强 ETag 才使用 `Range/If-Range`，206 校验范围/总长/标签，200 先截断后重下；失败和取消保留可验证临时文件，重启截掉未登记尾部。完成文件保存 SHA-256，重启与播放校验；离线进度按下载 UUID 单独保存，原生和兼容播放都可续播，不写公网历史或备份视频。HLS/DASH/直播/DRM 离线尚未实现，保持明确拒绝，不把播放缓存冒充完整下载。
- 声明式来源新增可选 `arguments.repositoryConfig` v1，只接受静态 CSS `a/indexed` 目录；页码与下一页真实链接、主机归属均校验。前端按当前订阅及原始来源编号取数，首屏 40 部，主动分页最多 200 部；来源未声明目录仍使用搜索候选。默认订阅未凭空增加目录配置，不能宣称默认片单已成为完整目录；动态站点、验证码及脚本引擎仍未接入。

- 备份导出个人数据 v2，兼容 v1；资料与恢复日志同事务提交，订阅存储收口失败后可重试，不能把 WebView 与 SQLite 描述成跨库原子事务。
- Media3 画中画按系统能力启用，只在实际画面就绪后主动进入；请求取消后恢复后台暂停，回到前台恢复控制区，关闭小窗释放。生命周期仍须设备验证。
- 诊断 v2 只导出白名单设备/应用字段，过滤控制字符、非法数字及错误码；首帧与最终观测幂等，会话隔离，最近最多 100 条，不自动上传。
- 安卓持续集成加入真实 SQLite 迁移回归与发布构建/R8/发布静态检查；`assembleSignedRelease` 在缺完整正式签名材料时失败，本地 `assembleRelease` 仍允许生成明确标识的未签名候选，不等同发行。

当前可复核结果与未执行范围见[文档评审记录](./document-review.md)本轮收据；旧章节中 v1.04/v1.05 的“无画中画”和“仅前端来源快照”为历史阶段，不代表当前实现。

更新记录：2026-10-12，v1.05，落实安卓需求 v0.56，主播放器迁移到 AndroidX Media3 1.8.0。独立非导出原生播放界面与 `SanyeMedia3` 插件解码 MP4/HLS/已完成私有下载，前端保留订阅来源解析、集/线路身份、同集失败回退及 SQLite 观看记录。原生界面提供独立画面、下置控制、全屏、倍速、音轨/字幕、文件字幕与定时暂停；系统焦点、耳机断开和播放会话由原生引擎管理。源码与本地检查结果见[文档评审记录](./document-review.md)本轮收据，手机验收仍待环境。

### Media3 迁移当前事实（2026-10-12）

- `nativePlayback.ts` 仅在安卓且插件存在时接管；安装包支持 Media3 时不创建 WebView 视频元素，不启动第二个解码器。浏览器及旧桥接继续使用既有播放路径。原生启动拒绝、超时或不可用明确回错，新包不静默切回旧播放器。
- 播放窗口由非导出 `SanyeMediaPlayerActivity` 承载；竖屏独立 16:9 画面与下置控制，全屏由原生方向与系统栏管理。原生解码不执行原 WebGL 画质增强/补帧，不将已保存增强设置宣称为原生已生效；MP4/HLS 内嵌音轨、字幕轨和本地 SRT/WebVTT/ASS/SSA 使用实际轨道选择或字幕时间轴，ASS/SSA 只显示纯文本。
- 前端传入已解析媒体和当前作品标题/集名、位置、音量、倍速；下一集/上一集只在当前线路分组推进，选集与换线回到已有解析逻辑。原生进度与结果按会话标识隔离，切集不等待 SQLite 写入；最终进度和来源绑定使用捕获的原身份，旧事件不能写入新视频。本机下载使用插件原始 `file:` 地址并校验已完成索引，不进入公网历史或来源评分。首帧预算保持有既有线路可接管时 20 秒、其他情况 30 秒；首帧后连续卡顿 12 秒回退同集候选，暂停、后台、焦点抑制和拖动不计入超时。
- Media3 网络数据源对清单、分片、密钥及媒体跳转统一校验公网 HTTPS 地址与全部 DNS 结果；OkHttp 连接使用校验后的 DNS 返回地址并保留证书及主机名校验。受控重定向最多五次，不带 Cookie/Authorization；私有文件仅允许已完成下载或本次字幕临时文件。
- `MediaSession` 管理系统播放命令及元数据，音频焦点丢失、耳机断开和界面后台时暂停，退出释放播放器、会话、字幕文件与定时任务。真实媒体首帧和观看/卡顿来自原生观测；浏览器桥接测试只证明集成与竞态，不证明 Android 解码性能。没有后台持续播放服务、PiP、HLS 完整下载或账号同步。
- 清晰度选择从当前受支持视频轨读取实际分辨率/码率；自动选择恢复 Media3 自适应策略，固定档位使用真实轨道覆盖，单档媒体不伪造多清晰度。
- 验收入口：`e2e/android-native-playback.test.cjs`，以及原生 `Media3PlaybackPolicyTest`、`Media3SubtitleTest`、`Media3PlaybackMetricsTest` 和 `Media3PlaybackWatchdogTest`。Android 主播放安全边界、源归属及兼容回归仍执行；设备解码、原生竖横屏视觉/触摸、系统媒体控制与性能需连接手机或模拟器后验收。

更新记录：2026-10-12，v1.04，落实安卓需求 v0.55。接通 `SanyeBackupFiles` 系统文件保存/选择、个人 SQLite 合并及来源编号映射；接入 `SanyePlayer` 音频焦点与系统播放会话；注册 `SanyeDownload` 和 `dataSync` 前台服务并连接下载列表与本地播放器。新增折叠播放设置，提供持久化倍速、本地字幕与定时暂停。修正来源质量首帧与观看观测，保持当前订阅隔离和简洁文案。不升级版本号、不发布安装包，具体检查收据见[文档评审记录](./document-review.md)。

### 本轮实现边界与复核入口（2026-10-12）

- 备份外层 `sanye-android-backup` v1，最大 10 MiB，含个人数据、订阅缓存和保存/历史来源快照。SAF 使用 `ACTION_CREATE_DOCUMENT` / `ACTION_OPEN_DOCUMENT`，取消无失败提示。恢复前严格校验、预览及容量预检；SQLite 事务合并、规则按实际恢复记录及编号映射合并，保留较新记录，不切换订阅。SQLite 与 WebView 存储不构成跨库原子事务；提交后来源落盘失败须返回部分恢复，回滚规则并保留文件。入口：`e2e/android-personal-backup.test.cjs`、`e2e/android-backup-ui.test.cjs`。
- 系统播放使用现有 `SanyePlayer` 插件与 `MediaSession`，先取得音频焦点再播放，处理播放/暂停/跳转、耳机断开、后台暂停及销毁。前端绑定与迟到事件按会话隔离，不建立后台播放服务、PiP 或媒体通知。入口：`e2e/android-system-playback.test.cjs` 与 `SystemPlaybackPolicyTest`。
- 下载仅支持公网 HTTPS `.mp4`、`video/mp4`、明确文件长度及 `ftyp`，固定已校验 DNS 地址及 TLS 主机名，拒绝所有跳转、压缩和分块响应。单文件 512 MiB、总容量 2 GiB、最多 32 项、预留 64 MiB 空间。前台服务单并发下载，字节进度、取消/重试/二次确认删除，临时文件完成后重命名；重启中断任务从头排队，不承诺断点续传。私有本地文件仅经插件校验后播放，不进入公网历史、规则或备份。桥接超时不会假报后台已取消。入口：`e2e/android-downloads.test.cjs`、`e2e/android-download-playback.test.cjs`、`DownloadStoreTest`、`DownloadFetchPolicyTest`。
- 字幕支持 SRT/WebVTT/ASS/SSA，限 2 MiB/10000 条，时间与文本校验、纯文本显示，不上传或持久化；ASS/SSA 样式、定位与绘图指令不进入画面，倍速使用既有设置白名单，保存失败回滚；定时暂停属于当前播放会话，切集/退出清理。全屏仅隐藏工具入口，不销毁字幕状态。入口：`e2e/android-playback-tools.test.cjs`。
- 观测只存来源主机与非安全用途的双散列规则标识，不保存搜索词或完整地址。首帧以视频帧回调或时间推进计，暂停、定位及长时间后台不累计观看；至少 10 秒有效观看才计成功，至少 3 个近期样本才评分，近 30 日/7 日半衰期。历史单 32 位标识不迁移为新评分。入口：`e2e/android-experience.test.cjs`；封面真实浏览器缓存入口为 `e2e/android-cover-cache.test.cjs`。
- 浏览器桥接只证明前端和竞态，JVM 单测/编译只证明原生逻辑与接口。MP4/HLS/DASH 离线、后台播放、第三方只读弹幕、Android DLNA、字幕和追番提醒已由 v1.33 纳入源码交付；系统选择器、目标接收方、实体解码、音频焦点、通知、温升和长时性能仍属设备环境风险。BT、账号同步和任意远程 JavaScript 来源不在当前交付。

更新记录：2026-10-12，v1.03，落实安卓需求 v0.54：精简 `androidApp.vue` 常驻来源状态、标题标签、搜索提示、结果类型说明、仓库卡片技术状态和缺简介占位；保留真实异常与恢复操作。`subscriptionManager.vue` 仅在安卓模式移除重复介绍、域名和已选徽标，网页显示保持不变。保留评分排序算法及折叠说明，读取评分不作为播放成功证明。验收入口为仓库、订阅来源、订阅管理及安卓样式回归；执行结果见[文档评审记录](./document-review.md)。不生成新 APK，不声称手机既有版本已更新。

更新记录：2026-10-12，v1.02，落实安卓需求 v0.53。以订阅地址和完整规则共同定义选择作用域；切换代次同步递增，搜索在途去重包含代次，缓存按地址及规则隔离。切换时清空候选、详情与手动来源队列，关闭旧播放器；订阅仓库不同时渲染全部本机作品，封面不借用随包同名作品。原本收藏和历史保留，不改变原生数据库或历史规则绑定。验收包括不同订阅、同正文不同地址、空结果、延迟旧响应和切回本机作品；入口为 `e2e/android-repository-source.test.cjs`、`e2e/android-subscription-source.test.cjs` 及搜索/播放回归，执行结果登记于[文档评审记录](./document-review.md)。不发布新 APK，手机运行和真实来源仍待环境。

更新记录：2026-10-12，v1.01，落实安卓需求 v0.52：`SourceHit/SourcePreview/SourceEpisode` 显式携带完整订阅内容及原始 `sourceIndex`，预览和解析按该上下文调用，缓存、去重及来源读取评分按规则隔离。原生支持规则过滤后不重编号；无编号的同主机多规则请求拒绝歧义，仍保留公网归属和固定 IP/TLS 验证。WebView 的 `sanye:android-source-bindings:v1` 对成功保存作品的本地 id 和成功写入历史的作品/集数/线路键关联规则快照，共用规则去重存储，不自动淘汰已保存快照；清除历史同步移除历史快照，保存作品快照不受影响。历史记录仍遵循原生同作品地址/集数/线路 upsert 语义，后来实际观看并写入的记录代表最新来源；旧记录仅作兼容回退，无法无损推断未保存的规则编号。缺少已选订阅内容时禁止回落内置搜索。新增来源作用域栏、搜索来源筛选、结果类型及详情域名，排期缺失不显示随包数据；历史续播工作区与离页播放器关闭统一。接口以[接口契约](./api-contract.md) v0.29 为准；同网址冲突、媒体地址、保存及重启续播验收入口为 `e2e/android-subscription-source.test.cjs`，证据见[文档评审记录](./document-review.md)。本轮不改网页产品或版本，不发布新 APK，真机和真实第三方来源待环境。

更新记录：2026-10-12，v1.00，按安卓需求 v0.51 改为竖屏独立视频视口与下置控制条，补帧画布保持视频几何，360/390/430 宽度验收不交叠、底边间距与菜单布局。订阅列表默认直选，过期缓存自动更新并去重、失败退避，网页仍保留折叠方式。原生搜索协调队列前台优先，同组新关键词取消旧任务；订阅总预算从入队起算，前台 10 秒、后台 8 秒，前台四路、后台一路、全局最多四个网络请求。取消订阅请求关闭阻塞连接并释放网络槽，保留公网固定地址与 TLS 校验；底层中断检测周期 25 毫秒不是延迟保证。输入防抖 280 毫秒，正常抢占静默保留仓库候选。接口以[接口契约](./api-contract.md) v0.28 为准，验收结果见[文档评审记录](./document-review.md)。尚未重建发行 APK，真机与外站性能待环境。

更新记录：2026-10-12，v0.99，按[安卓需求](../product/android-requirements.md) v0.50 优化订阅切换、逐源搜索、仓库候选和封面加载。默认订阅仅提供搜索与选集规则，没有独立目录接口；仓库不得伪造首页目录或评分。参考 [Animeko 来源排序](https://github.com/open-ani/animeko/blob/main/app/shared/app-data/src/commonMain/kotlin/domain/media/selector/GetPreferredMediaSourceSortingUseCase.kt) 与 [Aniyomi 封面缓存](https://github.com/aniyomiorg/aniyomi/blob/main/app/src/main/java/eu/kanade/tachiyomi/data/cache/AnimeCoverCache.kt) 的职责分离思路，自行实现，不复制其代码。原生订阅搜索改为四路并发并逐源通知累计结果；前端按订阅内容隔离缓存和在途结果。验收入口：类型检查、安卓构建、订阅/仓库/封面浏览器门禁与 `gradlew --offline :app:testDebugUnitTest`；最终结果登记于[文档评审记录](./document-review.md)。真机、第三方来源长期可用性和新发行物均待环境，本轮不发布、不提交推送。

更新记录：2026-10-10，v0.98，按用户要求将当前工作区打为 v69 安卓测试包（安装版本 5.5，内部版本 46）并复制到桌面。交付哈希、页面资源一致性、签名与验收范围以[安卓原生工程](../sanye_android/README.md) v0.81 为准。保留既有快照，仅做候选无写入检查；源码包含静态订阅搜索/选集/解析及 RSS 外部资源入口，BT 内置下载和动态播放器未实现。类型检查、构建、资源同步、30 项浏览器回归及 Gradle 构建/单元测试/静态检查通过；真机仍为待环境，不提交、不推送、不部署。

更新记录：2026-10-10，v0.96，按[安卓需求](../product/android-requirements.md) v0.47 实施页面视觉升级，保留既有播放与历史竞态修复。验证入口为 `pnpm typecheck`、`pnpm build`、`pnpm --filter @sanye/sanye_client build:android`、安卓界面/主题/播放回归及构建产物截图审查；浏览器证据不代表真机触摸、解码或安装验收。本轮不提交、不发布 APK，也不声称已接入新内容源。

更新记录：2026-10-10，v0.97，延续前轮视觉与播放升级，扩大到网页客户端全页面和安卓字体放大验收，并改进随包内容源生成：读取同一作品的既有候选，离线或探测失败时保留备用；新搜索候选要求完整标题一致；来源与跳转保持 HTTPS 白名单，媒体仅对既有线路主机执行响应头探测。新增 `generate-catalog.cjs --check` 无写入检查入口及 `sourceCandidates.test.cjs` 回归。公开参考为 [Animeko](https://github.com/open-ani/animeko)、[Kazumi](https://github.com/Predidit/Kazumi)、[KazumiRules](https://github.com/Predidit/KazumiRules) 和 [Animeko 来源订阅](https://github.com/creamycake-anime/animeko-subs)；只参考交互与配置组织，不执行订阅脚本，不宣称第三方规则已适配或媒体已授权。既有快照中的跨季疑似候选不得仅凭地址可达认定内容正确。发布、安装和真机播放仍为待环境。

更新记录：2026-10-10，v0.95，参考 [Animeko](https://github.com/open-ani/animeko) 的连续观看、多来源与缓存体验方向优化现有 WebView 播放链路，不移植其 Media3 引擎或源码。范围：拖动预览区分已缓冲与未缓冲目标、避免定位请求堆叠；相邻集解析后预连接媒体并去重清单预取；自动故障回退仅尝试可确认的同集线路；异步续播绑定播放代次与集/线路身份，避免旧读取定位新集。本轮不变更数据库、不发布 APK。验收入口：`pnpm typecheck`、`pnpm build`、`pnpm --filter @sanye/sanye_client build:android` 及新增安卓播放体验回归。真实 Android 解码、弱网定位和跨剪辑版本换线仍为待环境，不将浏览器或源码测试视为真机验收。

更新记录：2026-10-10，v0.94，按用户「进行修复，并绕过本地 head 提交推送，放最新安卓的版本到桌面，应该不是 v45」交付 **v68**（`versionCode 45`／`versionName 5.4`，debug 包 11,464,143 字节，SHA-256 `818255BFA370BE6D4854D93E5C4CD76CC1410921FF60424D9C643856B354A3FE`）。交付序号接 v66 之后跳到 v68——v67 未使用（v0.78 的 `versionCode 44` 包只做本地重建、未投递桌面），跳号避免与可能的同号包混淆。本轮修复的重点是交付链：本地打包此前只跑 `build:android` + gradle、漏了 `cap sync`，包内 `assets/public` 停在 2026-09-30 18:03 的同步，第一次打出的 v68 因此带着旧页面资源却「构建成功」（包内 `index-C3meCUND.js` vs 当前构建 `index-DhS4HkVu.js`，`.gitignore` 忽略该目录所以 git 状态看不出来）。交付链固定为 `generate-catalog.cjs` → `build:android` → `cd sanye_android && npm run sync` → `gradlew`，并新增 [verify-android-assets.mjs](../sanye_deploy/verify-android-assets.mjs) 门禁（包内资源与 `sanye_client/dist-android` 逐文件 SHA-256 比对，忽略 `cordova.js`／`cordova_plugins.js`）＋8 项单测，接入 `android-check.yml`，同时写进[质量门禁](./quality-gates.md)与[工作流说明](../.github/workflows/README.md)。证据：`pnpm test:verify-android-assets` 8 通过、`pnpm verify:android-assets` 27/27 一致（修复前 27/29、8 项差异）、`gradlew --offline :app:assembleDebug :app:testDebugUnitTest :app:lintDebug` BUILD SUCCESSFUL、`apksigner verify` 退出码 0、`aapt dump badging` 复核版本号与 SDK 区间。交付链第一步的 `generate-catalog.cjs` 本轮还暴露一个数据驱动的退化：它的输出把《你的名字》的随包候选来源由 4 条收窄成 1 条，导致 3 项安卓 e2e 场景失败（本地 55 项 52 通过 3 失败；CI `android-check` #14 run 38019831269 同样失败），说明候选来源只剩一条时应用确实没有备用来源可切，已回退该数据改动并保留既有快照（回退后 55 项全通过），「生成器收窄候选来源」与「e2e 把随包来源写成常量」登记为待办。明细见[安卓原生工程](../sanye_android/README.md) v0.80。

更新记录：2026-10-10，v0.93，按 CI `依赖漏洞扫描` 的 Trivy 命中升级一条高危依赖并重建：`sanye_android/android/app/build.gradle` 的 `org.jsoup:jsoup` 1.18.3→1.23.2（CVE-2026-75140，高；Trivy 报的修复版本即 1.23.2，两套后端的同名依赖一并升级）。交付基线换到 `versionCode 45`／`versionName 5.4`——包内容变了就必须换号，否则会出现同号不同内容；本轮只升依赖与重建验证，功能与页面未改，也未重新交付到桌面。证据：`gradlew :app:assembleDebug :app:testDebugUnitTest :app:lintDebug :app:assembleRelease` 全部 `BUILD SUCCESSFUL`（首次执行因 Gradle 处在 `--offline` 报 `No cached version of org.jsoup:jsoup:1.23.2`，联网解析一次后缓存即可，CI 门禁不带 `--offline`）；`:app:assembleDebug` 11,451,490 字节（v0.92 为 11,382,802）、`:app:assembleRelease` 2,738,725 字节（未签名，v0.92 为 2,722,221，R8 仍生效）、`:app:testDebugUnitTest` 32 项 31 通过／1 跳过／0 失败、`:app:lintDebug` 0 error／7 warning、`aapt dump badging` 复核 `versionCode 45`／`versionName 5.4` 且仅 debug 带 `application-debuggable`。明细与边界见[安卓原生工程](../sanye_android/README.md) v0.79。

更新记录：2026-10-09，v0.92，按用户「检查一下安卓项目中的任何问题还有能优化的地方吗，这是最终的修改了」对安卓工程做全量审计并交付 VQ-62，本轮重建 debug 与 release，交付基线换到 `versionCode 44`／`versionName 5.3`。审计口径是「原生插件的异常与边界、交付包本身、以及页面侧会静默失效的路径」，共落地十七项，明细与逐条证据见[安卓原生工程](../sanye_android/README.md) v0.78。原生异常与边界六项：`getSettings` 的取库移入 try（异常冒到 Capacitor 插件线程后 Bridge 直接 rethrow，插件线程停摆且调用永不返回）、`clearMediaCache` 由只 catch `IOException` 改为 catch `Exception`、`search`／`preview` 的线程池提交兜 `RejectedExecutionException`、`setSettings` 检查 `insertWithOnConflict` 的 `-1`（写不进去也报「保存成功」）、新增 `onDowngrade` 并把加列改为 `PRAGMA table_info` 幂等、来源文本按 `Content-Type charset`／`<meta charset>` 解码（GBK 站点标题不再整片乱码）。控制字符校验四项调用从 `matches(".*[\\p{Cntrl}].*")` 改为预编译 `Pattern` + `find()`：`.` 默认不匹配换行，控制字符后面跟一个行终止符即可绕过（实测 `"line1\nline2\n"`、`"a\n\n"`、`"t\n"` 修复前判成合法），并补单测 `controlCharacterCheckDoesNotMissTrailingNewlines`。交付包七项：启动主题显式设置 `windowSplashScreenBackground`／`windowSplashScreenAnimatedIcon`／`postSplashScreenTheme`（此前 Android 12+ 显示系统底色加默认机器人图标）、删除不会被绘制的 `@drawable/splash` 与 11 张 splash.png（1020.3KB）、release 开 R8（未签名包 10,544,350 → 2,722,221 字节，`classes.dex` 7,668,792 字节 → 944.2KB，并用 `mapping.txt`／`seeds.txt` 复核插件类与 `@JavascriptInterface` 方法未被改名）、签名位改从 `SANYE_RELEASE_*` 读取（交付不再需要退到带 `application-debuggable` 的 debug 变体）、`aaptOptions` → `androidResources`、新增 `app/lint.xml` 并接入 `:app:lintDebug`（警告 22 → 6，0 error）、移除越权的 FileProvider（`external-path path="."`，随包代码无人使用）。页面侧四项：暂停时切画质／帧率不再静默失效（给「恢复播放后生效」并保留起播补挂）、后台返回的定格画面保留恢复入口、`closePlayer` 不再 `await reloadHistory()`（VQ-55 的写入等待由读取侧保留）、返回键监听器补卸载竞态兜底。证据：`gradlew --offline :app:testDebugUnitTest :app:lintDebug`（32 项 31 通过／1 跳过／0 失败，lint 0 error／6 warning）、`:app:assembleDebug`（11,382,802 字节）、`:app:assembleRelease`（2,722,221 字节，未签名）、`aapt dump badging`（`versionCode 44`／`versionName 5.3`，仅 debug 带 `application-debuggable`）、`pnpm typecheck`、`pnpm --filter @sanye/sanye_client build:android`、安卓浏览器门禁 15 个文件 55 项通过 0 失败、`pnpm docs:check` 1925/1925；`.github/workflows/android-check.yml` 补 `:app:lintDebug` 与 lint 报告上传，并像 `ci.yml` 一样加上 `push`（`feature-*`／`dev`／`test`／`release`）触发与 `concurrency`，否则直接推送的分支过不了安卓门禁。边界与[原生工程记录](../sanye_android/README.md)一致：真机安装、启动画面观感、R8 产物运行期行为与真实来源站点未在设备上验证，release 产物未签名。

更新记录：2026-10-09，v0.91，按用户「检查页面的样式与自然度有没有问题，以及视频播放的体验」与后续「全部进行修复并更新文档」交付 VQ-61：安卓端样式与播放体验逐条收口，只改代码与文档，未重新打包。样式与自然度：其一，兜底页令牌失效（唯一被量测确认的样式缺陷）——`--page-*` 只写在 `.android-app` 上，挂载失败兜底页在应用根节点之外渲染，实测 `background rgba(0, 0, 0, 0)`、`border-width 0px`；现主题令牌提到 `:root` 并补 `prefers-color-scheme: light` 覆盖与 `color-scheme`，门禁锁定「卡面不透明、边框非 0、浅深卡面必须不同」。其二，图标统一为 13 枚线性 SVG（`ICONS` + `.android-icon`）：此前顶栏与播放器用 `⌕／☀／☾／→／▶／❚❚／🔊／🔇／⛶／⤢` 这类自带字形的符号字符，码位不同会落到不同系统字体（emoji 字体还会接管），同一行的字面高度与基线不一致。其三，颜色与字号令牌化：品牌色收敛为 `--brand-*`（38 处引用）、主题面与文字色走 `--app-*`（49 处引用），字号 64 处改走 8 个 `--font-*`、行高 7 处改走 `--leading-*`，替换逐项取原值（计算样式零变化）；量测口径下「未出现在任何令牌声明里的 hex」由 84 种降到 81 种，剩余 27 处一次性字号与 12 处一次性行高仍是字面量（标题 `rem`、`clamp`、单点像素），未强行收敛；另补一条 `prefers-reduced-motion: reduce` 的统一收口（此前整表只有按钮一条规则）。其四，竖屏不再丢功能：`.android-player-tool--more` 整组此前在竖屏隐藏（换集必须先横屏），现只把画质与帧率（`--advanced`）留在放大态，竖屏保留下一集、选集、音量；全量审计抓到这处改动的副作用（系统字体放大 ×2 时「下一集／选集」文字被 44px 固定方块裁掉），已改为宽度跟内容走的 `--text` 工具并让紧凑条允许换行（×2 下加宽会把最右「放大」挤出屏幕，实测 353..395）。播放体验：其一（最严重），放大态信息不可见——舞台 `fixed inset: 0; z-index: 30` 覆盖整个视口，舞台外的错误块与线路提示完全看不见，用户只看到黑屏且没有重试入口；现新增舞台内 `.android-player-alert`（错误／来源错误／缓冲／换线／后台恢复／线路提示六类合并一条，带「切换线路／重试当前线路／继续播放」），放大态不再渲染舞台外同类提示。其二，首帧之后卡顿无兜底——stall 看门狗四个分支都因 `hasFirstFrame` 直接返回；现 `waiting／stalled` 起 12 秒看门狗（`timeupdate` 清表）并按线路失败处理，期间给「网络较慢，正在缓冲…」，非致命 `bufferStalledError／fragLoadError／fragLoadTimeOut` 同样提示。其三，进度覆盖与跨线路续播——`persistProgress` 增加「秒级覆盖保护」，`restorePosition` 精确匹配失败后取同集任意线路最靠前的进度，本地查不到记录时补一次 `reloadHistory(false)`。其四，取消拖动回位——`beginSeek` 记录 `seekOriginSeconds`，`cancelSeek` 写回原位并恢复档位预览。其五，随包线路重试——不再把 `bundled:<作品>:<线路>` 当来源页地址发给原生（会被 `allowedDetail` 按非公网主机拒绝），改为直接用原直链重建会话。其六，HLS 移动端参数——`capLevelToPlayerSize`、`maxBufferSize: 40MB`、`startLevel: -1`，自动降档时提示实际档位。其七，音量落盘——新增 `settings.volume`（0~1，原生键值表无需迁移），拖动 400ms 合并写入、启动恢复（此前每次启动跳回 100%）。其八，监听器与计时器——`volumechange` 具名化并在 `disposePlayer` 摘除，`onBeforeUnmount` 收掉 12 个在途计时器。其九，桥接调用 JS 侧期限——搜索与预览补 15 秒 `withNativeTimeout`，悬空的 `previewPending` 记录随之清理。其十，缓存清理入口——`clearMediaCache` 从此前「声明未调用」变为「我的 → 存储 → 清理媒体缓存」，同时清原生缓存目录与内存分片表。证据：`pnpm typecheck`、`pnpm --filter @sanye/sanye_client build:android`、安卓浏览器门禁 15 个文件 55 项 55 通过 0 跳过 0 失败（新增 `e2e/android-playback-resilience.test.cjs` 8 项）、`gradlew --offline :app:testDebugUnitTest`（31 项 30 通过／1 跳过／0 失败）、`pnpm docs:check` 通过；同步[接口契约](./api-contract.md) v0.24、[数据库设计](./database-design.md) v1.11、[性能优化指南](./performance-optimization-guide.md) v1.3、[开发任务清单](./development-tasks.md) v3.15、[安卓需求草案](../product/android-requirements.md) v0.46 与[安卓原生工程](../sanye_android/README.md) v0.77。边界：本轮无视觉模型可用，样式结论来自计算样式与像素量测（全量审计 234 个场景问题种类 0、12 个页面×外观截图与 `report.json` 在 `sanye_deploy/.local/android-style-review/`，供人工复核且未经看图确认）；真机触控、系统字体放大、真机跨版本迁移与真实来源站点仍未实测；`versionCode 43`／`versionName 5.2` 的现有交付包未在本轮重建。

更新记录：2026-10-09，v0.90，按用户「检查所有接口的响应方式以及速度是否存在不合理的地方」得出的审计结论交付 VQ-60：安卓端没有 HTTP 接口，十四项 Capacitor 桥接方法就是它的接口，而 Capacitor 把全部插件方法投递在**同一条** `CapacitorPlugins` 线程上，因此「响应方式」与「速度」都要按这条线程的占用与排队来判定。登记与本轮落地六类问题：其一，搜索假空——两个搜索入口都失败或超时时返回空列表并 `resolve({hits:[]})`，界面显示「没有找到匹配作品」，而客户端的静默重试只对 reject 生效，于是重试永不触发；现改为「任一入口真的取到页面（哪怕 0 条）即为确实无匹配，全失败才 `reject(E_SOURCE_UNAVAILABLE)`」，客户端重试随之真正生效。其二，排队与期限——搜索与详情预览此前共用 6 线程预览池（首集探测是阻塞式 HTTP 读、无法中断），池满时搜索连任务都排不上；现搜索独立成两线程池、竞速池由 2 加到 4，并把 15 秒整体期限从任务体内挪到入队前起算。其三，本地库——SQLite 升到 v7：新增 `saved_media_title (title)` 与 `watch_history_recent_full (updated_at DESC, media_url ASC, episode_id ASC, line_id ASC)`，让 v6 的封面回填不再逐行全扫片库、历史读取不再做临时 B 树排序，且标题索引先于回填创建；插件装载时用 daemon 线程预热一次数据库，把迁移移出用户操作路径。其四，错误可诊断——`SanyeCatalog` 九个与 `SanyePlayer` 三个方法全部改为带错误码的拒绝并把异常交给 Capacitor（它只在 `ex != null` 时写日志），此前真实 SQLite 异常被静默吞掉。其五，其它响应方式——预览标题缺失不再整次失败、首集探测保留已完成结果、预览缓存超限只淘汰最快过期的一条（原先满 24 条整表清空）、`clearMediaCache` 计数含子目录、`SanyePlayer` 三方法加 try/catch 与 `handleOnDestroy` 复位、播放器窗口不可用时明确报错。其六，客户端——`list`／`listHistory`／`getSettings` 补 8 秒上限（原先只有 `recordProgress` 有，读取类一旦不回消息就永久停在「正在读取」）、封面按原生规则先收敛再写、预览标题缺省时回落到搜索命中或已保存作品标题。证据：原生 JVM 单测 `gradlew --offline :app:testDebugUnitTest`（30 通过／1 跳过／0 失败）、`pnpm typecheck`、`pnpm --filter @sanye/sanye_client build:android`、安卓浏览器门禁 14 个文件 47 项通过 0 失败（新增「来源不可用时静默重试一次并提示暂不可用，而不是显示没有找到」）、`pnpm docs:check` 1849/1849；同步[接口契约](./api-contract.md) v0.23、[数据库设计](./database-design.md) v1.10、[性能优化指南](./performance-optimization-guide.md) v1.2、[开发任务清单](./development-tasks.md) v3.14 与[安卓原生工程](../sanye_android/README.md) v0.76。边界：真机跨版本迁移、真实来源站点结构与真机耗时仍未实测；`versionCode 43`／`versionName 5.2` 的现有交付包未在本轮重建。

更新记录：2026-10-08，v0.89，按用户「现在有些按钮的响应方式与速度存在不合理的地方，进行优化」处理安卓按钮的响应方式与速度（只改前端，未重新打包），新增永久门禁 `e2e/android-button-response.test.cjs` 并接入 `.github/workflows/android-check.yml`。先量测后修改：新增探针 `sanye_deploy/.local/measure-button-response.cjs`（`hasTouch` 上下文 + 真机同宽 390×844，逐项记录按住期间的样式变化、`touch-action`／默认点击高亮、按下到目标状态的毫秒数、连点两次的原生调用次数、在途改关键词是否发出新检索），改前报告 `sanye_deploy/.local/android-button-response/before.json`。其一，`android.css` 补交互语义：此前样式表里**没有任何按钮的 `:active` 规则**，四个抽样（导航片库、顶栏主题切换、搜索入口、首页作品卡）按住 60ms 期间计算样式全部「无任何变化」，唯一反馈是 WebView 松手后闪一下的默认灰罩 `rgba(0,0,0,.18)`，`touch-action` 为默认 `auto`（双击缩放等待）、`transition: all 0s`；现加 `.android-app { -webkit-tap-highlight-color: transparent; touch-action: manipulation }`、按钮 `-webkit-user-select: none`／`-webkit-touch-callout: none`，以及 `.android-app button:not(:disabled):active, .android-app button:not(:disabled).is-pressed { transform: scale(.97); opacity: .92 }` + `transition: transform/opacity .08s`（`prefers-reduced-motion: reduce` 下只留透明度）。按下态不能只靠 `:active`：合成触摸实测按住 160ms 仍 `activeMatches=false`（WebView 对可滚动页面里的元素同样要等手势判定），因此模板根节点加 `@pointerdown="markPressed"`／`@pointerup`／`@pointercancel`／`@touchmove.passive="clearPressed"`，`markPressed` 给命中的按钮挂 `.is-pressed`（`closest('button')`，禁用按钮跳过），`clearPressed` 在抬起、取消、开始滑动时复位，并带 1.2 秒兜底定时器避免手指移出窗口后停在按下态。**只对 transform/opacity 做过渡**：颜色过渡会让「点完立刻读计算样式」的断言读到中间值。其二，`updateSettings` 改乐观更新：先改 `settings.value` 再写原生，失败回滚并 `notifyOnce`，并用 `settingsRequest` 序号丢弃并发写入的旧响应（改前主题切换与播放速度要等 `setSettings` 返回，原生写入 180ms 时实测 198ms 才变色）。其三，`toggleFavorite` 先翻转列表项再写原生、失败回滚到原值，并用 `favoritePending` 集合按作品拦截在途重复点击（改前反馈要等 187ms，连点两次真的写 2 次）。其四，`savePreview`／`collectPreview` 增加 `previewSaving` 在途守卫与按钮态（`:disabled` + 「保存中…／收藏中…」），改前连点两次会在本机片库留下两条同地址作品（实测 `save` 调用 2 次）。其五，`searchSources` 去掉 `if (sourceLoading.value) return` 的静默丢弃：改为同一关键词不重复打来源、不同关键词直接取代旧检索，并让只有最新一次请求能收掉 `sourceLoading`（改前实测输入框显示「第二」而列表仍是「第一」的结果，桥接只收到一次检索）。其六，`clearHistory` 去掉 `window.confirm`：改同一颗按钮的应用内两步确认（`clearArmed` 3 秒自动复位 + `clearRunning` 禁用 + `.is-armed` 用 `--page-danger` 描边标出），原生对话框会冻结页面且样式与应用无关。验收：探针改后报告 `after.json`（按下反馈四项真实指针按下均有 `transform` 0.976／`opacity` 0.935、触摸按下四项均 `is-pressed=true` 且 `transform` 0.971、取消后复位、按钮 `:active` 规则 2 条、默认高亮 `rgba(0,0,0,0)`、根节点 `touch-action: manipulation`、收藏 187ms→3ms、主题 198ms→4ms、连点两次各 2 次→1 次、在途改关键词由 `["第一"]`→`["第一","第二"]`）；新门禁 5 项（按钮 `:active` 与默认高亮/双击缩放语义并发起一次真实触摸按下验证按下态与抬起复位、触摸点按仍能落到按钮上、原生写入 300ms 下主题与收藏须 150ms 内生效、同一帧连点两次各只写一次、在途改关键词必须发起新检索、两步确认且 `window.confirm` 调用 0 次），安卓门禁 14 个文件 46 项 46 通过 0 跳过 0 失败；`pnpm typecheck`、`pnpm build`、`pnpm docs:check` 通过；全量审计 `sanye_deploy/.local/android-ui-audit.cjs` 234 个场景问题种类 0、问题实例全部为已锁定取舍。本轮未重新打包，现有交付仍为 v66。真机触控手感与系统字体放大仍待环境。
更新记录：2026-10-08，v0.88，按用户「看一看安卓端的前端的问题，我要求做的完美」做一轮安卓前端系统复核与修复（只改前端，未重新打包），新增永久门禁 `e2e/android-theme-parity.test.cjs` 并接入 `.github/workflows/android-check.yml`。其一，默认主题路径缺失（最严重）：默认主题是跟随系统 `data-theme=system`，而浅色规则此前只补了显式浅色 `[data-theme=light]`——系统浅色下 `.android-app[data-theme=system]` 仍压着深色 `--app-bg` 与 `radial-gradient(ellipse at 75% 3%, rgba(42, 74, 118, .35))`，`--app-surface` 仍是 `#102540`，修复前实测「收藏」筛选芯片是冷灰 `rgb(215,217,215)–rgb(224,224,220)`（显式浅色为暖色 `rgb(248,238,223)`，边框 `#d0c9bd`）、对比度 3.18，片库/历史/详情/播放器整页仍是深色外观；现补齐 23 条系统浅色对应规则（`.android-app` 底色径向遮罩、`.android-episode-grid button`、`.android-cover-empty`、`.android-top-search`、`.android-list li`、`.android-player-controls`、`.android-player-stage` 等，含 `html:has(...)` 画布底色），并加静态门槛：样式表里每条 `[data-theme=light]` 选择器都必须在系统浅色媒体查询内有 `[data-theme=system]` 对应项。其二，浅色对比度四处不达标：弱色令牌 `#5c6f78` → `#556872`（页面最暖处 `rgb(248,235,217)` 上 4.47 → 4.95）、列表与目录小字去掉 `#687c84` 覆盖（`#fffaf1` 卡面上 4.20 → 走令牌 5.59）、详情页导语 `#536873` → `#4d606b`（`rgb(234,221,218)` 上 4.41 → 4.95）、浅色导航标签 `#617581` → 令牌（`rgb(247,247,239)` 上 4.46 → 5.40）。其三，样式表本身的两处陷阱：`.android-app` 写了第二套主题令牌（`#0d141e`／`#91a0ae`，整组被后面的同名令牌覆盖，改它没有任何效果）已删除；`.android-history-rail`／`.android-history-card` 是横向货架时代的死样式（组件里已无该 class，e2e 断言的是 `.android-history-list li`）共 6 条已删除。其四，触摸命中区：画质/帧率/选集浮层行此前 24–28px（「关闭」实测 30×28），低于 v0.14 的 36px 契约，现统一 `min-width/min-height: 36px`；行高放开后帧率浮层 8 行约 296px，浮层像素上限由 262px 提到 306px（竖屏一次显示完，横向空间不足仍按 `60dvh` 收缩并滚动）。其五，放大态控件可见性：320–360px 视口下整排控件内容 356px > 行宽 296／336px，而 `.android-player-controls-row` 是 `flex-wrap: nowrap; overflow-x: visible`，最右「退出横屏」落在 326..368——320px 下完全看不到也点不到；现只在放大态（`:is(:fullscreen, .android-player-stage--expanded)`）允许换行并给末位键 `margin-left: auto`（放大／退出键仍贴整排最右），竖屏紧凑条保持 `nowrap`。其六，死代码与文案：删掉只写不读的 `playerLoading` 与死函数 `togglePlayerMute`；首页导语由 `catalogSnapshot[0].lines.length`（2）改为整包求和（6 部作品 71 条线路）；时段标题 `h3`→`h2`、顶栏搜索标签补省略号；删除 v0.14 就已失效的「自动播放」开关行（`settings.autoPlay` 保留给 PC 口径，无界面入口）。其七，审计工具：`sanye_deploy/.local/android-ui-audit.cjs` 增加遮挡判定（`elementFromPoint`，被浮层压住的文字与跨层几何相交的可点元素不再计入结论）与逐元素截图复核（此前整屏坐标映射会采到浮层颜色，产生 `rgb(197,202,205)` 一类幻影背景），字号下限由 11px 收到设计系统实际的 10px（`10px` 是既定小标签档：导航标签、导语、空态）。其八，浅色主题的画布底色与挂载兜底页：`:root` 的深色 `#081428` 此前只被 `body` 的浅色盖住，body 盒子之外的区域（滚动回弹的橡皮筋、被祖先 `overflow` 裁掉的部分）在浅色主题下会露出深色，现补 `html:has(.android-app[data-theme=light]) { background: #f7f3e9 }` 与系统浅色媒体块内的同名规则，并保持「播放器放大态的 `html:has(...) { background: #000 }` 写在更后面、仍然优先」的顺序；挂载失败兜底页（`sanye_client/src/android.ts` 在 `app.mount()` 抛错时写进 `#app` 的 `.android-mount-failure`）此前写死深色卡面 `#172330`／`#e7edf5` 与浅黄字按钮 `#eaf2c4`——浅色主题下按钮文字压在近白卡面上几乎看不见，现改用主题令牌与全局药丸按钮配色（`#eaf2c4` 底 / `#172438` 字）。其九，审计工具补可见性护栏：元素没完整露在视口内时不再采样——横向货架（`scroll-snap-type: x mandatory`）里被 `overflow` 裁掉的第三张卡，其 `small` 的自身截图含画布底色，曾被报成对比度 3.16（背景 `rgb(8,20,40)`，与元素栈 `small > span.android-catalog-copy > button.android-catalog-open > li` 上的实际卡面矛盾）；同一步改为「不达标时隔 200ms 复采一次」。验收：`pnpm typecheck`、`pnpm build`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/player-policy.test.mjs e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs e2e/android-schedule.test.mjs e2e/android-bundled-fallback.test.cjs e2e/android-episode-order.test.cjs e2e/android-search-retry.test.cjs e2e/android-player-preferences.test.cjs e2e/android-player-stability.test.cjs e2e/android-enhancement-tiers.test.cjs e2e/android-ui-polish.test.cjs e2e/android-theme-parity.test.cjs`（13 个文件 41 项 41 通过 0 跳过 0 失败）、探针 `sanye_deploy/.local/verify-player-menu-targets.cjs`（320/360/390 三个宽度：控件全部在视口内；画质 4 行、帧率 8 行、选集 1 行，每行 36×36，帧率浮层 298px 一次显示完）与 `sanye_deploy/.local/android-expanded-row-geometry.cjs`；证据 `sanye_deploy/.local/android-theme-parity/report.json`（系统浅色与显式浅色逐项相同：「收藏」5.03、末位动作 9.52、选集 `rgb(232,227,218)`、占位封面米色）与 `outline.json`（五个分区的标题大纲）。全量审计 `node sanye_deploy/.local/android-ui-audit.cjs`（234 个场景 = 14 个场景 × 5 个宽度 × {深色, 系统浅色, 显式浅色} + 6 个页面 × 字体放大 1.3×/2× × 深浅两套外观）最终结果：问题种类 0，问题实例 143 全部是已锁定取舍（竖屏进度条命中区 28px 与音量拖动条本身窄，命中区由 36px 工具按钮承担），报告见 `sanye_deploy/.local/android-ui-audit/report.json`；浅色「深色孤岛」扫描 `sanye_deploy/.local/scan-light-dark-islands.cjs`（首页/详情/片库/排期/历史/我的，逐元素求实际生效背景）为 0 条；`sanye_deploy/.local/scan-dark-declarations.cjs` 确认样式表里未标主题的深色声明都已有浅色对应，或属于设计上本就该深的区块（英雄区、播放器画面与控制条、占位封面）。

更新记录：2026-09-30，v0.71，按用户第九轮反馈「播放进度保存失败，播放器的进度条与按钮分隔太远而且排版不好看，放大之后画面还是移位并且左侧空白，画质与帧率还是只有两档」交付 v52（`versionCode 29`／`versionName 3.8`），四项均给出根因、修复与可复核证据。其一，播放进度保存失败（根治）：原生 `recordProgress` 用直链媒体校验 `validUrl` 去校验观看历史的身份地址，而来源播放页地址天生带查询参数（`?from=search`）或片段，只要带一个参数整条历史就被拒（`call.reject("观看进度参数无效")`），用户看到的就是「播放进度保存失败」；新增 `validRecordUrl`（https、公网域名、无凭证、无控制字符、≤2048，允许查询参数与片段）供 `recordProgress` 与 `save` 使用，`validUrl` 只保留直链媒体语义；前端 `persistProgress` 新增 `safeLabel` 收敛标题/选集/线路长度与控制字符、位置不超过时长、地址非公网 https 时跳过本次记录，失败由常驻错误条改为 `notifyOnce`（只出现一次）。其二，进度条与按钮行排版：`.android-player-seek` 由 `height: 38px; margin: -6px 0 -4px`（命中区压进按钮行 4px，点按钮会被进度条抢走点击）改为 `height: 34px; margin: 0 0 -6px`，轨道改为固定 `top: 9px` 贴住按钮行，全屏控件左右内边距由 `max(6px, …)`／`max(12px, …)` 的不对称改为两侧 `max(12px, …)`；实测（390×844 与 844×390 两种视口）按钮行底到轨道中心由 15px 收到 12.5px，命中区与按钮行的重叠由 −4px 变为 +2px，竖屏控件条高 84px→82px。其三，放大后移位与左侧空白（两处根因）：`sanye_client/index.html` 的 viewport 缺 `viewport-fit=cover`，且 `values/styles.xml` 的 AppTheme 缺 `android:windowLayoutInDisplayCutoutMode=shortEdges`，横屏时刘海/挖孔那一条被系统排除在内容区之外，全屏画面因此被推出一条空白；另外 `.android-player--inline` 的出血量 `calc(-1 * max(18px, env(safe-area-inset-left)))` 与页面内边距不同源（横屏刘海 30px 时左侧多出 12px，页面被撑出横向滚动，看起来也是「移位」），统一改为 `--page-gutter`（页面内边距与播放器出血同源，≤380px 分支一并改）；`SanyePlayerPlugin.setImmersive` 进入全屏时设置挖孔模式与 `setDecorFitsSystemWindows(false)`，退出时恢复。其四，画质与帧率只剩两档：`MOBILE_ANIME4K_PROFILES` 增 `sharp`（原生 `validSetting` 白名单同步加 `sharp`，画质菜单变为关闭/性能/均衡/锐化），帧率菜单列全 `60/90/120/144/165/240`，屏幕显示不了的档标注「本机上限 X Hz」并置为不可选（不再只渲染两行）；刷新率探针由中位数改为第 25 百分位并对齐标准刷新档（8% 容差），避免一次起播抖动把高刷屏误判成 60Hz。证据：`pnpm typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs`（新增四组门禁：进度条命中区不得压住按钮行且轨道间距 6–18px、画质四档、帧率梯级含 90/120 FPS 且有不可选档、进度负载地址为公网 https／标题不超长／位置与时长有限）、`gradlew --offline :app:testDebugUnitTest :app:assembleDebug`（新增 `recordUrlAcceptsSourcePageAddresses` 与画质 `sharp` 用例）；修复后验收截图 `sanye_deploy/.local/android-shots/after-1-portrait.png`、`after-2-fullscreen.png`、`after-landscape-2-fullscreen.png`、`after-landscape-3-quality.png`、`after-landscape-4-fps.png`。

更新记录：2026-09-30，v0.58，按用户第八轮反馈「首页的下面的推荐内容的文字是白色的看不清楚，全屏之后视频画面没有占满屏幕旁边还有白色的，观看历史没有封面，画质与帧率还是只有以前的，优化去哪了，报错设置保存失败，你这个报错就出现一次就行了，到处都是报错信息，这些都是反复修改不好的问题，务必根治并验证」交付 v51（`versionCode 28／`versionName 3.7）。其一，首页推荐卡白字（根治）：`android.css 的 `.android-catalog li 此前硬编码 `color: #f8f3e7／`small: #afc2cf，只有 `[data-theme=light] 有覆盖，`[data-theme=system] + 系统浅色时只换了卡面背景而没换文字，Playwright 实测文字 `rgb(248,243,231) 压在 `rgb(247,243,233) 上对比度只有 1.0；改为取 `var(--app-text)／`var(--app-muted)，三套主题共用一处定义，浅色系统下对比度回到可用区间。其二，全屏两侧露白（根治）：根因在原生而不在 CSS——`capacitor.config.json 缺少 `backgroundColor（Capacitor 的 WebView 底色默认是白），`AppTheme.NoActionBar 又继承 `Theme.AppCompat.DayNight（浅色系统下窗口底色为白），全屏时 WebView 与屏幕之间的缝隙就把白色透出来；现补 `"backgroundColor": "#081428"，新增 `res/values/colors.xml 与 `res/values-night/colors.xml 的 `sanye_window_background（浅色 #f7f3e9／深色 #081428）并在 `styles.xml 设 `android:windowBackground、`android:colorBackground，CSS 侧同时把 `html 一并压黑（原先只压 `body）；放大态实测舞台底色 `rgb(0, 0, 0)、视频 `object-fit: cover 铺满。其三，观看历史封面：`historyCover 在记录没落盘封面时先按作品身份回填同一作品在片库里的封面，最后才用随包占位图；原生 SQLite v5→v6 新增 `backfillHistoryCovers，按 `media_url、再按 `title 把空封面从 `saved_media 回填一次。其四，画质与帧率「优化去哪了」（根治两条）：`changeFrameTarget 把数字档（60／90／…）直接发给原生，而原生 `validSetting("frameTarget", …) 只收字符串，随即 `call.reject("设置参数无效")，结果是档位永远存不下来、还每次弹「设置保存失败」——`catalog.ts 新增 `FrameTargetSetting 字符串档位类型与 `frameTargetSetting() 转换，原生 `validSetting 同时接受数字与字符串；`applyEnhancement 失败路径原先把 `qualityProfile／`frameTarget 强制清成关闭档，用户看到的就是「优化没了」，现改为保留用户所选档位、只提示一次并可再点档位重试。其五，报错只出现一次：新增 `notifyOnce（同一条文案一次运行只出现一次、6 秒自动收回）与顶栏下唯一的 `.android-notice 渲染点，`updateSettings 失败不再占用全局错误条，播放器两个菜单里重复渲染的告警段一并删除。验证：`pnpm --filter @sanye/sanye_client typecheck、`build:android、`node --test e2e/android-ui.test.cjs／`android-ui-polish.test.cjs／`android-bundled-fallback.test.cjs（新增门禁：浅色推荐卡对比度 ≥ 4.5、放大态底色纯黑且视频 cover、60 FPS 按字符串落盘、增强失败保留档位、设置保存失败只提示一次且不占全局错误条）、`gradlew --offline :app:testDebugUnitTest :app:assembleDebug（新增 accepting 数字档断言）、`aapt dump badging 复核 `versionCode 28／`versionName 3.7。

更新记录：2026-09-30，v0.87，按用户澄清「只是列表中要实时的挡位不是让你写降价到哪，列表的大小的决策永远不要变，写在文档里」修正 VQ-59 的列表口径并交付 v66（`versionCode 43`／`versionName 5.2`，12,422,660 字节，SHA-256 `D6FAF7A56B0A8A0518AB9F6D3A82D8D10E58AAF0E560B40BD5BD805E25817629`）：撤掉「已降到 X／生效」文字后缀，改为列表高亮实时生效挡位（画质按 `effectiveProfile`、帧率按实测目标帧率判定，落不到列表档位时回退到用户选择）；把列表尺寸与文案登记为**锁定决策**并在 `e2e/android-ui.test.cjs` 增加门禁——选中项从「关闭」换成「锐化」后，浮层盒子与每一行宽度必须逐项一致、文案仍是纯挡位名、且恰好一个实时挡位被高亮。实测 240 极致帧率下请求「均衡」时列表仍为 [关闭,性能,均衡,锐化] 且高亮为性能。详见[画质与帧率进阶优化开发计划](./player-quality-development-plan.md) P19。
更新记录：2026-09-30，v0.86，按用户反馈「切换挡位或者降级时画面与声音出现明显的波动，降级之后在列表上并没有体现出来，画质与帧率切换要丝滑，高画质帧率情况下拖动进度条速度过慢」交付 VQ-59：Worker 新增 `config`／`preview` 命令，会话新增 `configure()`／`setPreview()`，页面换档走原地重配置快路径，列表写出「已降到 X／生效」，定位预览只出原帧并跟手。实测切档后画布未重建、暂停 0 次、速率 1、补间层去留 0；240 帧率下列表为 [关闭,性能（生效）,均衡（已降到性能）,锐化]；1.6 秒拖动 8 次预览更新且不暂停。详见[画质与帧率进阶优化开发计划](./player-quality-development-plan.md) P19。
更新记录：2026-09-30，v0.85，登记 VQ-58 的抖动量化：只读稳定性累计 + 页面诊断出口 + 持续播放稳定性断言。最坏工况（CPU 光流、无头 Chromium、源约 15fps）持续播放 9 秒的抖动量全为 0（画面停住／倒退／卡断／调度饿死／后端切换／播放中降档／停顿），`contentJumps` 只记录不断言（含源侧断档）；真机 GPU 光流与硬件解码工况尚未测量。详见[画质与帧率进阶优化开发计划](./player-quality-development-plan.md) P18 与[安卓原生工程](../sanye_android/README.md) v0.73。
更新记录：2026-09-30，v0.84，登记 VQ-57 的画质增强 WebGPU 化主体（未接入、未重打包）：转译器、手写段落、档位计划、WebGPU 运行时与 Electron 验收台/门禁均已落地并通过门禁；与原链路的平均差为 9.24/255（均衡）与 18.27/255（超分），尚未逐像素一致，因此保持 WebGL 为唯一生效路径；「性能」「锐化」两档未覆盖并明确回退。详见[画质与帧率进阶优化开发计划](./player-quality-development-plan.md) P17 与[安卓原生工程](../sanye_android/README.md) v0.72。
更新记录：2026-09-30，v0.71，按用户澄清「我说的是中间的进度提示不是音量与亮度」交付 v64（`versionCode 41`／`versionName 5.0`），落地 VQ-56：恢复画面中间的提示条并限定给亮度与音量（进度提示不再出现）、抬手 700ms 后收起、进度交互立即清空，门禁与验收探针按新语义重写；详见[画质与帧率进阶优化开发计划](./player-quality-development-plan.md) P16，原生工程记录见[安卓原生工程](../sanye_android/README.md) v0.71。
更新记录：2026-09-30，v0.70，按用户选择「在 WebView 内升级：WebGPU 超分 + 修好 GPU 运动估计」交付 v63（`versionCode 40`／`versionName 4.9`），落地 VQ-55：运动场迟到时借用上一帧运动场继续按相位插值（不再重复原帧）、稳定性护栏区分「迟到」与「场不对」（迟到先回稳定模式再考虑 CPU）、画面推进计数按报告窗口清零；详见[画质与帧率进阶优化开发计划](./player-quality-development-plan.md) P15，原生工程记录见[安卓原生工程](../sanye_android/README.md) v0.70。
更新记录：2026-09-30，v0.69，按用户「我要的是全屏状态下在那选，删除你这个设计」交付 v50（`versionCode 27`／`versionName 3.6`），把上一版（v49）的竖屏入口与 v48 的「我的 → 播放增强」分组一并删除：档位选择回到放大后的全屏浮层，这是用户明确要的位置。删除项一，`android.css` 的竖屏规则回到 `.android-player-stage--compact .android-player-tool--more { display: none; }`（去掉 `:not(.android-player-tool--enhance)` 与 `min-width: 52px`），`androidApp.vue` 两枚按钮去掉 `android-player-tool--enhance` 类，竖屏恢复只留播放、进度、时间与放大。删除项二，设置页去掉整个「播放增强」分组（画质增强／帧率增强两个 `<select>`）与只服务于它们的 `onQualityProfileChange`／`onFrameTargetChange`，「我的」不再有任何下拉。保留项：放大后的浮层本来就是档位入口——「画质」菜单给出关闭／性能／均衡（`MOBILE_ANIME4K_PROFILES`）与按片的清晰度档位，「帧率」菜单给出原始／自动／60 FPS 与随片源帧率，按钮文案即当前档位（未选显示「画质／帧率」，选中显示「均衡」「自动帧率」「60 FPS」「360P…」）。门禁同步：竖屏断言恢复为「画质与帧率必须不可见」，设置页断言恢复为「不应有任何下拉」，并新增放大态档位用例——画质浮层前三项为 `关闭／性能／均衡`，选「均衡」后按钮文案变「均衡」且 `setSettings` 落盘 `qualityProfile: balanced`；帧率浮层前三项为 `原始／自动／60 FPS`，选「自动」后文案变「自动帧率」且落盘 `frameTarget: auto`；用例结尾把两档复位到关闭／原始，避免影响后续断言。验证：安卓 e2e 23 项（19 通过／4 跳过／0 失败）、`pnpm typecheck`、`pnpm build`、`pnpm test:player-policy` 12/12、`gradlew --offline :app:testDebugUnitTest :app:assembleDebug` 成功；`aapt dump badging` 为 `versionCode 27`／`versionName 3.6`／`三叶动漫`；APK 12,417,708 字节，SHA-256 `B60ED4BB4FBC61A8FC9CB7DBAFF6F7E3AB47D34D0096D32004F49DD264F3109F`；v49 安装包已归档到 `sanye_deploy/.local/android-retired/`。真机触感与真实来源仍为待环境。

更新记录：2026-09-30，v0.68，按用户「就是之前进行的画质与帧率优化在播放器里能够选择挡位」「把我的里面的状态放在播放器里」交付 v49（`versionCode 26`／`versionName 3.5`）。根因：`.android-player-stage--compact .android-player-tool--more { display: none }` 把「画质」「帧率」连同下一集、音量、选集一起在竖屏隐藏，增强档位（VQ-46 的档位删减、VQ-47 的安卓适配）只有在点「横屏放大」之后的浮层里才能选，竖屏根本找不到入口。改动：给两枚入口加 `android-player-tool--enhance`，竖屏隐藏规则改成 `:not(.android-player-tool--enhance)`，即竖屏保留播放、进度、时间、放大与画质/帧率入口，下一集/音量/选集仍只在放大后使用；竖屏这两枚入口补 `min-width: 52px`（档位选中后文案会变成「自动帧率」这类 4 字标签），触控高度沿用 36px 契约。播放器按钮文案本来就是档位状态本身（未选显示「画质／帧率」，选中后显示「均衡」「自动帧率」「60 FPS」「360P…」），因此这两枚入口同时充当「我的里面的状态」在播放器里的读数。「我的 → 播放增强」的两个下拉继续作为跨作品偏好入口（v48 已交付），与播放器菜单共用 `changeQualityProfile`／`changeFrameTarget` 落盘。验证：安卓 e2e 23 项（19 通过／4 跳过／0 失败），竖屏断言由「画质/帧率必须不可见」改成「必须可见」并新增「竖屏点开画质/帧率菜单能看到增强档位」「竖屏控制条不换行、不横向溢出、触控高度 ≥36px」；实测竖屏控制条为 `开始播放 44×44／画质 52×36／帧率 52×36／横屏放大 32×36`；`pnpm typecheck`、`pnpm build`、`pnpm test:player-policy` 12/12、`gradlew --offline :app:testDebugUnitTest :app:assembleDebug` 成功；`aapt dump badging` 为 `versionCode 26`／`versionName 3.5`／`三叶动漫`；`dist-android` 27 个文件对应打包 `public` 29 个；解包 APK 后 `assets/public/assets` 内 CSS 与 JS 均命中 `android-player-tool--enhance`；APK 12,429,177 字节，SHA-256 `FDB0090DD1F9D4D1F3476942C09C140FCC59A983B6EF3161402A4ECEDBCBC162`。真机触感与真实来源仍为待环境。

更新记录：2026-09-30，v0.67，按用户第九轮反馈（“播放器太小，以及进度条位置太上，不要播放器里的×，下面的选集不同线路的描述方式不对，如果是电影不应该是第几集，主页下面的文字看不到，观看历史没有封面，观看历史有的会保存失败，搜索第一次有可能失败，我的空间数据那一块删除用户看不懂，观看历史我要求是左右滑动查看所有是变成一个竖着的列表，注意排版问题，每次重新进入搜索的时候上一次的文字没有消失，加上即时搜索功能”“关闭入口直接删掉”“帧率与画质之前的优化并不能在播放器里才选择”）交付 v48（`versionCode 25`／`versionName 3.4`）。其一，播放器尺寸与边框：`.android-player.android-player--inline` 按页面内边距出血（`-18px`，≤380px 随 14px 内边距收成 `-14px`），`> :not(.android-player-stage)` 再把标题行等内容收回 14px，画面去掉自己的圆角与描边只保留卡片一层边框，实测竖屏画面由 342×192 增到 388×218，360px 视口下 `scrollWidth == innerWidth` 无横向溢出。其二，进度条位置：控件列按 `order` 重排（菜单 -1／按钮行 1／进度条 2），进度条从画面中部压到按钮行下方，竖屏单手可及。其三，放大铺满：给内嵌卡画面的负外边距补 `:not(:fullscreen):not(.android-player-stage--expanded)` 守卫并加 `margin: 0`／`aspect-ratio: auto`，实测横屏放大 844×390@0,0、竖屏 390×844@0,0（修复前为 872×390@-14／418×844@-14 的移位与不铺满）。其四，关闭入口全部删除：去掉画面上的 `.android-player-close`、浮层标题行的「关闭」和观看页的「收起播放器」，退出统一走安卓返回键既有分支 `if (selected.value) closePlayer()`，测试侧新增 `nativeCallback` 桥接捕获同一条回调来模拟真机返回。其五，电影线路描述：新增 `episodeSections`／`movieLike`，每条线路只有一个条目时按线路并成一组「线路」，条目标签改成线路名（《你的名字》＝正片／HD中字），`episodeLabels` 与 `nextEpisodeLabel`（「继续 · 线路名」）同步，不再把线路写成「第 1 集／第 2 集」。其六，首页主视觉文字：说明行由 11.5px 提到 12.5px 并补文字阴影，遮罩加深为 0.93／0.76／0.24 三段，亮封面下可读。其七，观看历史：删除 `historyExpanded` 与左右滑动／「查看全部」，改成竖列表 `.android-history-list`（封面＋标题＋进度＋继续播放）；`persistProgress` 的 `episodeId`／`lineId`／`episodeTitle` 缺省回落到 url／`main`／作品名并接受 `/assets/` 封面，原生 `SanyeCatalogPlugin` 新增 `validOptionalLabel`（允许空串、仍限长度与控制字符）并把 `validCoverUrl` 放宽为「随包 `/assets/` ＋公网 https，拒绝凭证／片段／非标准端口／内网域名」，修掉“有的会保存失败”与“没有封面”。其八，搜索：新增 `sourceSearched` 空态、`resetSearch()`（重新进搜索页清空上次关键词与结果，从详情返回搜索结果保留列表）、输入即搜（停止输入 420ms 自动检索、同关键词不重复打来源）与首次失败静默重试一次（350ms 后仍失败才报错）。其九，我的空间：删除「数据」分组（媒体缓存清理与诊断摘要）及其 `clearCache`／`exportDiagnostics`／`settingsMessage`，新增「播放增强」分组把画质档与插帧帧率做成两个下拉，与播放器菜单共用 `changeQualityProfile`／`changeFrameTarget` 落盘入口。验证：`pnpm typecheck`、`pnpm build`、`pnpm test:player-policy` 12/12、安卓 e2e 23 项（19 通过／4 跳过）、`gradlew --offline :app:testDebugUnitTest :app:assembleDebug` 成功；`aapt dump badging` 为 `versionCode 25`／`versionName 3.4`／`三叶动漫`／SDK 29–36；`dist-android` 27 个文件对应打包 `public` 29 个（含 Capacitor 生成的 `cordova.js`／`cordova_plugins.js`）；APK 12,418,092 字节，SHA-256 `40D5969E5BF54EE6904A27FF9ADB7E37EE566E6F0BA960EA4805CA61EE365842`。真机触感与真实来源仍为待环境。

更新记录：2026-09-30，v0.66，按用户「重新打一个新包到桌面我进行验收」交付 v47（`versionCode 24`／`versionName 3.3`），把 v0.65 的读取态与重试归属修正、本地库边界与播放器地板档修复打进安装包。环境修复：本机 Android SDK 被删除导致 `SDK location not found`，按原路径重装 `cmdline-tools`／`platform-tools`／`platforms;android-36`／`build-tools;35.0.0`；环境变量 `JAVA_HOME` 指向 JDK 17 使 javac 拒绝 `--release 21`，改为显式 JDK 21 并清理旧守护进程。构建链与验收：`build:android` → `npm run sync` → `gradlew --offline :app:testDebugUnitTest :app:assembleDebug` 成功，`aapt dump badging` 为 `com.sanye.sanye_anime`／24／3.3／SDK 29-36／`三叶动漫`，27 个 web 资源与包内逐项一致；交付 v47 APK（12,418,012 字节，SHA-256 `38C92C76…2B9D`）到桌面，v46 归档；真机验收待用户执行。

更新记录：2026-09-30，v0.65，按用户「进行优化」做第八轮：修正读取态与重试归属并收敛本地库读写边界（本轮不重新打包）。安卓前端：片库与历史新增 `catalogLoading`／`historyLoading` 加载占位，消除冷启动先闪“本机还没有保存作品。”的观感；历史读取失败改用独立 `historyError` 并在历史页就地重试，全局错误条由 `retryAction` 决定是否显示按钮，避免保存/收藏/设置失败时把用户引到“重读片库”。原生本地库：`SanyeCatalogPlugin` 读取路径不再关闭帮助器缓存的数据库实例（只关游标），数据库版本 4→5 并补 `saved_media_recent` 索引。公共门禁：新增 `e2e/player-policy.test.mjs`，用 node 的类型擦除直接导入 `sanye_client/src/video` 下的纯判定模块，覆盖地板档语义、持续预算降档与帧率只降不升，已接入 `ci.yml` 与 `android-check.yml`；证据为 `pnpm test:player-policy`（12 例 106ms）、`pnpm typecheck`、`pnpm build` 与安卓全量 23 例 19 过 0 失败。

更新记录：2026-09-30，v0.64，按用户「文字与样式还是太过生硬，对所有页面进行优化，文字不要太多要求简洁，排版也要好看」做「减字 + 柔化」收口（本轮不重新打包）。文案：删除 `pageDescription` 计算属性与页面说明段（`androidApp.vue` 的页面标题区只保留小标题与标题，实测 11–14 字）；去掉片库「本地作品」、历史「观看历史」与排期页上与页头重复的分区小标题；「我的」页所有设置行去掉解释句与「关于」分区的补充说明，分区标题简化为「播放」「数据」「关于」；排期标题改「随包排期」、说明压成一句「截至 …，只收录来源目录写明星期与时间的作品」、空日期文案由「暂无有依据的更新信息。」改为「暂无」；片库保存区说明改为「支持 MP4 / HLS 直链，来源网页会在播放前解析选集」，条目元信息合并为「本机直链／来源网页 · 日期」一行；直链观看说明改为「不保存到片库，只记入观看历史」；详情页无简介时文案改「来源没有提供简介。」、条目数改「N 个条目」。样式（`android.css` 末端「柔和化收口」层）：新增 `--radius-card`（12px 18px）与 `--radius-pill`（999px）两档圆角，卡片类统一取卡片档、按钮与芯片统一取药丸档（与播放器控制条一致），选集按钮与首页卡片按钮仍取卡片档；`--page-card-border` 降到 `.15`、浅色主题取 `#e2dbcc`，分组卡与搜索表单加一层 `--page-shadow`；页面标题 `clamp(26px, 7vw, 34px)`（原 40px）、小标题字距收到 `.06em`、分区小标题改中性色、按钮字重 700→600；节奏统一为「标题区紧接第一个分区、分区间距 22px、列表行距 10px」。另修两处具体问题：详情页无封面时用 `:not(:has(img))` 把占位块压成一行小标牌（此前按海报比例撑满整屏，把标题与操作挤出首屏）；浅色主题缺封面占位块由深蓝实心块改为米色系（`#efe8da`→`#e4dccd`，文字 `#5d5342`）。证据：`pnpm --filter @sanye/sanye_client typecheck`／`build:android` 通过；安卓浏览器门禁 11 个文件 19 项 19 通过 0 跳过 0 失败，`e2e/android-ui-polish.test.cjs` 新增断言「页面说明段为 0、标题区字数 ≤22、分区正文字数 ≤220、卡片圆角为 12px 与 18px、动作按钮为 999px、标题字号 ≤34px」并在浅色主题补一张详情页截图；`sanye_deploy/.local/android-ui-polish/report.json` 记录本次量测：标题区 11–14 字、分区正文 39（搜索）/58（片库）/97（排期）/56（历史）/90（我的）字、标题字号 27.3px。本轮未重新打包，现有交付仍为 `三叶动漫-安卓-2026-09-30-v46-GPU画质与稳定性版.apk`（`versionCode 23`／`versionName 3.2`）。边界：真机触控、系统字体放大与第三方字体下的排版仍待环境。

更新记录：2026-09-30，v0.63，按用户「我的里面要好好设计，把左上角的三删掉，新的设计排版还是不好看，要细心设计，尽量风格与排版统一」重做「我的」页并继续统一版式（本轮不重新打包）。其一，顶栏品牌：`androidApp.vue` 去掉 `.android-brand-mark`（左上角的「三」方块标记），`.android-brand` 改为纯文字锁定——应用名用与页面标题同一套衬线字体（17px）、下面一行副标题，`min-height: 42px` 与右侧 42px 图标按钮对齐；品牌名仍是「三叶动漫」，既有断言 `.android-brand strong` 不变。其二，「我的」页重做：新增 `.android-setting-group`／`.android-setting-list`／`.android-setting-value`／`.android-setting-status`，页面按「播放偏好」「数据与诊断」「关于」三组组织，每组一张卡（沿用 `--page-card` 与切角）、行与行之间用 `--page-divider` 细分隔线，行内是「左侧名称 + 一句说明 / 右侧控件或动作」两列；播放偏好四行为界面主题、播放速度、画质增强、补帧帧率，数据与诊断两行为「媒体缓存 → 清理」「诊断摘要 → 复制」，关于两行为版本（`App.getInfo()` 读取，失败显示未知）与屏幕刷新率实测（`displayRefreshHz`）。其三，画质增强与补帧帧率现在也能在「我的」里直接设置：新增 `changeFrameTargetFromSelect(value)` 把下拉的字符串值还原成与播放器菜单同一套档位类型，两者复用既有的 `changeQualityProfile`／`changeFrameTarget`（含落盘与 GPU 护栏重置语义）。其四，版式统一：页面小标题改由 `pageKicker` 计算属性给出（搜索「公开来源 · 检索」、片库「本机片库 · 收藏」、排期「更新日历 · 随包快照」、历史「观看足迹 · 继续播放」、我的「我的空间 · 播放与数据」、详情「作品档案 · 来源详情」／「正在观看 · 来源详情」），不再共用「动漫发现工作区 / 探索」，也去掉 01/02/03 这类编号；首页「推荐 / 02」改为「三叶精选」、海报角标去掉编号；详情页 `.android-detail-actions button` 与 `.android-episode-grid button` 并入同一套芯片变量（末位动作降为描边），浅色主题下不再出现 `#283a55` 深色实心块。证据：`pnpm --filter @sanye/sanye_client typecheck`／`build:android` 通过；安卓浏览器门禁 11 个文件 19 项 19 通过 0 跳过 0 失败（`e2e/android-ui-polish.test.cjs` 新增断言：顶栏无 `.android-brand-mark` 且品牌名仍为「三叶动漫」；「我的」页至少 3 个 `.android-setting-group`、所有 `.android-setting-row` 都是 `display: grid` 的两列排版、分组卡有 1px 描边；在「我的」里把画质设为均衡、帧率设为自动后确认落盘；浅色主题下详情页动作与选集按钮背景不是 `rgb(40, 58, 85)`），并更新了 `sanye_deploy/.local/android-ui-polish/` 下 10 张分区截图与 `report.json`。本轮未重新打包，现有交付仍为 `三叶动漫-安卓-2026-09-30-v46-GPU画质与稳定性版.apk`（`versionCode 23`／`versionName 3.2`）。边界：真机触控、系统字体放大与第三方字体下的排版仍待环境。

更新记录：2026-09-30，v0.62，按用户「除了正常的一些页面，像是主页与其他页面都做得太难看了，进行优化要求跟首页的标准一样」把非首页分区统一到首页的视觉标准（本轮不重新打包）。改动集中在 `android.css` 与 `androidApp.vue`：其一，新增一套页面变量与分区样式（`--page-accent`／`--page-card`／`--page-chip-*`／`--page-empty-*`，深色、浅色与跟随系统三套取值），首页的 kicker 也改为取变量，浅色主题不再用浅琥珀；其二，`.android-page-section` 取消面板边框与底色（`padding: 0; border: 0; background: transparent`），搜索、片库、排期、历史、我的五个分区改为「页面导语 + 分区标题 + 卡片列表」，卡片沿用首页推荐卡片的底色与 `5px 17px` 切角；其三，列表行内动作改为首页卡片同款的浅色芯片（`--page-chip-*`），一行多个动作时只有第一个是行动作、其余降为描边次要动作，`.android-secondary-button`／`.android-pagination button` 覆盖清理历史、清缓存、复制诊断与翻页；其四，页面导语由新增的 `pageDescription` 计算属性给出（搜索/片库/排期/历史/我的各一句）；其五，设置页拆成「播放偏好」与「缓存与诊断」两个分区，每条偏好是一张 `.android-setting-row` 卡片；其六，排期页空日期加 `is-empty` 类，标记与文字降为中性色；其七，浅色主题 `--app-muted` 由 `#687c84` 加深到 `#5c6f78`（正文说明对米色底从约 4.0 提到 4.6 以上），并新增 `--page-danger` 让报错文案在浅色主题下不再用浅粉色。证据：`pnpm --filter @sanye/sanye_client typecheck`／`build`／`build:android` 通过；安卓浏览器门禁 11 个文件 19 项 19 通过 0 跳过 0 失败（新增 `e2e/android-ui-polish.test.cjs`：五个分区 × 深/浅主题 × 390/360 宽度断言「分区无面板边框与底色、每页都有页面导语、无横向溢出、行内动作不是实心亮色块、强调色与说明文字对比度 ≥4.5」，并把深/浅主题下五个分区的 10 张截图写到 `sanye_deploy/.local/android-ui-polish/`），`.github/workflows/android-check.yml` 的回归门禁列表已加入该用例；既有 `android-ui`／`android-search-retry`／`android-episode-order`／`android-player-preferences`／`android-player-stability` 等同时通过。本轮未重新打包，现有交付仍为 `三叶动漫-安卓-2026-09-30-v46-GPU画质与稳定性版.apk`（`versionCode 23`／`versionName 3.2`）。边界：真机触控、系统字体放大与第三方字体下的排版仍待环境；本轮只改视觉层与页面文案，不改任何播放、搜索或数据逻辑。

更新记录：2026-09-30，v0.61，按用户「优化并打新包到桌面，提升画质与帧率但是要在稳定性的前提下」实施 VQ-49 并交付 v46（`versionCode 23`／`versionName 3.2`）。其一，GPU 运动估计稳定性护栏：新增 `motionStabilityPolicy.ts`，只观察 GPU 窗口的内容倒退（`contentBacksteps`）与跨周期跳变（`contentJumps`，默认单窗口 2 次为脏窗口），连续两个脏窗口才判定本机不适合 GPU 光流，安卓端随即把 `forceCpuFlowBackend` 置位并**用 CPU 后端重启同一档位会话**（画质档、补帧目标与输出尺寸都不变，重启走既有档位切换路径），本次运行内不再尝试 GPU；用户重选画质或帧率时清零该标记、重新给一次机会；定位、换集与起播后的 2.5 秒静默窗口内不参与判定，避免把播放段边界的一次性跳变当成后端问题。其二，GPU 确认后才放宽运动分析网格：`FlowAnalysisPolicy` 新增运行期 `setMaxWidth`，渲染 Worker 在运动估计后端被确认后把网格上限由 192 放宽到 256（`ANDROID_ENHANCEMENT_LIMITS.analysisWidthCapOnGpu`），回到 CPU 立即收回；升档仍要求投影利用率低于 0.48 且样本足够，因此没有余量的设备不会因为放宽上限而提高处理成本。其三，起播速度：新增 `prewarmPlaybackModules`，在空闲时预热 `hls.js`（523KB／gzip 162KB）与实时增强模块——两者原本都在点击「立即观看」之后才动态导入；新增 `warmPreviewHosts`，详情页解析完成即预热前三条线路的媒体 origin（最多 3 个）。其四，诊断摘要扩展：复制脱敏诊断时带上请求／生效画质档、补帧目标与实际帧率、运动估计后端与回退原因、护栏是否回退、画面波动计数、源帧暂存／丢弃与屏幕刷新率实测。证据：`pnpm --filter @sanye/sanye_client typecheck`／`build:android` 通过（98 个模块，新增 `motionStabilityPolicy`）；安卓浏览器门禁 10 个文件 18 项 18 通过 0 跳过 0 失败（新增 `e2e/android-player-stability.test.cjs`：同一份余量样本在 CPU 上限下停在 192、GPU 上限下才升到 256、`setMaxWidth(192)` 立即收回、实测超预算时即使上限 256 也不升档；护栏“单个脏窗口不回退、干净窗口清零、连续两个脏窗口才回退、CPU 窗口与重置不累计”；`e2e/android-enhancement-tiers.test.cjs` 增补 GPU 上限断言），`.github/workflows/android-check.yml` 的回归门禁列表已加入两个用例文件；原生 `gradlew --offline :app:testDebugUnitTest :app:assembleDebug` 退出码 0（23 项 1 跳过 0 失败）；`npm run sync` 后包内 27 个 web 资源与 `dist-android` 逐项 SHA-256 一致（另有 Capacitor 生成的 `cordova.js`／`cordova_plugins.js`），`aapt dump badging` 为 `com.sanye.sanye_anime`／23／3.2／SDK 29-36，`apksigner verify --print-certs` 为 Android Debug 证书 v2 签名（证书 SHA-256 `f00fb1cc198ed7c4cebaaf33fa59f925a66e0646a64b6644f63869a1bd3b9139`）。交付 `三叶动漫-安卓-2026-09-30-v46-GPU画质与稳定性版.apk`（12,416,644 字节，SHA-256 `5BE7592A5BE24A250EC42BDCAC2666BDEE484C77B84CC17C09063C266AB2726C`）到桌面，桌面 v45 归档到 `sanye_deploy/.local/android-retired/`。边界：真机 WebGPU 可用性、驱动与温度、真实片源观感、弱网与跨设备仍待环境；护栏判据基于受控会话的内容推进口径，真机若仍然出现可见波动，可用诊断摘要里的「运动估计后端（护栏已回退）」确认是否已落到 CPU。

更新记录：2026-09-29，v0.60，按用户「进行优化，尽可能提高速度与画质帧率」实施帧率与起播速度优化（代码与门禁已完成，本轮未重建 APK）。帧率侧（VQ-47）：运动估计后端改为运行期可选——`realtimeInterpolation.ts` 新增 `flowBackend` 选项，`interpolationRenderer.worker.ts` 在创建光流线程后按需下发后端指令，`motionFlow.worker.ts` 新增运行期 `backend` 消息（设备探测仍不阻塞任何一帧）；安卓端 `applyEnhancement` 传 `webgpu`，手机优先用常驻 GPU 管线（同源实测中位 4.4ms 对 CPU 14–20ms），没有硬件适配器、着色器编译失败或运行期设备丢失都由 worker 回退 `jsfeat`，页面不需要分支；不传该选项的调用方（PC 与隔离对照）保持构建期行为不变。速度侧（VQ-48）：其一，`AndroidSettings` 新增 `qualityProfile`／`frameTarget`，原生 `SanyeCatalogPlugin` 对两个键做白名单校验与默认值，客户端在 `onMounted` 恢复档位、`changeQualityProfile`／`changeFrameTarget` 改动即落盘，已测到刷新能力时把高于屏幕的显式档位在本次会话退回自动档（不覆盖落盘值）；其二，安卓 HLS 接入 `hlsFragmentCache`（64MB 上限、跨播放会话复用，直播清单不入库），并把 `maxBufferLength`／`maxMaxBufferLength`／`backBufferLength` 设为 60/120/60；其三，新增 `warmMediaHost`（起播与切换下一集前 preconnect／dns-prefetch 媒体 origin）与 `prefetchHlsManifest`（只预取轻量清单，不预取分片）。证据：`pnpm --filter @sanye/sanye_client typecheck`／`build:android` 通过（产物含 `motionFlow.worker` 与 `interpolationRenderer.worker` 两个 worker chunk）；安卓浏览器门禁 8 个文件 11 项 11 通过 0 跳过 0 失败（新增 `e2e/android-player-preferences.test.cjs`：按设置恢复画质「均衡」与帧率「60 FPS」、浮层当前项高亮、点击后只写对应键、起播前已 preconnect 与 dns-prefetch 媒体主机；既有 `android-ui`／`android-bundled-fallback`／`android-episode-order`／`android-search-retry`／`android-catalog-snapshot`／`android-media-source`／`android-schedule` 全部通过），`.github/workflows/android-check.yml` 的回归门禁列表已加入新用例；原生 `gradlew --offline :app:testDebugUnitTest` 退出码 0（23 项 1 跳过 0 失败，`SanyeCatalogPluginTest` 新增画质与帧率取值白名单断言）。本轮未重建 APK，现有交付仍为 `三叶动漫-安卓-2026-09-29-v45-按来源线路分表版.apk`（`versionCode 22`／`versionName 3.1`）。边界：真机 WebGPU 可用性、驱动与温度、真实片源观感、弱网与跨设备仍待环境；`flowBackend` 只决定初始后端，运行期不做 CPU→GPU 的二次尝试。

更新记录：2026-09-29，v0.59，按用户「线路还是没有区分开，而且快速点击两次搜索出现搜索不到的情况」修两处实现缺陷并交付 v45（`versionCode 22`／`versionName 3.1`）。缺陷一（线路未区分）：`SanyeSourcePlugin.parsePreview` 从 `#y-playList .module-tab-item` 取线路名，而当前来源模板的页签在 `#playSwiper .module-tab-item`（文本即线路名），选择器取空后 `lineId` 退回 `main`；又因为站点把同一部作品 3 条线路的选集链接都写成同一个 URL 线路段（实测 `/p/210580/153/<条目id>`），客户端 `episodeGroupKey` 按地址编号分组，把 3 条线路并成了一条。修复：新增 `lineTabs`（`#playSwiper` → `.module-tab-items` → `#y-playList` → `.module-tab-item` 依次尝试）与 `panelLineName`（页签 `data-dropdown-value` → 页签内 `span` → 页签文本 → 面板内 `video`/标签文本 → 「线路 N」），面板里的选集一律带上线路名，且合并 temLineList 线路时保留面板名、不再被条目编号顶掉；客户端 `episodeGroupKey` 改为「来源给的线路名优先，地址编号兜底」，线路顺序保持来源面板顺序（去掉按线路名拼音重排）。真实页面核对（本机抓取的 HTML 跑插件解析）：无职转生 `/p/210580/153/0` → 加速云 11 条 / 高清云 23 条 / 火箭云 11 条；你的名字 `/p/65395/153/0` → 加速云 2 条 / 免费云 2 条 / 火箭云 2 条，且每条都带自己的可播地址。缺陷二（连点两次搜索搜不到）：首集媒体探测是阻塞式 HTTP 读、无法被中断，会长时间占满 `hydration` 线程池，而搜索入口竞速此前也提交到该池，第二次搜索排到探测之后、`poll` 超时后返回空列表。修复：新增独立 `searchRace` 线程池（2 线程）承载搜索竞速，`requests` 池由 4 加到 6；客户端同一关键词重复搜索时不再先清空列表、空结果时保留上一次结果（换关键词仍清空）。证据：`pnpm --filter @sanye/sanye_client typecheck`／`build:android` 通过；安卓浏览器门禁 18 项 14 通过 4 跳过 0 失败（新增 `e2e/android-search-retry.test.cjs`：连点两次第二次不再打来源、结果保持可见、换关键词才清空；`e2e/android-episode-order.test.cjs` 改为三条线路各自一组「加速云／免费云／火箭云」、各自从第01集开始、浮层同样按组显示线路名）；原生 `gradlew --offline :app:testDebugUnitTest :app:lintDebug :app:assembleDebug` 退出码 0（23 项 1 跳过 0 失败，新增 `panelTabsNameTheLinesEvenWhenEpisodesShareOneUrlLine` 与 `searchRaceDoesNotShareTheHydrationPool`）；包内 27 个 web 资源与 `dist-android` 逐项 SHA-256 一致；`aapt dump badging` 为 `com.sanye.sanye_anime`／22／3.1／SDK 29-36，`apksigner verify --print-certs` 为 Android Debug 证书 v2 签名。交付 `三叶动漫-安卓-2026-09-29-v45-按来源线路分表版.apk`（12,413,152 字节，SHA-256 `C6C6F467078A6ECBFF4D40F008136CA5EA2B491AAC55F2D658007F66E29F4E88`）到桌面，桌面 v44 归档到 `sanye_deploy/.local/android-retired/`。边界：真机触控与真机网络未验证；来源站模板若再换页签结构，`lineTabs` 的兜底顺序需要同步更新。

更新记录：2026-09-29，v0.58，按用户「我说的是不同的线路从1开始，然后区分线路，不要把同一集的两个线路放在一起，而且降级做的不要那么快」修正选集分组与降级节奏并交付 v44（`versionCode 21`／`versionName 3.0`）。改动一：`episodeGroups` 在按来源编号分组后，再用新增的 `languageKey` 检查组内是否混着多条语言/字幕线路，混着就按语言/字幕拆成独立列表（每条线路自己从第 1 集开始排序）；`bundledEpisodes` 只在随包各行的媒体地址写出不同语言/字幕时才拆线（《你的名字》→「线路 1」与「中字」两组，128/133/135/136/137 仍是一条选集列表）。改动二：`lineLabel` 改为标题写出集数时就用标题，线路名只出现在分组名里；`episodeGroupKey` 对已是可读名称的线路名不再加「线路」前缀；`lineGroupName` 兜底顺序为“该组共有的语言/字幕标签 → 来源线路名 → 线路 N”；播放器浮层的选集菜单补上每组线路名（复用既有 `.android-player-menu-group h4` 样式，与详情页一致）。改动三（降级放缓）：`BUNDLED_TAKEOVER_BUDGET_MS` 4s→8s（与 PC 的 `EXTERNAL_PREVIEW_STARTUP_TIMEOUT_MS` 同口径）；`armStallWatchdog` 在已有线路可接管时由 6 秒直接换线改为 10 秒提示、20 秒静默换线（无已有线路时的 12+18 秒口径不变）；`ANDROID_ENHANCEMENT_LIMITS.budget` 保留收紧的 `enhancementRatio 0.5`／`queueDepthLimit 4`，新增 `pressureMs: 2000`，把画质降档从默认 0.8 秒的持续压力放宽到 2 秒。证据：`pnpm --filter @sanye/sanye_client typecheck`／`build:android` 通过；安卓浏览器门禁 17 项 13 通过 4 跳过 0 失败（`e2e/android-episode-order.test.cjs`：两条线路各自为「线路 1」「线路 2」两组、按钮为第01集…第12集、浮层同样按组显示线路名；`e2e/android-enhancement-tiers.test.cjs`：同一份 55% 预算样本在约 0.9 秒内保持 `hold`、持续 2 秒后 `downgrade`；`e2e/android-bundled-fallback.test.cjs`：外站预览预算放宽到 8 秒后仍在预算内接管，外站线路失效场景 456ms 完成接管）；原生 `gradlew --offline :app:testDebugUnitTest :app:lintDebug :app:assembleDebug` 退出码 0（21 项 1 跳过 0 失败）；包内 27 个 web 资源与 `dist-android` 逐项 SHA-256 一致；`aapt dump badging` 为 `com.sanye.sanye_anime`／21／3.0／SDK 29-36，`apksigner verify --print-certs` 为 Android Debug 证书 v2 签名。交付 `三叶动漫-安卓-2026-09-29-v44-线路分表与降级放缓版.apk`（12,412,204 字节，SHA-256 `A9691825FA687E9ACF661F8DEE5B6E1A2DCB6C61C0DF5901858FE736CD00A600`）到桌面，桌面 v43 归档到 `sanye_deploy/.local/android-retired/`。边界：真机触控与真机网络未验证；“降级放缓”同时覆盖线路回退与画质自动降档两处，若用户只指其中一处再单独收口。

更新记录：2026-09-29，v0.57，按用户「带集数的选集没有从第一集开始排序，不同线路可以直接区分的，修复并重新打包」修选集排序与线路识别并交付 v43（`versionCode 20`／`versionName 2.9`）。根因：`compareEpisodes` 用 `episodeOrder` 取来源地址末段数字当集数，而来源播放页的 `/p/<作品>/<线路>/<编号>` 末段是来源自己的条目 id（实测同一部作品 12 集的 id 为 4652475、4652476、4652477、4652467、4652470、4652473、4652472、4652468、4652469、4652471、4652474、55100），排序后第 12 集（55100）会排在第一位，用户看到的就是“没有从第一集开始”。改动：其一，`episodeOrder`/`episodeTailOrder` 换成 `episodeSortNumber`（先标题编号 `第N集/EPN/N`，再 `/v/<作品>-<线路>-<集>`），`compareEpisodes` 只在两侧都读出集数时按集数升序，否则返回 0 保持来源顺序，避免把「当前播放页」这类无集数条目推到最后导致「下一集」断掉；其二，分组名新增 `sharedLineLabel`/`groupDisplayName`：单线路统一「选集」，多线路优先用该组共有的语言/字幕标签或来源线路名，都没有才按顺序编号，不再展示「线路 153」这类内部编号；其三，`episodeLabels` 在多线路时给按钮补线路名（「第 3 集 · 国语」），同线路内重名才补序号；其四，`playBundledEpisode` 默认起播改为按同一排序的第一集，不再按语言优先级挑。证据：`pnpm --filter @sanye/sanye_client typecheck`／`build:android` 通过；安卓浏览器门禁 17 项 13 通过 4 跳过 0 失败，新增 `e2e/android-episode-order.test.cjs`（用来源实测 id 构造 12 集，断言详情列表为「第01集 · 线路 1」…「第12集 · 线路 1」、第二条线路为「第01集 · 线路 2」「第02集 · 线路 2」、播放器浮层前三条顺序一致），`e2e/android-ui.test.cjs` 的随包选集断言同步改为「第 1 集」在前；原生 `gradlew --offline :app:testDebugUnitTest :app:lintDebug :app:assembleDebug` 退出码 0（21 项 1 跳过 0 失败）；包内 27 个 web 资源与 `dist-android` 逐项 SHA-256 一致；`aapt dump badging` 为 `com.sanye.sanye_anime`／20／2.9／SDK 29-36，`apksigner verify --print-certs` 为 Android Debug 证书 v2 签名。交付 `三叶动漫-安卓-2026-09-29-v43-选集排序与线路标签版.apk`（12,411,960 字节，SHA-256 `4D68B08F90BEFEC62159672A36C63FAABB3C781E1BFE7FC2A757A863563DF154`）到桌面，桌面 v42 归档到 `sanye_deploy/.local/android-retired/`。边界：真机触控与真机网络未验证；分组名与标签改动只影响展示与默认起播，不改变来源解析结果。

更新记录：2026-09-29，v0.56，按用户「pc端没有出现过搜出来看不了的情况，不管什么方法都要解决你的名字搜出来看不了的情况」把安卓的失效线路处理对齐 PC 并重新交付 v42（`versionCode 19`／`versionName 2.8`）。根因证据：搜索命中的 `/v/7880/155` 的外站线路为 `v8.qrssv.com/202402/17/Y8tNx6L5UV1/video/index.m3u8`，连接 85ms 内直接失败（PC 专项 v0.58 记录的“v8 线路不通”同一条）；PC 端靠 `EXTERNAL_PREVIEW_STARTUP_TIMEOUT_MS = 8s` 超时后静默换站内线路，因此从不“看不了”。安卓侧核对媒体本身正常：随包两条线路 HTTP 200、`application/vnd.apple.mpegurl`、CORS `*`，首个分片 TS 解出 `pmt=4096 streams=H.264(es=0x1b) AAC-ADTS(es=0xf)`（`sanye_deploy/.local/probe-ts-streams.cjs`），说明不是解码或跨域问题。改动：其一，`armStallWatchdog` 在“已有线路可接管”时给出 6 秒首帧预算（无已有线路可回退时保持 12+18 秒的宽松口径），超时或 hls 致命错误即静默回退；其二，`handlePlaybackFailure` 改为外站线路失败时先回退已有线路，再考虑同来源其他条目与下一个来源，避免在同一个失效来源上逐条重试；其三，新增 `adoptBundledPreview`/`bundledWork`，接管已有线路时详情页、选集与封面一并切到随包作品；其四，hls 超时/重试与 PC 对齐（`manifestLoadingTimeOut`/`levelLoadingTimeOut` 12s、`fragLoadingTimeOut` 20s，重试 2/3/4，`manifestLoadingMaxRetryTimeout` 8s、`fragLoadingMaxRetryTimeout` 10s）；其五，`bundledWorkFor` 新增 `sourceWorkIdentity`（主机 + 作品编号 + 线路编号）识别同一作品的两种地址形态，备选来源不参与身份匹配。证据：`pnpm --filter @sanye/sanye_client typecheck`／`build:android` 通过；安卓浏览器门禁 16 项 12 通过 4 跳过 0 失败，其中 `e2e/android-bundled-fallback.test.cjs` 两个用例分别锁定“外站预览不返回时预算内接管”（8685ms 用例耗时、断言 ≤6s 点击到已有线路请求）与“外站线路加载失败时静默接管”（456ms 完成接管、无失败/换线提示、详情页切到随包选集），并用带后缀标题 `你的名字。剧场版` + `/v/65395/153` 覆盖按作品编号识别；原生 `gradlew --offline :app:testDebugUnitTest :app:lintDebug :app:assembleDebug` 退出码 0（21 项 1 跳过 0 失败）；包内 27 个 web 资源与 `dist-android` 逐项 SHA-256 一致；`aapt dump badging` 为 `com.sanye.sanye_anime`／19／2.8／SDK 29-36，`apksigner verify --print-certs` 为 Android Debug 证书（v2 签名）。交付 `三叶动漫-安卓-2026-09-29-v42-你的名字可播版.apk`（12,411,776 字节，SHA-256 `65498D891E59E307F90ABB2100F91CC3665B6829F2545F8B79FC9FF42BC3C3BD`）到桌面，v41 归档到 `sanye_deploy/.local/android-retired/`。边界：真机与真机网络未验证；若用户设备网络本身到不了随包线路所在 CDN，只能继续在已有线路池内换线，需要真机上的失败文案才能进一步定位。

更新记录：2026-09-29，v0.55，按用户「不管是已有的还是搜索的，点击立即观看的反应速度都非常慢／我要速度优先／你的名字还是异常／外部线路不可用就直接回退已有线路／所有的接口以速度优先」把安卓播放链路收口为速度优先。其一，来源接口收紧（`SanyeSourcePlugin`）：`REQUEST_TIMEOUT_MILLIS` 15s→6s、`REQUEST_DEADLINE_NANOS` 45s→15s、搜索并发兜底与首集探测的等待上限统一到 `SINGLE_REQUEST_WAIT_MILLIS` 6s，首集媒体探测预算仍 1s。其二，随包已有线路进入快照：`generate-catalog.cjs` 同时解析 PC 随包 `sanye_anime_episode`，为每个已发布作品写入 `lines`（6 部作品共 71 条公开 HLS，逐条对应 seed 的 `playback_url`）；重新生成的 `catalogSnapshot.ts` 与上一版来源候选逐项一致，只新增 `lines` 与接口声明。其三，前端按已有线路加速：新增 `bundledEpisodes`／`bundledWorkFor`／`playBundledEpisode`／`switchToBundledLine`，`browseBundledItem` 对自带线路的随包作品直接起播，`watchSearchResult` 的外站起播预算为 `BUNDLED_TAKEOVER_BUDGET_MS = 4000`，超预算或不可用时丢弃迟到的外站预览并静默改用已有线路（不显示失败与换线提示），`continueWatching` 对随包历史记录直接续播，`handlePlaybackFailure` 在同来源线路耗尽后先试已有线路再退回备用来源。其四，线路与选集按编号对齐：旧 `parsePreview` 按写入顺序覆盖同一条目，导致《你的名字》详情页 6 条选集都没有可播地址、并把上一个条目的标题配到下一个条目的地址；现按 `pageIdentity`（`/v/<作品>-<线路>-<集>` 取集号、`/p/.../<集>` 取末段）与 `temLineList` 的 `id` 对齐回填，未命中才作为「标题 · 线路」备选。其五，历史续播不属于随包作品时清空上一部作品的已有线路池，避免换线串到别的作品。本机真实页面复核：`/p/65395/153/0` 一次请求即返回 HD国语 → `c1.ddbbffcdn.com/video/replacexxx0810/20240923YOT3yaymindex.m3u8/index.m3u8`、HD中字 → `c1.rrcdnbf6.com/video/nidemingzi/HD中字/index.m3u8`（lineId 4570086／4570085 与地址一一对应），两条线路 Range 探测均 206；同一轮探测详情页 336–721ms、选集页 375–972ms、搜索入口 43ms。证据：`pnpm --filter @sanye/sanye_client build:android`、安卓浏览器门禁 11 通过 4 跳过 0 失败（新增 `e2e/android-bundled-fallback.test.cjs`：外站预览永不返回时 4s 预算内起播已有线路、无失败与换线提示、再次点击仍直接回退；`android-catalog-snapshot` 新增“已有线路与 PC 随包选集逐条一致且为 HTTPS 可播类型”）、原生 `gradlew --offline :app:testDebugUnitTest :app:lintDebug :app:assembleDebug` 退出码 0（`SanyeSourcePluginTest` 14 项，含新增的线路标签/地址一致性用例）、包内 27 个 web 资源与 `dist-android` 逐项 SHA-256 一致（另有 Capacitor 生成的 `cordova.js`／`cordova_plugins.js`）。交付 `三叶动漫-安卓-2026-09-29-v41-速度优先与已有线路版.apk`（12,411,576 字节，SHA-256 `CC88AA270578E7EB596FC5F683C3306CD5BAC6016611E207FE4858302D490853`，`versionCode 18`／`versionName 2.7`）到桌面，桌面 v40 归档到 `sanye_deploy/.local/android-retired/`；`aapt dump badging` 为 `com.sanye.sanye_anime`／18／2.7／SDK 29-36，`apksigner verify` 为 Android Debug v2 签名。边界：真机触控、WebView 解码与第三方 CDN 持续可用仍待环境。

更新记录：2026-09-29，v0.54，按用户“安卓之前说的要求都没有进行修改”把此前 PC 端提出的问题在安卓端逐条落实并交付 v40（`versionCode 17`／`versionName 2.6`）。其一，观看历史改为带封面的小卡片货架：`SanyeCatalogPlugin` 的 SQLite 升到 v4（`watch_history.cover_url`，`recordProgress` 接收白名单内 HTTPS 封面，`onUpgrade` 做 v3→v4 迁移），前端 `android-history-rail` 支持左右滑动与「查看全部／收起」（展开为网格），卡片显示封面、标题、集数与进度并保留「继续播放」，封面按“记录封面 → 随包同名封面 → 随包占位图”回退。其二，「继续观看」先切到作品详情再解析并播放原选集/原线路（解析不到时留在详情页提示手动选集，不再跳回搜索页）。其三，随包已有线路参与播放：`browseBundledItem` 对自带线路的随包作品直接起播，`watchSearchResult` 在来源不可用或超出起播预算时由已有线路静默接管；`bundledEpisodes` 统一按「选集」分组，选集按语言/字幕优先级排序（`中字` 优先于无语言信息条目）。其四，线路标签在标题与线路名看不出语言时改从媒体地址解析（`decodedUrl` + `parsePlaybackLine`）。其五，搜索页删除多余入口与提示，保持「立即观看」单入口（与 PC 端“不要显示”口径一致）。证据：`generate-catalog.cjs` 生成 6 条作品 6 张封面（127/133/135/136/137/128 分别带 1-24 条已核验线路）、`build:android`、安卓浏览器门禁 6 项通过 1 项跳过 0 失败（`android-ui` 覆盖历史卡片、随包线路直达、备用来源切换与返回）、`npm run sync`、`gradlew --offline :app:testDebugUnitTest :app:lintDebug :app:assembleDebug` 退出码 0；包内 `assets/public` 与 `dist-android` 一致（12/12），`aapt dump badging` 为 `com.sanye.sanye_anime`／17／2.6／SDK 29-36，`apksigner verify` 为调试 v2 签名；逐页截图核对 390×844（首页/搜索/片库/排期/历史/设置/详情）无横向溢出、无破图、无运行期错误。交付 `三叶动漫-安卓-2026-09-29-v40-历史卡片与随包线路版.apk`（12,411,568 字节，SHA-256 `7F2F40484546EE8ECD2EF30E860CF65928EF4B520D238A8351DDF269BD5F55A9`）到桌面，v39 归档到 `sanye_deploy/.local/android-retired/`。真机安装、触控、解码与第三方 CDN 持续可用仍待环境。

更新记录：2026-09-29，v0.53，按用户“打安卓的到桌面”重新构建并交付 v39（`versionCode 16`／`versionName 2.5`，应用标识与 SQLite 身份不变）。构建路径：`node sanye_android/generate-catalog.cjs`（6 条已发布作品、6 张封面；本次探测结论与上次一致，快照内容无差异）→ `pnpm --filter @sanye/sanye_client build:android` → `npm ci` + `npm run sync` → `gradlew --offline :app:testDebugUnitTest :app:lintDebug :app:assembleDebug` 退出码 0。验收：7 项安卓浏览器门禁 5 通过 2 跳过 0 失败（`android-ui`、`android-media-source`、`android-catalog-snapshot`、`android-schedule`、`android-enhancement*`；`android-live-flow`／`android-live-hls`／`android-source-playback-live` 因缺少真实来源与设备环境跳过），包内 `assets/public` 与 `sanye_client/dist-android` 逐项一致（12/12，含新增的 `covers/anime-placeholder.svg`、`client-covers/anime-placeholder.svg`），`aapt dump badging` 为 `com.sanye.sanye_anime`／16／2.5／SDK 29-36，`apksigner verify` 为 Android Debug 证书（v2 签名，调试签名不等于发行签名）。交付物 `三叶动漫-安卓-2026-09-29-v39-重打包交付版.apk`（12,406,720 字节，SHA-256 `4A75FFDBDA8AD528AB52F89503B7B67B5C6B76CD4666FC8D1790C06C870074C9`）放到桌面。构建环境备忘：本机 `JAVA_HOME` 默认指向 JDK 17，Android 侧必须显式使用项目 JDK 21（`sanye_deploy/use-local-toolchain.ps1` 的 `.jdks/microsoft-jdk-21.0.12`）并设置 `ANDROID_HOME`，否则 `:capacitor-android:compileDebugJavaWithJavac` 会以“无效的源发行版：21”失败。真机安装、触控、解码与第三方 CDN 持续可用仍待环境。

更新记录：2026-09-29，v0.52，按“推荐的内容都显示找不到内容／你的名字还是线路不通／左右滑动还是无法控制进度／左边上下是亮度、右边是音量／进度条拖动响应速度慢”改动并交付 v38。根因：随包推荐全部指向 `yinghuadongman.org.cn`，该站现在返回 HTTP 522（本机复核 20.8s 得到 522、根路径 25s 超时），而同一作品在 `yhdmtv.cc` 正常（1.3s）。修复一：新增 `sanye_android/sourceCandidates.cjs`，生成快照时先探测配置来源，不可用则按同名标题在公开搜索里挑“详情页至少一条线路可访问”的候选（只读页面与清单状态，不下载媒体），6 部作品全部切到 `yhdmtv.cc` 并各自带 1-3 条备选（127→`/p/65395/153/0`、128→`/p/1017127/153/0`、133→`/p/210580/153/0`、135→`/p/955593/153/0`、136→`/p/42488/153/0`、137→`/p/317768/153/0`，逐页核对页面标题一致），`catalogSnapshot` 增加 `sourceUrls`；播放页在主来源预览失败或无可用条目时自动按顺序切换备份来源并提示“主来源不可用，已切换到备用来源”，手动切换按钮改用同一份候选（`alternateSourceLabel`）。修复二：画面手势改为“左右=进度、左半屏上下=亮度、右半屏上下=音量”，横向优先判定，进度按屏宽 60% 时长换算、拖动中 280ms 节流预览并显示 `⏩ mm:ss / mm:ss`。修复三：进度条拖动缓存滑条几何、指针事件按帧合并、280ms 节流预览定位（相邻预览位移需超过 2 秒），松手提交最终位置。证据：安卓前端构建、`generate-catalog.cjs`（6 作品 6 封面，网络探测）、7 项安卓浏览器门禁 5 通过 2 跳过 0 失败（`android-ui` 更新为“左半屏下滑变暗/上滑变亮、右半屏上滑变音量、横向滑动进/退进度并显示时间、左滑目标小于当前位置”，新增 `android-catalog-snapshot` 的候选白名单与解析单测）、`npm run sync`、`gradlew --offline :app:testDebugUnitTest :app:lintDebug :app:assembleDebug` 退出码 0；包内 web 资源与 `dist-android` 一致（12/12），`aapt dump badging` 为 `com.sanye.sanye_anime`／15／2.4，`apksigner verify` 为调试 v2 签名。交付 `三叶动漫-安卓-2026-09-29-v38-推荐来源与手势版.apk`（12,405,537 字节，SHA-256 `D9F8EC088939AB4A2315DDE7D1EC68DABEC598DB945FF622FCC62715E2DF1BB0`）到桌面，v37 移入 `sanye_deploy/.local/android-retired/`。真机触控手感、解码与第三方 CDN 持续可用仍待环境。

更新记录：2026-09-29，v0.51，按“打新包到桌面”交付 v37。覆盖安装版本号 `versionCode 14`／`versionName 2.3`（应用标识与 SQLite 身份不变）；包内容即本轮三项改动：搜索页只展示外部来源、线路名统一解析并默认优先国语中字、随包封面按归一化标题匹配。构建与验收：`pnpm --filter @sanye/sanye_client build:android`、`node sanye_android/generate-catalog.cjs`（6 条已发布作品、6 张封面）、6 项安卓浏览器门禁（4 通过 2 跳过 0 失败）、`npm run sync`、`gradlew --offline :app:testDebugUnitTest :app:lintDebug :app:assembleDebug` 退出码 0；`aapt dump badging` 显示 `com.sanye.sanye_anime`、`versionCode 14`、`versionName 2.3`、SDK 29/36，`apksigner verify` 为 Android Debug v2 签名，包内 `assets/public/assets/*` 与 `dist-android/assets/*` 逐项一致（12/12，无缺失无多余），包内含 5 张作品封面与 `covers/mushoku-oad.svg`。交付物 `三叶动漫-安卓-2026-09-29-v37-搜索外链与线路治理版.apk`（12,404,777 字节，SHA-256 `A488516B034DBD69063B0760328FD4A291E2A717955EC54F6ACAE67D769E4FA8`）放在桌面；桌面原 v36（`C62F4898…`）可恢复地移入 `sanye_deploy/.local/android-retired/`。真机安装、触控、解码与第三方 CDN 持续可用仍待环境。

更新记录：2026-09-29，v0.50，按用户「上面的所有改动安卓端也要改动」把本轮 PC 改动同步到安卓前端（`sanye_client/src/platform/android/androidApp.vue`）。其一，搜索页只展示外部来源：删除「我的片库」「精选片库」两个分区及 `本机没有匹配的已保存作品。`、`随包目录没有匹配作品。`、`由已配置的公开来源提供`、`暂无来源结果；请尝试关键词搜索。` 等文案，无结果只留一行 `没有找到匹配作品`；本机作品仍在「片库」页用 `搜索本地作品` 筛选，`matchingSaved`/`matchingCatalog` 计算属性随之删除。其二，线路管理复用 PC 同一份解析：新增 `lineLabel`/`lineScore`（来自 `video/playbackLines.ts`），`compareEpisodes` 与 `pickPlayableEpisode` 按「国语中字 → 国语 → 中字 → 粤语/原声 → 英语」排序，同类线路同名时用 `episodeLabels` 补序号，选集与播放器浮层按钮显示规范化标签。其三，封面身份改用新增的 `data/titleKey.ts` 归一化标题比较，`你的名字。` 这类来源标题也能命中随包快照的同名封面。交付证据：`node sanye_android/generate-catalog.cjs`（6 条作品、6 张封面）、安卓前端构建 `build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs e2e/android-schedule.test.mjs e2e/android-live-flow.test.cjs e2e/android-live-hls.test.cjs`（4 通过、2 跳过、0 失败），`npm run sync` 后 `gradlew --offline :app:testDebugUnitTest :app:assembleDebug :app:lintDebug` 退出码 0（调试包 12,462,993 字节）。真机安装、触控、解码与第三方 CDN 持续可用仍待环境；本轮未把 APK 交付到桌面。

本文档定义不依赖 Windows 客户端、Windows 本地运行时或自建服务器的安卓版本开发边界。安卓版本是独立产品交付物；Windows 版本继续按[本地桌面运行与打包](./local-desktop.md)维护，两者不共享运行时数据目录，也不通过局域网同步作为使用前提。

更新记录：2026-09-29，v0.49，按“有些画质在手机端太卡，删减承受不了的挡位并适配剩余档位”改（画质专项记 VQ-46，见[画质与帧率进阶优化开发计划](./player-quality-development-plan.md)）。
其一，画质菜单删到两档：安卓只列「性能」与「均衡」。取舍依据来自既有记录而不是猜测——`超分 2×` 在 `Clamp_Highlights + Restore_CNN_S` 之上再追加 `Upscale_CNN_x2_S`，同一画面着色像素量变成 4 倍（受控夹具里 640×360 的 2× 超分在软件渲染下约 1 秒即降到性能档）；`锐化` 用 `Restore_CNN_M`，比「均衡」的 `Restore_CNN_S` 更重；`修复` 在只开画质时与「均衡」调用同一条 `profileShaderChain`，结果相同，没有必要在菜单里重复。桌面端仍保留全部五档。
其二，帧率菜单的显式档位改为按屏幕刷新率过滤（新增 `frameRateTargetsForDisplay`）：60Hz/75Hz 手机只列 60，90/120Hz 手机列到 90/120，144/165/240 只在对应刷新率的屏幕上出现；刷新率由页面在启动时用约 320ms 的动画帧间隔中位数实测（`measureDisplayRefresh`），测不到时保守只列 60。`自动` 仍按 Worker 实测刷新能力定档，`原始`/`随片源` 不变。
其三，剩余两档按安卓适配（新增 `enhancementLimits.ts` 与 `ANDROID_ENHANCEMENT_LIMITS`）：运动分析网格上限 192（`FlowAnalysisPolicy` 默认可升到 384；本机记录 1080p/30 在 128 最粗档已占约 45% 帧预算），增强预算阈值收紧为 `enhancementRatio 0.5` / `queueDepthLimit 4`（默认 0.62/6），并允许「均衡」「锐化」在持续超预算时回退到「性能」——此前只有 超分→修复→性能 这条链路，选「均衡」在弱机上会一直卡在承载不住的档位。
其四，让降档可见：控制条上的画质按钮改为显示**实际生效**档位（用户请求档位仍保留在菜单里，不自动改写），档位或帧率被自动调整时给一次 3.2 秒的瞬时提示（复用桌面端的 `AdaptationNotice` 去重口径）。
其五，桌面默认行为不变：不传 `limits` 时预算阈值、四档分析网格与超分/修复回退链路都保持原样，由新增门禁锁定。

本轮交付证据：`pnpm --filter @sanye/sanye_client typecheck`、`build:android`、`pnpm typecheck` 通过。安卓门禁 `node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs e2e/android-schedule.test.mjs e2e/android-live-flow.test.cjs e2e/android-live-hls.test.cjs e2e/android-enhancement-tiers.test.cjs` 为 8 通过、2 跳过、0 失败，其中 `android-ui` 断言画质菜单只有「性能/均衡」（超分 2×/锐化/修复计数为 0），并按同一套 rAF 中位数实测刷新率逐项比对帧率菜单列出的档位；新增 `e2e/android-enhancement-tiers.test.cjs`（4 项）锁定档位表、安卓阈值下同一份超预算样本降档而默认阈值不降、`maxWidth=192` 时分析网格不越过 192、不传上限仍可升到 384、以及 `frameRateTargetsForDisplay` 在 60/75/90/120/144/240Hz 与未知刷新率下的档位表。受影响的质量门禁在本机 Vite dev 5187 下复跑：`e2e/enhancement-recovery.test.cjs` 5/5（真实渲染 Worker 记录 `upscale→restore` 1.72s、`restore→fast` 2.84s，单调且无回升）、`e2e/realtime-interpolation.test.cjs` 4/4（1080p→120 目标 120/120 帧、帧间隔 P95 8.33ms、GPU 预算矩阵含五档代价）、`e2e/frame-cadence-policy.test.cjs` 与 `e2e/frame-menu-state.test.cjs` 10/10。边界：本轮无真机，档位取舍来自仓库既有成本记录与桌面 GPU 矩阵，手机端实际帧率、功耗与温升仍待真机实测；第三方 CDN 与发行签名同样待环境。

更新记录：2026-09-29，v0.48，按“浮层展开时点屏幕收不掉列表、手势要在画面任意位置而不是控制条、放大后画面没占满屏幕”改。其一，浮层收起的口径统一到画面本身：控制条空白处也走同一个“点画面”处理，新增覆盖整个画面区域的透明手势层（控制条、进度条、音量条与浮层都在它上层，各自手势不受影响），因此点画面任意位置一次即可收起浮层且控制条保持可见，再点一次才收控制条；原点画面切换显隐的逻辑不再分散在两处判断。
其二，亮度与音量改成画面手势：在画面任意位置左右滑动调亮度（黑场叠加压暗画面与补帧画布，范围 20%–100%，不改媒体与系统亮度）、上下滑动调音量（5% 粒度，拖到底即静音），滑动期间与松手后约 0.7 秒显示 `☀`／`🔊` 数值提示；横向滑动依旧不改播放进度（进度只认进度条自身拖动）。
其三，放大/全屏下补帧画布与首屏封面从 `contain` 改为 `cover`：补间层是按片源比例的点阵，沿用 `contain` 时 1920×1080 的画布只会画出 693×390（844×390 视口两侧留黑），封面（1080×1920）更是只画出 219×390，这正是“放大后没占满屏幕”的来源；视频本身此前已是 `cover`。
其四，手势实现中修掉一个连续滑动被浏览器打断的问题：手势层若不禁止选中与原生拖拽，第二次滑动会被当成拖拽内容而收到 `pointercancel`，表现为“只有第一步生效”，现由 `.android-player-surface` 关闭 `user-select`／`-webkit-user-drag` 并在舞台上阻止 `dragstart`。

本轮交付证据：`pnpm --filter @sanye/sanye_client typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`pnpm --filter @sanye/sanye_client build` 通过；`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs e2e/android-schedule.test.mjs e2e/android-live-flow.test.cjs e2e/android-live-hls.test.cjs` 为 4 通过、2 跳过、0 失败，其中 `android-ui` 新增断言：浮层展开时点控制条空白处与点画面都一次收起且控制条 opacity 仍为 `1`、再点画面归 `0`；画面中点按后横向滑动得到 `dim>0.1` 与 `☀N%` 且进度 `aria-valuenow` 不变、控制条不被滑动补发的点击收掉；纵向上滑得到 `🔊N%` 且媒体音量上调；放大态下补帧画布与封面计算样式均为 `cover`。本机核对脚本 `node sanye_deploy/.local/android-player-fix-audit.mjs`（Chromium 844×390 放大态 + 真实 1080P 片源经 range 直链播放）输出：视频盒 844×390 与视口一致；点画面一次后 `menuOpen=0`、控制条 opacity `1`，第二次点击 opacity `0`；横向滑动后压暗层 `0.3`、提示 `☀70%`、进度不变；纵向下滑音量 `1.00→0.55`、上滑回 `1.00`；放大态量与计算：画布 `cover` 下画出 844×475 覆盖 844×390（`contain` 只会 693×390），封面画出 844×1500（`contain` 只会 219×390）。截图见 `sanye_deploy/.local/android-player-audit/`（`landscape-menu-open.png`、`landscape-after-first-tap.png`、`landscape-after-second-tap.png`、`landscape-brightness-swipe.png`、`landscape-volume-swipe.png`、`landscape-expanded-fill.png`）。边界：直链 MP4 在浏览器里取像素被判定为跨域（画质增强会提示“视频源不允许读取画面”），属既有能力边界，本轮画布铺满以同规格图层量测与计算样式核对；App 内连续滑动的真机手感、系统栏与解码仍待真机环境，调试签名不等于正式发行签名。

更新记录：2026-09-29，v0.47，按“重新打包到桌面”重跑构建并交付。本轮无代码改动（最后一次源码修改 09:37、构建 09:38 之后仅文档与验证记录），仅把覆盖安装版本号更新为 `versionCode 13`、`versionName 2.2` 以便与上一版区分；桌面上的 v35 包已由用户侧先移除，本轮无旧包可归档（归档目录仍为 v28、v29、v30、v32、v33、v34）。重新执行 `pnpm --filter @sanye/sanye_client typecheck`、`build:android`、安卓 3 项门禁（3/3）、`npm run sync` 与 JDK 21 下 `:app:assembleDebug :app:lintDebug :app:testDebugUnitTest --offline` 全部通过；`aapt dump badging` 为版本 13／2.2，`apksigner verify --verbose` 通过 v2 调试签名，包内 `index-*.js` 与 `sanye_client/dist-android` 摘要一致。新包 `三叶动漫-安卓-2026-09-29-v36-重打包版.apk` 为 12,402,253 字节、SHA-256 `C62F4898CC5D2E6EC9BB58836741AB1C64AE464C3F5942B61D7E54E6876C226F`，与构建产物摘要一致。真机安装、触控、媒体解码与第三方 CDN 仍待环境。

更新记录：2026-09-29，v0.46，按“下面的推荐内容也要显示、搜到《你的名字》显示当前线路加载失败”处理并打包。其一，首页在推荐横幅下恢复“推荐作品”横向列表（随包六张卡片：封面、标题、更新文案与“查看”），保留“全部 →”入口，仍不重复铺开收藏/历史区块。其二，线路失败按手机网络现实放宽并加兜底：hls.js 超时与重试改为清单/档位 25s×4、分片 40s×6；无画面判定改为 12s 先提示“线路较慢，正在继续加载…”，30s 才判定线路不可用并自动换同作品的其他候选线路；失败文案带上失败主机名；错误区新增“重试当前线路”（清空已尝试集合、丢弃该选集页缓存并重新解析一次）。隔离桥接复核：第一条线路清单 404 时自动切到 `第02集` 并显示“原线路不可用，已切换到 第02集”，无残留错误；首页“推荐作品”渲染 6 张卡片。覆盖安装版本为 `versionCode 12`、`versionName 2.1`，应用标识与 SQLite 身份不变。

本轮交付证据：`pnpm --filter @sanye/sanye_client typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs`（3/3）与 `pnpm docs:check` 通过；`sanye_android` 侧 `npm run sync` 与 JDK 21 下 `:app:assembleDebug :app:lintDebug :app:testDebugUnitTest --offline` 成功。构建产物 `android/app/build/outputs/apk/debug/app-debug.apk` 为 12,402,253 字节、SHA-256 `75DE255FF951046CB3A63A22720299DF7EB5C49273A0F8BA8D4B441223D96731`；桌面副本 `三叶动漫-安卓-2026-09-29-v35-推荐与线路兜底版.apk` 与之摘要一致；桌面上一版 `三叶动漫-安卓-2026-09-29-v34-列表与按钮等宽版.apk` 已移入 `sanye_deploy/.local/android-retired/`（现含 v28、v29、v30、v32、v33、v34）。`aapt dump badging` 为版本 12／2.1，`apksigner verify --verbose` 通过 v2 调试签名。效果图 `sanye_deploy/.local/android-fix/android-v31-home.png`（首页推荐列表）与 `android-v31-fallback.png`（线路自动切换）。真机触控、媒体解码、系统栏与第三方 CDN 持续可用仍待环境，调试签名不等于正式发行签名。

外部来源专项验证（2026-09-29）：先抓取当天真实页面 `sanye_deploy/.local/android-source-fixture-20260929/`（yhdmtv 搜索页、yinghuadongman `/p/52685/`、`/v/52685-2-1/`、yhdmtv `/v/65395/153`、`/p/65395/153/4570086`、`/p/65395/153/168646`），再用真实插件代码跑 `:app:testDebugUnitTest --tests "*SanyeSourceLiveFixtureTest*"`（非跳过、1 项、0 失败）确认今日页面仍能解析出搜索结果、三条选集与可播放媒体地址。真实媒体在本机浏览器播放：搜索命中首集 `HD国语`（`c1.ddbbffcdn.com`）推进 0.66s／1280×720，随包来源 `正片`（`play.modujx15.com`）0.74s、`HD国语` 0.70s，均为 1280×720。外部来源端到端复核（搜索《你的名字》→“在线来源”卡片→立即观看）：正常情况播放推进 0.51s／1280 宽、无错误；把第一条线路 `c1.ddbbffcdn.com` 断网后自动切到另一条真实线路并播放（0.51s／848 宽，提示“原线路不可用，已切换到 第01集”）；两条线路都断网时显示“当前线路（c1.ddbbffcdn.com）加载失败，已尝试其他可用线路；请检查网络或稍后重试。”，网络恢复后点“重试当前线路”重新解析该选集并恢复播放且错误清空。上述均为本机浏览器与真实媒体证据，不代表用户手机网络与 WebView 解码结果。

更新记录：2026-09-29，v0.45，按“画质列表与文字等宽对齐、下面那排按钮也这样做；删除旧包并打新包到桌面”收尾。其一，选集/画质/帧率的选项改为与文字等宽：每项 `inline-flex` 自适应宽度、统一左边界，当前项只在文字上铺 5px 圆角高亮（实测“关闭”行色块 30px、文字 22px，面板宽 62px），控制条上的音量/选集/画质/帧率按钮用同一规则（内边距 4px，高亮只包住文字）。其二，画质档位名精简为 `360P`／`720P`（码率与帧率仍保留在“帧率”列表与按钮 title 中），面板不再被长文案撑宽；浮层最大高度改为 `min(60dvh, 262px)`，九行档位一屏显示完。其三，竖屏（未放大）只保留播放、时间与放大：`下一集` 也归入 `--more`，与音量/选集/画质/帧率一起在放大后出现。覆盖安装版本为 `versionCode 11`、`versionName 2.0`，应用标识与 SQLite 身份不变。

本轮交付证据：`pnpm --filter @sanye/sanye_client typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs`（3/3；`android-ui` 新增“选中项色块宽度 − 文字宽度 ≤ 12px”与“竖屏不显示下一集、放大后显示”断言）通过；`sanye_android` 侧 `npm run sync` 与 JDK 21 下 `:app:assembleDebug :app:lintDebug :app:testDebugUnitTest --offline` 成功。包内校验：`assets/public/assets/index-*.css` 含 `.android-player-list-item{display:inline-flex…}`、`.android-player-volume-bar`、`max-height:min(60dvh,262px)`，`index-*.js` 与 `sanye_client/dist-android` 摘要一致；`aapt dump badging` 为 `com.sanye.sanye_anime`／“三叶动漫”／版本 11／2.0，`apksigner verify --verbose` 通过 v2 调试签名。构建产物 `android/app/build/outputs/apk/debug/app-debug.apk` 为 12,401,825 字节、SHA-256 `EAE3B2F416E224F3B38722200167CCE412C32200EEEA4E18E3AE5BEC8375E79B`；桌面副本 `三叶动漫-安卓-2026-09-29-v34-列表与按钮等宽版.apk` 与之摘要一致；桌面旧包 `三叶动漫-安卓-2026-09-28-v33-控制条切换与关闭收敛版.apk`（SHA-256 `806A86185BCDF3B32B89E20B7F33B34C2CD7AED23F680FFC520624018F65199C`）已移入 `sanye_deploy/.local/android-retired/`，该目录现有 v28、v29、v30、v32、v33。效果图 `sanye_deploy/.local/android-fix/android-v30-portrait.png`、`android-v30-fullscreen.png`、`android-v30-quality.png`、`android-v30-fps.png`、`android-v30-episodes.png`。真机触控手感、系统栏、媒体解码与第三方 CDN 仍待环境，调试签名不等于正式发行签名。

更新记录：2026-09-29，v0.44，按“音量要能拖动的条而不是百分比”与“只有《你的名字》看不了”处理，本轮只出效果图、不打包。其一，音量回到可拖动形态，但保持与画质一致的竖排面板：面板里是一条 12×116 的竖条（细轨＋小圆点，5% 粒度），拖动即时改写媒体音量，拖到底部即静音，支持方向键与 Home/End；删除上一版的百分比档位列表。其二，来源站点实测极不稳定：同一搜索入口本轮分别耗时 19s、53s，另一次 142s 直接 `terminated`；《你的名字》详情页、两条线路的 m3u8 与首个分片则都正常（200、带 `access-control-allow-origin: *`）。因此把来源请求的超时全面放宽：单次连接/读取 7s → 15s，单次调用总期限 20s → 45s，搜索并发兜底等待上限 8s → 15s，避免“只有某部作品”的慢页面被判成失败；首集媒体探测仍只给 1s 预算，详情与选集照旧先返回。其三，客户端回归断言的音量部分改为“拖到底部 → 静音；再拖到中间 → 约 50%”。

本轮交付证据：`pnpm --filter @sanye/sanye_client typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs e2e/android-schedule.test.mjs e2e/android-live-flow.test.cjs e2e/android-live-hls.test.cjs`（4 通过、2 跳过、0 失败）与 `pnpm docs:check` 通过；`sanye_android` 侧 `npm run sync` 与 JDK 21 下 `:app:assembleDebug :app:lintDebug :app:testDebugUnitTest --offline` 成功（20 项、0 失败、1 跳过）。效果图 `sanye_deploy/.local/android-player-preview/landscape-menu-volume.png` 为新的竖直音量条。探测脚本 `sanye_deploy/.local/probe-search-hit.mjs` 记录搜索入口耗时与命中（`/v/65395/153` 详情、`/p/65395/153/0` 播放等），`probe-hls-cors.mjs` 记录两条线路的播放列表与分片状态。本轮未生成 APK，桌面仍是 v33 包；要定位《你的名字》在设备上的具体失败点，仍需 App 内显示的错误文案。

更新记录：2026-09-29，v0.43，按“一开始光暗按钮是反的、首页只保留推荐、底部图标大小不一”处理，本轮只出效果图、不打包。其一，主题按钮原来直接用 `settings.theme === 'light'` 判断，主题为“跟随系统”时永远是 ☀，暗色系统下首次进入就会显示成“切浅色”；现改为按实际外观判断——`appearanceLight = 主题为 light 或（跟随系统且系统为浅色）`，并监听 `prefers-color-scheme` 变化，实测系统浅色时图标为 ☾、深色时为 ☀，点击一次即在明暗之间切换。其二，首页只保留推荐内容：删除“精选片库”“最近保存”“我的收藏”“最近观看”四个区块（对应入口保留在底部导航与片库页），保留推荐横幅与折叠的“使用媒体直链观看”。其三，底部导航六颗图标改用同一套 22×22 线性 SVG（首页/搜索/片库/排期/历史/我的），替换原来字宽不同的 `⌂ ⌕ ▦ ◷ ▷ ○` 字形，避免大小不一。

本轮交付证据：`pnpm --filter @sanye/sanye_client typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs e2e/android-schedule.test.mjs e2e/android-live-flow.test.cjs e2e/android-live-hls.test.cjs`（4 通过、2 跳过、0 失败）与 `pnpm docs:check` 通过；`android-ui` 用例改为用 `.android-home .android-hero` 确认首页、用推荐区“查看作品详情”进入随包作品、随包封面断言改到片库列表（首页不再有目录区块）。效果图：`sanye_deploy/.local/android-player-preview/home.png` 为只含推荐的深色首页与统一图标；`player-layout-check.mjs` 生成的浅色竖屏截图中主题按钮为 ☾，确认“跟随系统 + 浅色系统”不再反向。本轮未生成 APK，桌面仍是 v33 包。

更新记录：2026-09-29，v0.42，按“放大后不要 ✕、音量做成跟画质一样的竖排、去掉放映室与各页解释文字、放大要铺满、《你的名字》还是看不了”处理，本轮只出效果图、不打包。其一，关闭入口 ✕ 只在非放大状态显示（`stageFullscreen` 时隐藏），全屏用返回键或退出横屏按钮返回；实测放大态 `closeButtonVisible=false`。其二，音量从横条面板改为与画质/帧率相同的竖排列表（静音 / 100% / 75% / 50% / 25%，当前档高亮、无勾选），实测改档即时写入媒体音量与静音状态；旧的音量滑条面板与其样式一并删除。其三，删除“三叶动漫 · 放映室”与待播占位的两行说明，待播占位只留作品名。其四，删除各页解释性文案：首页引导句、随包目录截止日期说明、搜索页与片库页的引导句、我的/设置里的播放说明与缓存说明，观看历史的空状态收敛为“尚无观看记录。”，首页三处空状态收敛为一行。其五，放大/全屏画面由 `object-fit: contain` 改为 `cover`：画面按比例铺满整屏、不再留黑边（代价是宽屏下左右轻微裁切），实测 844×390 下视频盒与舞台一致、无黑边；页面底色仍强制黑色。其六，《你的名字》排查结论：真实来源探测确认搜索命中的 `/v/65395/153` 无播放配置、选集来自链接扫描；两条线路（`c1.ddbbffcdn.com` 与 `c1.rrcdnbf6.com`）的 m3u8 均返回 200、`Content-Type: application/vnd.apple.mpegurl`、`access-control-allow-origin: *`，首个分片同样 200，说明媒体与跨域都正常；同一次探测中来源站自身一次 `ConnectTimeout`，提示该站点网络不稳定。因此“看不了”更可能落在设备端网络或具体线路，已把自动跳过占位选集、失败后自动换下一条选集、历史续播只认原线路等逻辑保留；仍需用户提供 App 内显示的错误文案以定位。

本轮交付证据：`pnpm --filter @sanye/sanye_client typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs e2e/android-schedule.test.mjs e2e/android-live-flow.test.cjs e2e/android-live-hls.test.cjs`（4 通过、2 跳过、0 失败）与 `pnpm docs:check` 通过；`android-ui` 的音量断言改为“点音量 → 选 50% → 媒体音量 50% → 选静音 → `muted=true`”，设置页断言改用 `界面主题` 选择器（原说明文字已删除）。`node sanye_deploy/.local/player-layout-check.mjs` 输出：放大态舞台 844×390 与视口一致、`body` 背景 `rgb(0,0,0)`、`object-fit: cover`、关闭按钮不可见；`node sanye_deploy/.local/player-preview.mjs` 重新生成效果图，其中 `landscape-menu-volume.png` 为新的竖排音量档位、`first-load-poster.png` 为首屏封面。实时探测脚本 `node sanye_deploy/.local/probe-hls-cors.mjs` 记录了两条线路的播放列表、CORS 与首个分片状态。本轮未生成 APK，桌面仍是 v33 包。

更新记录：2026-09-28，v0.41，按“点画面出/隐控制条、自动隐藏也要有、关闭按钮删掉”收口控制条行为并打包。手势与显隐：点画面重新改为切换控制条显隐（有浮层时先收起浮层并保持控制条可见），播放中仍按 3.2 秒自动隐藏，暂停、出错、打开浮层或拖动进度条时保持可见；上一版“控制条常显”的判断作废。关闭入口：删掉标题行里的「关闭」文字按钮，改成画面右上角一个 30px 的 ✕（跟随控制条显隐、`aria-label="关闭播放器"`），标题行只留作品名；安卓返回键/返回手势的退出优先级不变（全屏 → 浮层 → 放大态 → 播放器 → 详情 → 首页）。首屏封面（按原图比例、不模糊）、首屏无提示文字、横滑不改进度三项按 v0.40 执行，保持不变。覆盖安装版本为 `versionCode 10`、`versionName 1.9`，应用标识与 SQLite 身份不变。

本轮交付证据：`pnpm --filter @sanye/sanye_client typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs e2e/android-schedule.test.mjs e2e/android-live-flow.test.cjs e2e/android-live-hls.test.cjs`（4 通过、2 跳过、0 失败）与 `pnpm docs:check` 通过；`android-ui` 断言为：点画面后 opacity 0、再点回 1、派发 `play` 后 6 秒内 opacity 归 0、暂停后回到 1，且用例中 6 处关闭动作改用新的 `关闭播放器`（✕）。`sanye_android` 侧 `npm run sync` 与 JDK 21 下 `:app:assembleDebug :app:lintDebug :app:testDebugUnitTest --offline` 成功，原生单测 20 项、0 失败、1 跳过。APK 校验：`aapt dump badging` 为版本 10／1.9、最低 API 29、目标 API 36，`apksigner verify --verbose` 通过 v2 调试签名。构建产物 `app-debug.apk` 为 12,402,093 字节，SHA-256 `806A86185BCDF3B32B89E20B7F33B34C2CD7AED23F680FFC520624018F65199C`；桌面副本 `三叶动漫-安卓-2026-09-28-v33-控制条切换与关闭收敛版.apk` 与之摘要一致；桌面上一版 `三叶动漫-安卓-2026-09-28-v32-首屏与控制条版.apk`（SHA-256 `50D2D2BA496C0C9F8E4B4731ADF24154D63FA547DD50AFEEA7F9784189F2152E`）已移入 `sanye_deploy/.local/android-retired/`（v31 已由用户在桌面自行移除，归档内为 v28、v29、v30、v32）。以上为 Chromium 移动视口与本地构建证据，真机触控手感、系统栏、媒体解码与第三方 CDN 仍待环境。

更新记录：2026-09-28，v0.40，按“首屏要有合理的封面、删掉一开始播放器里的所有文字、点屏幕不要隐藏下面的选择栏、左右滑不要改进度”改。其一，首屏封面不再整张模糊压暗（原来 `blur(3px) brightness(.55)`），改为按原图比例 `contain` 居中显示、黑色垫底、轻微 `brightness(.92)`，首帧到达或播放结束后自动让出；封面仍取作品封面（已保存封面 → 当前来源封面 → 随包封面）。其二，删掉播放器开局的两处文字：选集说明行（`选集 · 默认线路`）与“正在连接线路…”提示条，连对应 CSS 一并删除；作品标题与“关闭”仍保留（在画面之外，用于导航）。其三，控制条改为常显：`scheduleChromeHide()` 不再设置隐藏计时，`togglePlayerChrome()` 点画面只收起已展开的浮层，不再把控件条一起隐藏；原来的 B 站式“播放中 3.2 秒自动隐藏 + 点按切换”作废。其四，横向滑动画面不改变进度：进度只接受进度条自身的指针拖动（原有实现已满足，本轮补回归断言锁住，避免以后再引入滑动改进度的手势）。本轮按用户口径只出效果图、不打包（桌面仍是 v31）。

本轮交付证据：`pnpm --filter @sanye/sanye_client typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs e2e/android-schedule.test.mjs e2e/android-live-flow.test.cjs e2e/android-live-hls.test.cjs`（4 通过、2 跳过、0 失败）与 `pnpm docs:check` 通过；`android-ui` 断言更新为：点画面后控件条 opacity 仍为 1、播放中等待 3.6 秒后仍为 1 且不存在 `is-hidden`、首屏不存在 `.android-player-caption` 与 `.android-player-loading`、在画面上横向拖动后 `aria-valuenow` 不变、切换选集改用 `video.src` 断言（原来的“第2集 · 默认线路”文案已删除）。首屏封面由 `node sanye_deploy/.local/player-preview.mjs` 新增的 `first-load-poster.png` 复现：媒体保持挂起时显示《你的名字》封面、无任何文字、控制条可见。原生侧未改动，沿用 v31 的 20 项单测结果（0 失败、1 跳过）。

更新记录：2026-09-28，v0.39，按“竖屏全屏键要在最右、放大后有白边、选集没排序、《你的名字》搜到又看不了、视频校验放宽”逐条处理，本轮按用户先前口径只出效果图、不打包。其一，窄屏换行规则（`max-width:360px` 下 `flex-wrap:wrap` 且隐藏弹性空隙）会让放大键换行跑到左边，已改为整排不换行、时间可压缩，并给放大键补 `margin-left:auto`，实测 360×740 下放大键右缘等于按钮行右缘。其二，放大/全屏舞台改用 `inset:0` 精确铺满可视区（不再用 `100vw/100dvh`，避免地址栏变化时露出页面底色），并用 `body:has(...)` 把页面底色压成黑色；实测舞台 844×390 与视口完全一致、body 背景为 `rgb(0,0,0)`，不再出现白色空隙；画面仍按原比例 `object-fit:contain`，宽屏下两侧留黑边而不裁切画面（是否改成裁切铺满待用户确认）。其三，选集排序补稳定次序：集数 → 地址末段编号 → 标题，来源给多条同集线路时顺序不再漂移。其四，真实来源探测（`node sanye_deploy/.local/probe-source-media.mjs`）显示搜索命中的 `https://www.yhdmtv.cc/v/65395/153` 页面既没有 `player_aaaa` 也没有 `temLineList`，选集只能靠链接扫描，而扫描结果第一条是占位页“立即播放 → /p/65395/153/0”；自动起播因此撞在占位页上。现在自动起播跳过占位页（`/0` 结尾或标题为“立即播放/播放/点击播放”）、优先已带直链的条目；解析失败或没有受支持直链时按选集顺序自动再试下一条候选（每条只试一次，历史续播仍只认原线路）。其五，视频校验放宽：`playbackType` 对来源解析出的地址不再要求 `.m3u8/.mp4` 后缀（无后缀按 HLS 交给播放器判定），`episodeMediaType` 在“有直链但类型说不清”时按 HLS 处理，插件侧 `player_aaaa` 与 `temLineList` 也不再因为后缀不像而丢弃地址，`allowedDetail` 放宽为白名单站点下的任意 `/p/`、`/v/` 路径（仍禁止查询串、跨站点与非 https）。保存到本机的直链校验与页面取数白名单保持不变，封面的稳定来源白名单也保持不变（两条原生单测在守这条边界）。

本轮交付证据：`pnpm --filter @sanye/sanye_client typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs e2e/android-schedule.test.mjs e2e/android-live-flow.test.cjs e2e/android-live-hls.test.cjs`（4 通过、2 跳过、0 失败）与 `pnpm docs:check` 通过；`android-media-source` 新增“无后缀地址按 HLS 放宽、保存直链仍要求后缀”的断言。`sanye_android` 侧 `:app:assembleDebug :app:lintDebug :app:testDebugUnitTest --offline` 成功，原生单测 20 项、0 失败、1 跳过。布局核对脚本 `node sanye_deploy/.local/player-layout-check.mjs` 输出：360×740 竖屏下最后一项控件为“横屏放大”、右缘 338 等于按钮行右缘 338、不换行且无横向溢出；844×390 放大后舞台 `x=0,y=0,844×390` 与视口一致、`body` 背景 `rgb(0,0,0)`。真实来源探测脚本 `node sanye_deploy/.local/probe-source-media.mjs` 同时确认 `/v/52685-2-2/` 的 `player_aaaa` 给出 `https://c1.rrcdnbf6.com/video/nidemingzi/HD中字/index.m3u8`、`/p/65395/153/4570085` 的 `temLineList` 给出两条 m3u8，均为可直接播放地址。本轮未生成 APK，桌面仍是 v31 包。

更新记录：2026-09-28，v0.38，按“画质这里不用打勾，就直接高亮就好了，要不然对不齐”去掉浮层里的勾选列：选集/画质/帧率的每个选项不再渲染 `<i>` 勾选标记，当前项改为整行高亮（`background: rgba(234,242,196,.18)` 加浅绿文字），所有选项文字从同一左边界开始，不再因为部分行有勾号而错位；顺带删除已无用的 `.android-player-list-item i` 与旧卡片式高亮规则。覆盖安装版本为 `versionCode 8`、`versionName 1.7`，应用标识与 SQLite 身份不变；本轮已按用户要求打包并把桌面旧包移入归档目录。

本轮交付证据：`pnpm --filter @sanye/sanye_client typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs e2e/android-schedule.test.mjs e2e/android-live-flow.test.cjs e2e/android-live-hls.test.cjs`（4 通过、2 跳过、0 失败）与 `pnpm docs:check` 通过；`android-ui` 新增断言：浮层内不再有任何勾选标记（`.android-player-list-item i` 计数为 0）、当前项唯一且底色为 `rgba(234, 242, 196, 0.18)`，并保留“无标题栏/无分组文字、右缘与触发按钮右缘齐平、底边贴进度条、不压按键排”的既有断言。`sanye_android` 侧 `npm run sync` 与 JDK 21 下 `:app:assembleDebug :app:lintDebug :app:testDebugUnitTest --offline` 成功，原生单测 20 项、0 失败、1 跳过。APK 校验：`aapt dump badging` 为 `com.sanye.sanye_anime`、显示名“三叶动漫”、版本 8／1.7、最低 API 29、目标 API 36；`apksigner verify --verbose` 通过 v2 调试签名；包内 `assets/public/assets/index-BplOGqeu.js`、`index-CcYyj98z.css` 与 `sanye_client/dist-android` 对应文件 SHA-256 一致，样式含 `.android-player-stage .android-player-list-item[aria-pressed=true]{background:#eaf2c42e…}` 且不再含旧勾选规则。构建产物 `app-debug.apk` 为 12,402,247 字节，SHA-256 `2CC489019E6C66048A7F0CB06D0BE79FFE2F361E49A8DE96795B6C4105D98C40`；桌面副本 `三叶动漫-安卓-2026-09-28-v31-浮层对齐与高亮版.apk` 与之摘要一致，桌面上一版 `三叶动漫-安卓-2026-09-28-v30-简约浮层与下一集版.apk`（SHA-256 `CB2E96EB55003E4D576746E12B95999901CC90C1DFA90BC40EE7C007D00EE61F`）已移入 `sanye_deploy/.local/android-retired/`，该目录现有 v28、v29、v30 三个可恢复旧包。效果图 `sanye_deploy/.local/android-player-preview/` 已按新版重新生成。以上为 Chromium 移动视口与本地构建证据，真机触控手感、系统栏、媒体解码与第三方 CDN 仍待环境。

更新记录：2026-09-28，v0.37，按“框的位置要和文字对齐、宽度也要对齐、不要上面的文字”收敛浮层：删掉浮层内全部分组说明文字（“画质增强”“片源清晰度”“实时补帧”“片源帧率”“线路 1”）与帧率提示长句，只保留选项本身和必要的错误提示；浮层右缘改为与触发按钮文字的右缘对齐——`toggleChromeMenu` 接收点击事件，按 `getBoundingClientRect` 计算触发按钮右缘到控制条内容右缘的距离，写进浮层的 `margin-right`，配合 `align-self: flex-end` 让位置与宽度都跟着那颗按钮；宽度继续 `max-content`，行高 24px、内边距 4px 6px，实测大片横屏下画质约 64×148、选集约 62×148，仍贴在进度条上沿且不压按键。同时移除因此失效的 `playerFormat` 与 `androidPerformanceHint`，并同步更新回归断言（断言浮层无标题栏/无分组文字、右缘与触发按钮右缘齐平、底边贴进度条）。本轮按用户要求仍未打包；真机触控与第三方 CDN 实测仍待环境。

本轮交付证据：`pnpm --filter @sanye/sanye_client typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs e2e/android-schedule.test.mjs e2e/android-live-flow.test.cjs e2e/android-live-hls.test.cjs`（4 通过、2 跳过、0 失败）与 `pnpm docs:check` 通过；效果图由 `node sanye_deploy/.local/player-preview.mjs` 重新生成，`sanye_deploy/.local/android-player-preview/` 中的画质与选集浮层已显示为贴着进度条、与触发按钮右缘齐平、无任何分组文字。本轮未生成 APK，桌面仍是 v30 包。

更新记录：2026-09-28，v0.36，按“这个选择列表还是太大而且没有贴到下面”“不要那个完成，直接贴着文字”“就是贴着进度条”“全屏按钮放在最右边”“立即观看/搜索/封面都很慢，接口响应优化到极致”逐条改动，本轮按要求只出效果图、不打包。选择列表：删掉标题与“完成”按钮，整块只剩列表本身；改为控制条内的流式布局（`order:-1` + `align-self:flex-end`），渲染在进度条正上方并右对齐到控制条最右按键，`margin-bottom:-6px` 让它压住进度条命中区的不可见上沿、底边距可见轨道约 10px；宽度随文字自适应（`width:max-content`，上限 196px），行高 24px、字号 11px、面板内边距 4px 6px、8px 圆角、1px 边框、无阴影、最大高度 min(38dvh, 200px)，实测大片横屏 844×390 下画质约 151×148、选集约 135×148，且不再遮住下面那排按键；改完后点画面即可收起，控件条保持可见。控制条：放大键保持为最右一格，控制条右侧内边距由 12px 收到 6px 让它贴住屏幕右缘。响应速度（本轮重点）：原生 `preview` 不再等首集媒体探测完成（预算 1s），详情页与选集先返回；新增 20s、24 条的预览短时缓存，重复点击与随后的播放页请求直接命中；搜索改为两个公开入口并发请求、取先返回且非空的结果，不再串行等待与超时叠加；前端在进入观看页时先用搜索命中或已保存作品的标题、封面、简介占位并显示“正在读取选集与线路…”，不再先出现空白详情；全部封面图补 `decoding="async"`（懒加载此前已具备）。本轮未生成新 APK，桌面仍是 v30；真机触控、解码与第三方 CDN 的实测耗时仍待环境。

本轮交付证据：`pnpm --filter @sanye/sanye_client typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs e2e/android-schedule.test.mjs e2e/android-live-flow.test.cjs e2e/android-live-hls.test.cjs`（4 通过、2 跳过、0 失败）与 `pnpm docs:check` 通过；`android-ui` 断言更新为“浮层无标题栏与完成按钮、宽度 ≤200、行高 24、底边落在进度条命中区顶部 8px 内且不压住按键排、右缘与控制条最右按键对齐”，关闭浮层改为点画面（新增 `closePlayerMenu` 辅助函数，替换原 6 处“完成”点击）。`sanye_android` 侧 `npm run sync` 与 JDK 21 下 `:app:assembleDebug :app:lintDebug :app:testDebugUnitTest --offline` 成功，原生单测 20 项、0 失败、1 跳过。效果图由 `node sanye_deploy/.local/player-preview.mjs` 重新生成（此前的预览脚本仍在点击已删除的“完成”，导致截图停留在旧版本，已一并修正）；实测数据来自 `node sanye_deploy/.local/player-detail-audit.mjs`：`menuBox` 约 151×148、`barBox` 844×108、`seek` 命中区 38px、行高 24px。本轮按用户要求不打包，也未替换桌面 APK。

更新记录：2026-09-28，v0.35，按“下一集按钮放到左边、这个矩形还是太大”的反馈继续收敛播放器。控制条新增「下一集」按钮，只在当前分组存在下一集时出现，位置固定在左侧组（播放键与时间之后、弹性空隙之前，字号与其它按键一致），右侧仍保留音量、选集、画质、帧率与放大；播放结束遮罩原有的“下一集／继续”保持可用。选集、画质、帧率浮层由整宽抽屉改为贴在控制条上沿的矩形：宽度按内容自适应（`width: max-content`，上限 240px），行高 28px、字号 12px、组标题 10px、面板内边距 5px 8px、6px 圆角、1px 边框且无阴影，最大高度 min(42dvh, 232px)；实测大片横屏 844×390 下画质/选集矩形约 143×162，较上一版 320px 宽、300px 高的面板明显变小，且不再遮挡控制条。覆盖安装版本为 `versionCode 7`、`versionName 1.6`，应用标识与 SQLite 身份不变。

本轮交付证据：`pnpm --filter @sanye/sanye_client typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs e2e/android-schedule.test.mjs e2e/android-live-flow.test.cjs e2e/android-live-hls.test.cjs`（4 通过、2 跳过、0 失败）与 `pnpm docs:check` 通过；`android-ui` 新增断言：有下一集时竖屏控制条出现「下一集」且位于弹性空隙之前、位于控制条左半区，放大入口同时可用；浮层宽度 ≤250px、高度 ≤240px、下沿贴在控制条上沿 20px 以内、列表项无底板且圆角为 0、`role="dialog"`。另修正该用例的稳定性缺陷：示例媒体主机 `cdn.example.org` 之前会真实请求失败并触发“长时间无画面自动换线路”，导致播放状态在断言之间漂移（5 次复跑中 2 次失败）；现按既有模式保持请求挂起，连续 3 次复跑全部通过。`sanye_android` 侧 `npm run sync` 与 JDK 21 下 `:app:assembleDebug :app:lintDebug :app:testDebugUnitTest --offline` 成功，原生单测 20 项、0 失败、1 跳过。APK 校验：`aapt dump badging` 为版本 7／1.6、最低 API 29、目标 API 36，`apksigner verify --verbose` 通过 v2 调试签名；包内 `assets/public/assets/index-Ctitn6cG.css`、`index-cHheD1dF.js` 与 `sanye_client/dist-android` 对应文件 SHA-256 一致，样式含 `max-width:min(240px`、`min-height:28px`、`height:38px`、`box-shadow:none`，不含已删除的 `android-fullscreen-toolbar`。构建产物 `app-debug.apk` 为 12,398,313 字节，SHA-256 `CB2E96EB55003E4D576746E12B95999901CC90C1DFA90BC40EE7C007D00EE61F`，桌面副本 `三叶动漫-安卓-2026-09-28-v30-简约浮层与下一集版.apk` 与之摘要一致；桌面上一版 `三叶动漫-安卓-2026-09-28-v29-播放器细节与来源加速版.apk`（SHA-256 `8D6205E44142547F42A8DCB08FF85DB58E0BEE086BECDD0D209C55E6C7D26B51`）已移入 `sanye_deploy/.local/android-retired/` 以便恢复。效果图 `sanye_deploy/.local/android-player-preview/` 已按新版重新生成。以上为 Chromium 移动视口与本地构建证据，真机触控手感、系统栏、媒体解码与第三方 CDN 仍待环境。

更新记录：2026-09-28，v0.34，按“检查整体和细节后继续优化、并优化接口响应速度、删旧包打新包到桌面”的要求收尾。播放器细节：修复结束态缺陷——播完后拖动进度条或重新起播时清除 `playbackEnded`，结束遮罩不再压在已恢复播放的画面上；命中区放大到工具键 36px、播放键 34px、进度条 38px，并用负外边距把竖屏控制条由 90px 压到 76px（占 16:9 画面比例 0.457→0.386），按键仍保持无底板的极简样式；浮层补 `role="dialog"` 与 `aria-haspopup="dialog"`；移除设置页无效的“进入作品后自动播放”开关（偏好字段保留，播放一律由用户操作触发）。来源访问加速（`SanyeSourcePlugin`）：请求 `Accept-Encoding: gzip` 并按响应头解压、正常读完不再主动 `disconnect` 以复用 keep-alive 连接、首集候选线路改为并发探测最多三条再按原始顺序采纳、搜索与预览线程池 2→4、搜索成功后前端预热第一条来源详情。同时删除 34 行已无引用的 `.android-fullscreen-*`、`.android-player-idle`、`.android-stream-controls` 等历史样式与原生 range 时代的进度条伪元素规则，并修正 `e2e/android-enhancement.test.cjs` 残留的旧类名。覆盖安装版本为 `versionCode 6`、`versionName 1.5`，应用标识与 SQLite 身份不变。真机触控手感、系统栏、媒体解码与第三方 CDN 仍待环境。

本轮交付证据：`pnpm --filter @sanye/sanye_client typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs e2e/android-schedule.test.mjs e2e/android-live-flow.test.cjs e2e/android-live-hls.test.cjs`（4 通过、2 跳过、0 失败）与 `pnpm docs:check` 通过；`android-ui` 新增断言包括：竖屏只保留播放与放大按钮、进度条命中区 38px、工具键命中区 ≥36px、浮层 `role="dialog"` 与 `aria-haspopup="dialog"`、按住拖动时时间跟随且松手提交位置、播完后拖动进度条会清掉结束遮罩、放大后音量滑条真实改写媒体音量、搜索成功后自动预热第一条来源详情（`preview` 调用出现且第二次搜索不再触发 `search`）。`sanye_android` 侧 `npm run sync` 与 JDK 21、`ANDROID_HOME` 指向本机 SDK 时 `:app:assembleDebug :app:lintDebug :app:testDebugUnitTest --offline` 成功，原生单测 20 项、0 失败、1 跳过（真实 HTML 样例需 `SANYE_ANDROID_SOURCE_FIXTURE`）。APK 校验：`aapt dump badging` 为 `com.sanye.sanye_anime`、显示名“三叶动漫”、版本 6／1.5、最低 API 29、目标 API 36；`apksigner verify --verbose` 通过 v2 调试签名；安装包内 `assets/public/assets/index-*.css` 与 `index-*.js` 的 SHA-256 与 `sanye_client/dist-android` 对应文件一致，且样式已含 `.android-player-seek-fill`、`height:38px`、`min-height:36px`、`margin:-6px 0 -4px`，不再含 `android-fullscreen-toolbar`。构建产物 `app-debug.apk` 为 12,398,453 字节，SHA-256 `8D6205E44142547F42A8DCB08FF85DB58E0BEE086BECDD0D209C55E6C7D26B51`，桌面副本 `三叶动漫-安卓-2026-09-28-v29-播放器细节与来源加速版.apk` 与之摘要一致；桌面旧包 `三叶动漫-安卓-2026-09-28-v28-播放器与播放修复版.apk`（SHA-256 `E0C9827C2290BED824AB47D6BA4D497DF7BABA9744942513574875EB66C4E516`）已按用户要求从桌面移入 `sanye_deploy/.local/android-retired/` 以便恢复，未直接销毁。效果图与体检数据：`node sanye_deploy/.local/player-preview.mjs` 生成 `sanye_deploy/.local/android-player-preview/`；`node sanye_deploy/.local/player-detail-audit.mjs` 输出竖屏控制条 76px／画面 196.9px（0.386）、进度条命中区 38px、工具键 36px、浮层 `role=dialog`，并复现修复前后结束态差异。以上是 Chromium 移动视口与本地构建证据，不等价于 Android WebView 真机触控、解码或第三方来源持续可用；来源 gzip、keep-alive、并发探测与预热只经过编译与代码核对，未经真实来源与真机验证。

更新记录：2026-09-28，v0.33，按“按钮不要太大、竖屏只保留放大按钮、风格简约、竖排列表取最简单形式、进度条还是无法拖动”的反馈重做安卓播放器控件。进度条改为自绘轨道：原生 `input[type=range]` 在 WebView 里的拖动行为不可控，且拖动中逐帧改写 `currentTime` 会让 HLS 每次定位都中止在途分片、把拖动卡死；现由指针事件驱动整条 34px 命中区（`touch-action: none` 与 `setPointerCapture`），拖动期间只更新指针位置与时间显示，松手提交一次定位，指针中断回到拖动前位置，并补键盘左右 5 秒与 Home/End 定位；按下时先撤销控件自动隐藏计时，避免滑条在手指按下后消失。竖屏（未放大）控制条只保留播放/暂停、进度、时间与放大按钮，选集、画质、帧率、音量进入放大后使用；按键去掉胶囊底板与描边并缩小（播放键 30px、工具键 28px、画面中央播放键 52px），放大后浮层改为贴在控制条上方展开、不再盖住按键。选集、画质、帧率浮层改为最简竖排列表：一行一项、无卡片底板、以细分隔线分项，当前项只用勾选与文字色区分。本轮按用户要求只出效果图、不打包新 APK；真机触控手感、系统栏与第三方 CDN 仍待环境。

本轮交付证据：`pnpm --filter @sanye/sanye_client typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs e2e/android-schedule.test.mjs e2e/android-live-flow.test.cjs e2e/android-live-hls.test.cjs`（4 通过、2 跳过、0 失败）和 `pnpm docs:check` 通过；`android-ui` 断言竖屏只保留播放与放大按钮、进度条命中区 34px、按住拖动时时间显示跟随且 `is-dragging` 生效、松手后 `aria-valuenow` 落在拖动位置、放大后音量滑条真实改写媒体音量、竖排列表项无底板且圆角为 0。效果图由 `node sanye_deploy/.local/player-preview.mjs` 使用真实 `dist-android` 构建产物与隔离桥接生成，位于 `sanye_deploy/.local/android-player-preview/`：`portrait-player.png`、`portrait-page.png`、`landscape-player.png`、`landscape-menu-quality.png`、`landscape-menu-fps.png`、`landscape-menu-episodes.png`、`portrait-expanded-menu.png`、`portrait-bundled-page.png`。这些是 Chromium 移动视口截图，不等于 Android WebView 真机触控、解码或第三方来源持续可用；本轮未生成 APK，桌面现有调试包不包含本轮改动。

更新记录：2026-09-28，v0.32，按真机反馈逐项修正播放器：“搜到《你的名字》还是看不了”“音量与进度条不能拖”“竖屏播放器排版”“画质/帧率不是竖排且不生效”“进播放器是黑屏不是封面”。处理如下：进度条启用条件改为“完整时长或已缓冲范围”，时长仍是 `Infinity` 时用 `seekable` 兜底并可拖动，触控高度从 14px 提到 30px；音量改为按需展开的可拖动滑条（图标点开，含静音切换），不再挤占单行控制条；竖屏内嵌播放器改为铺满卡片宽度的 16:9，去掉 250px 强制最小高度，控制条保持单行不换行；画质与帧率改成底部浮层的竖排列表，每行一个选项并显示勾选，浮层可完整滚动不再被小画面裁掉顶部；清单解析完成后立即套用已选清晰度/帧率，画质增强与实时补帧在起播后自动套用，避免“选了没反应”；首帧到达前保留作品封面（不再先黑屏），起播 12 秒仍无画面或线路报错时自动尝试同作品的其他候选线路并给出可见提示，不再直接停在黑屏。覆盖安装版本更新为 `versionCode 5`、`versionName 1.4`，应用标识与 SQLite 身份不变。浏览器与隔离桥接通过不等于真机触控手感、系统栏与第三方 CDN 持续可用。

本轮交付证据：`pnpm typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs`（3/3；新增进度条触控高度 30px、拖动后时间显示更新、音量滑条真实改写媒体音量、浮层“完成”关闭与竖排列表断言）和 `npm run sync` 通过。隔离桥接复核：搜索《你的名字》“立即观看”进入播放器即显示封面（`poster=true`），第一条线路清单 404 时自动切到 `第02集 · 线路 168647` 并显示“原线路不可用，已切换到 第02集”；竖屏播放区 352×199（16:9）、控制条 87px 且不换行、音量滑条默认收起；画质浮层为竖排列表（`✓ 关闭` 高亮）。JDK 21、Gradle 8.14.3 下 `:app:assembleDebug :app:lintDebug :app:testDebugUnitTest --offline` 成功，原生单测 20 项、0 失败、1 跳过；`aapt dump badging` 确认版本 5／1.4，`apksigner verify --verbose` 确认 v2 调试签名。截图 `android-player4-portrait.png`、`android-player4-volume.png`、`android-player4-quality.png`、`android-player4-playing.png`、`android-player4-landscape.png`、`android-player4-landscape-menu.png` 位于 `sanye_deploy/.local/android-fix/`。桌面新包 `三叶动漫-安卓-2026-09-28-v28-播放器与播放修复版.apk` 为 12,396,089 字节，SHA-256 `E0C9827C2290BED824AB47D6BA4D497DF7BABA9744942513574875EB66C4E516`，与 `android/app/build/outputs/apk/debug/app-debug.apk` 摘要一致；包内 CSS 含 `.android-player-volume-panel`、`.android-player-list-item`，JS 与 `dist-android` 摘要一致。桌面旧 v27 包未删除；真机触控、系统栏、媒体解码与第三方来源持续可用仍待环境，调试签名不等于正式发行签名。

更新记录：2026-09-28，v0.31，按“搜索能否直接观看、播放器更简约（可参考 B 站）、优化观看体验”的要求复核并改造安卓播放器。先确认搜索《你的名字》后的“立即观看”可直接起播：真实搜索命中 `/v/65395/153` 的首个选集 `HD国语`（编号 `4570086`）在隔离桥接复现中一次进入播放器、无“线路不可用”提示，并按需读取真实来源 HLS。播放器改为 B 站式简约控件：画面中央大播放键、底部单行控制条（播放/进度/时间/静音图标/选集/画质/帧率/横屏），点按画面唤出或收起控件，播放中 3.2 秒自动隐藏；去掉常驻音量滑条和待播海报文案，选集/画质/帧率改为画面内浮层，菜单展开时控件保持可见，点画面只收起菜单。观看体验优化：暂停、加载或出错时控件不隐藏；播放结束显示“下一集 · 条目”或“继续 · 条目”与“重播”；播放中保持屏幕常亮；横屏全屏收起系统栏，WebView 不支持时静默降级。原生侧新增 `setImmersive` 与 `setKeepAwake`，应用标识与 SQLite 身份不变，覆盖安装版本更新为 `versionCode 4`、`versionName 1.3`。浏览器、隔离桥接与调试包通过不等于 Android WebView 真机首帧、触控、系统栏行为或第三方 CDN 持续可用。

本轮交付证据：`pnpm typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs`（3/3，新增点按唤出、播放中自动隐藏与控件不遮挡标题/“关闭”断言）、`SANYE_ANDROID_REAL_SOURCE_CHECK=1 node --test e2e/android-source-playback-live.test.cjs`（首轮第三方连接被关闭失败，复测 1/1）和 `npm run sync` 通过。隔离桥接复现：搜索《你的名字》→“立即观看”直接进入播放器并显示 `HD国语 · 线路 4570086`；播放中控制条透明度归零、点画面恢复；播放结束浮层显示“下一集 · 第02集”；横屏全屏控制条宽 844 且贴底。原生桥接调用记录为 `setKeepAwake(true)` → `setLandscape(true)`＋`setImmersive(true)` → 退出时同项均为 false（需 `window.androidBridge` 才判定为原生平台，浏览器样例据此模拟）。直接读取真实来源，`/v/65395/153` 首个选集 `HD国语` 在本机浏览器推进到 0.64 秒／1280×720。JDK 21、Gradle 8.14.3 下 `:app:assembleDebug :app:lintDebug :app:testDebugUnitTest --offline` 成功，原生单测 20 项、0 失败、1 跳过（真实 HTML 样例需 `SANYE_ANDROID_SOURCE_FIXTURE`）；`aapt dump badging` 确认包名 `com.sanye.sanye_anime`、显示名“三叶动漫”、版本 4／1.3，`apksigner verify --verbose` 确认 v2 调试签名。截图 `android-player2-inline.png`、`android-player2-menu.png`、`android-player2-playing.png`、`android-player2-ended.png`、`android-player2-landscape.png` 位于 `sanye_deploy/.local/android-fix/`。桌面新包 `三叶动漫-安卓-2026-09-28-v27-简约播放器版.apk` 为 12,394,589 字节，SHA-256 `E8CA96D4508B0EE48763C1F2B2F0CDCDDAE24BE33BD4963BB52D557322EB45E0`，与 `android/app/build/outputs/apk/debug/app-debug.apk` 摘要一致；包内 `assets/public/assets/index-CGzSUz5q.css` 含 `.android-player-menu`、`.android-player-big-play`，JS 与 `dist-android` 摘要一致。桌面旧 v26 包未删除；真机安装、触控、系统栏与第三方来源持续可用仍待环境，调试签名不等于正式发行签名。

更新记录：2026-09-28，v0.30，针对“安卓版搜到《你的名字》点开不能播、播放器排版有问题”复现并修复两处缺陷。其一，来源详情把面板名（如“加速云”）当作线路标识，而播放页 `temLineList` 用自身条目编号（如 `4570086`），旧逻辑只做同名比较，匹配失败即停在详情页并提示“所选线路目前不可用”，实际没有起播；现改为按线路名、来源地址末段编号、条目标题、`main`、唯一候选的顺序解析所点条目，只有真正匹配到所选线路时才沿用分组名，否则保存来源自身编号，历史续播仍落在同一条线路，`requiredLineId` 的续播路径保持只认原线路，不静默换成其他配音或字幕。其二，播放器控件条原先纵向排布且高于普通播放器画面，溢出后遮住作品标题与“关闭”按钮并拦截点击；现改为进度在上、按键在下、工具栏在控件行内自动换行，播放画面设定最小高度并裁剪溢出，待播海报文案上移，`.sr-only` 生效使音量标签不再挤进控件行。覆盖安装版本更新为 `versionCode 3`、`versionName 1.2`，应用标识与 SQLite 身份不变。浏览器、隔离桥接与调试包通过不保证 Android WebView 真机首帧、触控或第三方 CDN 持续可用。

本轮交付证据：`pnpm typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs`（3/3；修复前 `android-ui` 因 `.android-player-controls-row` 拦截“关闭”按钮点击失败）、`SANYE_ANDROID_REAL_SOURCE_CHECK=1 node --test e2e/android-source-playback-live.test.cjs`（首次第三方超时，复测 1/1）和 `npm run sync` 通过。隔离桥接复现脚本在修复前输出“所选线路目前不可用”且无播放器，修复后显示“HD国语 · 线路 4570086”并起播，历史以 `4570086` 续播同一条，失效线路仍报“原线路目前不可用”；按修复后的解析规则直接读取真实来源，`/v/65395/153` 的首个选集 `HD国语`（`4570086`）对应 HLS 在本机浏览器推进到 0.68 秒／1280×720。截图 `android-fix-yourname-inline.png`、`android-fix-player-portrait.png`、`android-fix-player-landscape.png` 位于 `sanye_deploy/.local/android-fix/`。JDK 21、Gradle 8.14.3 下 `:app:assembleDebug :app:lintDebug :app:testDebugUnitTest --offline` 成功，原生单测 20 项、0 失败、1 跳过（真实 HTML 样例需 `SANYE_ANDROID_SOURCE_FIXTURE`）；`aapt dump badging` 确认包名 `com.sanye.sanye_anime`、显示名“三叶动漫”、版本 3／1.2，`apksigner verify --verbose` 确认 v2 调试签名。桌面新包 `三叶动漫-安卓-2026-09-28-v26-选线路与播放器修复版.apk` 为 12,391,481 字节，SHA-256 `0E8A4E91355CF16BDE13F2CA235F11FF02A84BAB0F30A2B3B44471CC93FF74E5`，与 `android/app/build/outputs/apk/debug/app-debug.apk` 摘要一致，包内 `assets/public/assets/index-BvqUrtf2.css` 已含本轮控件样式。桌面旧 v25 包未删除，真机安装、媒体解码、触控与第三方来源持续可用仍待环境，调试签名不等于正式发行签名。

更新记录：2026-09-28，v0.29，在 PC 已配置的白名单来源查到《你的名字》另一作品页 `/v/65395/153`，详情与原来源描述相符；该页的 `/p/65395/153/4570085` 选集清单在本轮返回 200，且 `SANYE_ANDROID_REAL_SOURCE_CHECK=1` 执行 `node --test e2e/android-source-playback-live.test.cjs` 于本机浏览器真正推进播放时间（1/1）。安卓原入口保持不变，详情提供用户显式“切换备用来源／返回原来源”，切换后自行选集，无自动跨来源或语言推断；前端隔离桥接回归覆盖该路径。覆盖安装版本更新为 `versionCode 2`、`versionName 1.1`，应用标识与 SQLite 身份不变。浏览器成功不保证 Android WebView、用户设备、音轨或第三方来源持续可用。按用户授权本轮打新调试包并移走桌面旧包，包名、签名和哈希于构建后登记。

本轮交付证据：`pnpm typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs`（3/3）、真实来源播放测试（1/1）和 `npm run sync` 通过；JDK 21、Gradle 8.14.3 下 `:app:assembleDebug :app:lintDebug :app:testDebugUnitTest --offline` 成功。`aapt dump badging` 确认包名 `com.sanye.sanye_anime`、显示名“三叶动漫”、版本 2／1.1；`apksigner verify --verbose` 确认 v2 调试签名。桌面新包 `三叶动漫-安卓-2026-09-28-v10-选集修复-调试版.apk` 为 12,285,218 字节，SHA-256 `F07C891B28ED9749785F1296C109A5C89F4186C72FBBA8329F550B9BF3957944` 与构建物一致。仅对已确认 SHA-256 为 `F104770E6A4159476FACB280A6BB6C6870E36E1927C007CA0B51F6BDA2799DA3` 的桌面 v9 旧包执行可恢复回收，旧包不在桌面，新包仍在桌面；真机安装、播放、音轨与系统拦截均未验证，调试签名不等于正式发行签名。

更新记录：2026-09-28，v0.28，用户明确只要求在内部检查《你的名字》来源，界面仍为“选集播放”；撤销 v0.27 中用户可见语言/版本标签及语言优先排序，保留实际来源条目与准确选集线路。此前对 CDN 的单次检查仅说明该时点的网络响应，不能据此判断音轨或为来源永久不可用。新包和旧包清理需在真实可用播放来源、回归、签名与桌面副本核对后执行。

更新记录：2026-09-28，v0.27，用户反馈《你的名字》仅见中文版本。在线来源 `/p/52685/` 当前返回 `正片`、`HD国语`、`HD中字` 三个条目；`HD国语` 明确标注中文配音，`HD中字` 只表明中文字幕，不证明日语音轨。直接检查 `/v/52685-1-1/` 的 HLS 清单返回 200 但未声明音轨语言，`/v/52685-2-2/` 的媒体请求返回 404，`/v/52685-2-1/` 的请求超时。安卓观看页将电影条目改按版本展示，未标注音轨的条目明确标为待确认，初始选择优先显式原声，其次未标注的正片，不默认选择国语；不能以来源标题或一次清单响应证明日语版可播。外部 CDN 恢复、具体音轨和设备播放仍为待环境，未增加未经核实的新来源，也未更新旧桌面 APK。

更新记录：2026-09-28，v0.26，针对播放器放大失效、选集不完整、线路错配及控件位置反馈：全屏 API 被 WebView 拒绝时提供应用内放大退路，原生 `SanyePlayer` 请求横屏并在退出时恢复设备先前的应用方向；移除浏览器原生视频控制条，普通/放大播放器统一为画面内播放、进度、时间和右下角选集/帧率/画质/放大菜单。来源原生解析保留双面板线路和后段选集，按所点线路解析，不再静默切到其他线路。首页“查看作品详情”、片库与搜索入口统一进入播放器置顶的观看页，下方作品信息在选集之前；顶栏可切亮暗并保存偏好。画质/帧率只显示来源 HLS 清单实际提供的档位，`LEVEL_SWITCHED` 才显示正在播放的实际档位，不把 MP4 或无多档媒体标为可切换。源码与隔离浏览器、原生单元测试通过不等于 Android 真机可横屏、真实 CDN 可达或全部 PC 功能已移植；用户本轮未要求打包，不更新桌面 APK。

本轮本机验证：`pnpm typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs`（3/3）、`pnpm docs:check`（1539 项）通过；`npm run sync` 后 JDK 21、Gradle 8.14.3 下 `:app:compileDebugJavaWithJavac :app:testDebugUnitTest :app:lintDebug --offline` 构建成功。844×390 浏览器截图 `sanye-android-player-landscape.png` 检查画面内控制条，390×844 观看页截图 `sanye-android-bundled-detail.png` 检查海报、选集和亮暗主题。双档 HLS 模拟清单证明菜单与选档状态路径，原生解析样例覆盖多来源 240 集与后段第 60 集。测试媒体并不包含可解码分片，故未证实 `LEVEL_SWITCHED` 真实媒体档位切换；`adb devices` 未连接设备，真机横屏、媒体解码和第三方线路可达性均为待环境。本轮不制作新 APK，桌面旧包不会自动包含这些修改。

更新记录：2026-09-28，v0.25，横屏容器全屏中的选集、帧率与画质统一覆盖在视频播放器右下角，展开浮层后仅列出片源真实可用的画质与帧率及按线路分组的选集；修正普通视频样式的高度上限阻碍全屏视频填满容器的问题，长列表可滚动，普通观看页原有选集顺序保持。浏览器隔离样例检查按钮位于视频边界内、双档 HLS 选择与全屏切集；Android WebView 真机触控、方向锁定及真实媒体切换仍为待环境，调试签名 APK 不等于正式发行包。本轮经用户要求重新生成桌面调试 APK，路径与哈希以本轮交付记录为准。

本轮本机证据：`pnpm typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs`（3/3）、`pnpm docs:check`（1535 项）、`npm run sync`、JDK 21 下 `assembleDebug lint testDebugUnitTest --offline` 均通过；844×390 浏览器截图 `sanye-android-player-landscape.png` 核对三入口覆盖视频右下角。`aapt dump badging` 为“三叶动漫”，`apksigner verify` 的 v2 签名通过；桌面新副本 `三叶动漫-安卓-2026-09-28-v9-播放器右下角-调试版.apk` 为 12,554,745 字节，SHA-256 `F104770E6A4159476FACB280A6BB6C6870E36E1927C007CA0B51F6BDA2799DA3` 与构建物相同。`adb devices` 无设备，真机安装、触控及真实来源播放待环境。

更新记录：2026-09-28，v0.24，按用户要求将安卓搜索结果收敛为封面、标题与“立即观看”，不在搜索卡片展示简介或直接进入预览详情。已保存直链、随包目录和在线来源统一进入观看页：可播放地址就绪后，播放器在选集与作品详情之前；未解析成功时保留选集、失败提示和重试入口，直链可在同页重播。在线来源解析仍需设备端插件，播放起点只选来源明确提供的条目，不推断可用画质或集数。本轮明确不制作、不替换桌面 APK；源码和浏览器隔离检查不是手机已更新证据。

更新记录：2026-09-28，v0.23，安卓播放器改为视频与真实画质、帧率选项共同全屏，横屏布局在视频右侧保留档位选择；支持全屏退出与安卓返回键，设备允许时请求横屏锁定，不支持时仍可手动旋转。去除视频原生“仅视频全屏”入口，缩小播放器选集和横屏按钮；横屏浏览器截图及合成双档 HLS 控件回归通过，设备方向锁定、真实媒体解码和全屏操作仍待真机验收。

本轮验证：`pnpm typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs`（3/3）、`npm run sync`、JDK 21 下 `assembleDebug lint testDebugUnitTest --offline` 均通过；844×390 浏览器截图确认视频与档位同处横屏全屏、合成双档 HLS 在全屏内可选。`aapt dump badging` 标签仍为“三叶动漫”，v2 调试签名通过；桌面副本 `三叶动漫-安卓-2026-09-28-v8-横屏调试版.apk` 为 12,554,745 字节，SHA-256 `3D3B3DFC8097E546D28404C19582F53A93D84E56A7A229E300C9725DE52620B9` 与构建物一致。`adb devices` 无设备，浏览器方向模拟与真实 Android 横屏表现分开验收。

更新记录：2026-09-28，v0.22，安卓面向用户的应用名称统一显示“三叶动漫”：原生启动器和活动标签、Capacitor 应用显示名、安卓页面标题与品牌、主动诊断标题同步；应用标识 `com.sanye.sanye_anime`、包名及本地数据库身份保持不变，允许旧包覆盖安装。此处仅变更显示名称，设备启动器图标缓存仍待真机确认。

本轮验证：`pnpm typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-catalog-snapshot.test.cjs e2e/android-media-source.test.cjs`（3/3）、`npm run sync`、JDK 21 下 `assembleDebug lint testDebugUnitTest --offline` 均通过；浏览器 390 宽度截图核对页头与首屏中文品牌。`aapt dump badging` 显示应用与启动活动标签均为“三叶动漫”，包标识仍为 `com.sanye.sanye_anime`；`apksigner verify` 确认 v2 调试签名。桌面副本 `三叶动漫-安卓-2026-09-28-v7-调试版.apk` 为 12,554,745 字节，SHA-256 `B55B25F7CAF4C2A572532B0149AD079D1D5327A6CD39814045A78153CBC1A9ED`，与构建产物一致；`adb devices` 为空，覆盖安装与启动器实际显示待环境。

更新记录：2026-09-28，v0.21，针对搜索/详情缺封面与选集混排：解析真实详情 `.video_img` 海报、对实际图片主机作精确白名单校验，搜索同名详情去重保留已解析封面；已知 PC 随包作品按精确作品标题回退包内封面，其他封面加载失败显示“暂无封面”。来源选集按 URL 中的线路及序号分组排序，过滤非选集导航；选集解析不阻塞重新点选，复用在途请求、短时缓存并在起播后仅预读相邻一集。在线图片站或视频 CDN 的速度、封面可达性依赖对方服务；固定样例和隔离页面不代表真机播放时延通过。

本轮证据：`pnpm typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs`（3/3）、`npm run sync`、JDK 21 下 `assembleDebug lint testDebugUnitTest --offline` 通过；可选的真实来源 HTML 固定样例测试 `SanyeSourceLiveFixtureTest` 为 1 项、跳过 0 项、失败 0 项。移动视口截图检查线路分组与随包海报。调试 APK 已复制到桌面 `sanye_anime-android-2026-09-28-source-v6-debug.apk`，12,319,433 字节，SHA-256 `2438B1A63F1D11E19D060D6AF9AD626E723E6AD190E50B01067A73E3CC32175D` 与构建产物一致；`apksigner verify --verbose` 证实 v2 调试签名。`adb devices` 无连接设备，不能证明用户设备安装、第三方封面持续可达或资源切换耗时达标。

## 1. 范围与源码现状

更新记录：2026-09-24，v0.20，安卓展示层替换第三方品牌词（来源域名和解析规则不变）；播放器按 HLS 实际清单提供画质和帧率档位，单档、帧率缺失或 MP4 明确不承诺切换；切集进度异步保存、重复选集页解析短时复用（15 秒）及过期请求忽略。源码与隔离桥接测试不能证明真实 CDN 有多画质、多帧率或真机切换时延；这些继续待环境实测。

本轮本机证据：`pnpm typecheck`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs e2e/android-catalog-snapshot.test.cjs`（3/3，含合成双档 HLS 清单）、`npm run sync`、JDK 21 + 本机 Gradle 8.14.3 的 `assembleDebug lint testDebugUnitTest --offline` 均通过；`apksigner verify --verbose` 确认 v2 调试签名。桌面调试包 `sanye_anime-android-2026-09-24-player-v5-debug.apk` 为 12,318,784 字节，SHA-256 `E857E562773A6119C57EA2777777446C596211744F71CFA7B39B57DA5C35D358`，与构建产物一致；`adb devices` 无设备。浏览器截图仅确认控件布局，不代表真机安装或真实片源切换。

功能与产品验收以[安卓需求草案](../product/android-requirements.md)为唯一来源。本文只记录工程方案；技术选型尚待验证，首版取舍尚未冻结。独立运行可以复用源码，但安装包、数据目录、签名与运行依赖必须独立。

| 当前事实 | 源码依据 | 安卓工作 |
| --- | --- | --- |
| Vue 工程已有安卓前端构建模式和应用内哈希路由 | [客户端清单](../sanye_client/package.json)、[路由](../sanye_client/src/router/index.ts) | 将构建输出同步到原生工程；构建通过不代表脱离网关可用 |
| 外部搜索调用服务端 | [搜索接口](../sanye_client/src/api/search.ts) | 实现设备端来源搜索 |
| 预览和导入调用服务端 | [番剧接口](../sanye_client/src/api/anime.ts) | 移植必要解析逻辑并本地保存 |
| 路由与 HTTP 包含 CAS、网关和桌面判断 | [路由](../sanye_client/src/router/index.ts)、[HTTP 封装](../sanye_client/src/api/http.ts) | 安卓业务适配不能依赖这些服务 |
| Windows 启动 Java/PostgreSQL 可执行文件 | [桌面运行时](../sanye_desktop/runtime.cjs) | 不移植 Windows 服务运行时 |

截至 2026-09-24，安卓包使用独立前端入口，首屏为真实空库；用户可保存不含查询参数的 HTTPS 地址、去重更新和切换收藏。安卓前端已有直接观看、本地标题筛选、最近观看、历史、播放偏好、主动脱敏诊断以及后台暂停和返回键处理；MP4 使用设备视频能力，HLS 按需加载 `hls.js`，不保证所有来源的清单、分片、字幕和跨域条件均满足。原生 SQLite v3 负责片库、来源封面与简介、历史和非敏感设置；v1→v2→v3 均增量升级，自动云备份及设备迁移排除应用数据。外部搜索按 PC 默认 `yhdmtv.cc` 两个公开搜索页面实现设备端白名单请求；固定 HTML 样例覆盖 `player_aaaa` MP4/HLS、同作品播放列表及 `temLineList` HLS 线路，选集按需解析，预览零写入，需用户明确保存。详情其他来源、排期及扩展功能尚未实现。`sanye_android/` 最低系统 API 29，调试签名不等于发行签名。`adb devices` 无连接设备，真实来源、真机数据库读写、播放、覆盖安装及系统拦截待环境。

### 2026-09-24 来源与前端增量验证

前端视觉增量：安卓独立页面以 PC `App.vue` 和 `styles.css` 的品牌标识、夜空蓝、暖色光影、斜角卡片与《你的名字》精选入口为参照，改为手机底部六入口导航、海报推荐、横向真实随包目录、独立搜索/仓库/详情页。手动输入媒体地址移入明确展开的辅助区域，不再占据首页首屏；深浅主题均保留可读文字。隔离浏览器以 360×740 和 390×844 查看首页、搜索、片库和详情截图并验证导航可达、无横向溢出；该视觉对齐并未将 PC `App.vue` 全路由或全部服务移植到 Android。

更新记录：2026-09-24，v0.19，按用户对安卓前端的反馈重排实际手机页面与底部导航，检查 360/390 宽度及深浅主题截图；完整 PC 前后端与真机验收限制继续保持。

前端改版复验：`pnpm typecheck`、安卓网页构建、浏览器四项隔离检查 4/4、`pnpm docs:check`（1508/1508）通过；真实来源 HLS 与首页→详情→选集播放在单独运行时各通过 1/1。并发运行两项真实来源测试时，独立 HLS 一次返回 `networkError/manifestLoadError`、另一项通过；单项复查再通过，说明第三方 CDN 存在本次波动，不应据单次成功承诺持续播放。安卓系统 WebView 仍无设备验收。

图片兜底仅按作品稳定 `sourceUrl` 精确匹配：在线搜索结果封面回填该结果详情；PC 随包作品的详情、最近保存及片库可复用同 URL 的本地随包封面，即使来源页未返回封面也不出现空白卡。失效远程图片会隐藏而非占据空白，随包封面只用于 UI 展示，不作为远程 URL 写入 SQLite。隔离 UI 回归同时检查匹配与失败图片布局。

更新记录：2026-09-24，v0.18，精确来源 URL 映射随包封面到详情与本地片库展示，图片错误隐藏布局；未把离线随包图片伪装为来源新封面。

真实来源移动视口验收新增可选 `e2e/android-live-hls.test.cjs` 与 `e2e/android-live-flow.test.cjs`：设置本次非仓库 HTML 快照路径 `SANYE_ANDROID_SOURCE_FIXTURE` 后两项均实际执行、未跳过。第一项在本机 Chromium 通过 HLS.js 播放源站地址至视频时间超过 0.5 秒，第二项从安卓网页首页《你的名字》进入详情并通过模拟原生桥接提供当前真实媒体地址，点击选集后视频时间超过 0.5 秒。两项只验证该次浏览器/模拟桥接/第三方 CDN 的组合，不证明安卓系统 WebView、真实原生来源桥接、手机网络或持续观看。源站封面缺失时，详情仅回退到同 URL 搜索结果或已保存本地元数据，不借用其他作品封面。

更新记录：2026-09-24，v0.17，补真实 HLS 浏览器推进与安卓首页→详情→选集→播放器的可选在线测试，修正来源结果封面在详情未返回时的同 URL 回退；设备验收边界不变。

播放器覆盖层在来源作品播放时保留选集/线路按钮，切换前先补写已播放进度，新集按需解析当前地址；选集请求失败时保留当前播放实例并在覆盖层显示可见错误。网页桥接回归验证当前直链播放→第二集解析播放与地址切换；旋转、音频焦点、移动网络和真机首帧仍待环境。

更新记录：2026-09-24，v0.16，播放器内补选集/线路切换及失败信息，增加隔离桥接的跨选集地址切换检查，未推导真机播放通过。

阶段构建补记：2026-09-24，重新执行安卓网页构建、`npm run sync`、JDK 21 下 `:app:assembleDebug :app:lint :app:testDebugUnitTest` 成功；网页四项隔离检查 4/4，文档检查 1502/1502。真实来源快照解析测试的 XML 为 `tests=1, skipped=0, failures=0`。当时调试 APK 为 12,273,257 字节，SHA-256 `2047E158DAE40524374B244FE81D16E2F43E0B635D9744400292EA4F8BDF3213`，桌面旧测试包为 `sanye_anime-android-2026-09-24-debug-v2-test.apk`。`adb devices` 为空，不能据此确认安装、拦截或实际播放；调试签名也不是正式分发身份。

阶段构建补记：2026-09-24，含同 URL 封面回退的网页构建及同步后，JDK 21 下 `:app:assembleDebug :app:lint :app:testDebugUnitTest` 成功，网页隔离 4/4、`pnpm typecheck`、`pnpm docs:check`（1506/1506）通过；当时调试 APK 12,274,225 字节，SHA-256 `7F1E5ABE700D56E95DB43EE0D2EC8C6565BDBC84B539F512F399F812C76DDD59`，经 `apksigner verify` 检查 v2 调试签名，并核对桌面旧包 `sanye_anime-android-2026-09-24-debug-v3-test.apk` 摘要一致。真实 HTML 快照单测 `tests=1, skipped=0, failures=0`；在线浏览器 HLS/安卓页面模拟原生桥接验收 2/2。签名仅为调试身份，`adb devices` 仍为空。

本次前端构建补记：2026-09-24，新手机布局完成后执行 `pnpm typecheck`、安卓网页构建、网页隔离检查 4/4、`pnpm docs:check`（1508/1508）、`npm run sync` 及 JDK 21 下 `:app:assembleDebug :app:lint :app:testDebugUnitTest` 全部通过；真实 HTML 快照单测 `tests=1, skipped=0, failures=0`。最新 APK 为 `android/app/build/outputs/apk/debug/app-debug.apk`（12,317,537 字节，SHA-256 `1B98F1E0E6516C95E011C6A15EA869302DE46B34552B09260C565B87DED29518`），`apksigner verify` 的 v2 调试签名通过，桌面 `sanye_anime-android-2026-09-24-ui-v4-debug.apk` 摘要一致。实际设备仍未连接；安装拦截、Android WebView 播放和正式发行签名不能由截图或构建推导。

来源封面独立采用从 PC 搜索真实结果确认的精确 HTTPS 图片主机白名单（`img.picbf.com`、`snzypic.vip`、`pic.wujinimg.com`、`img.lzzyimg.com` 和 `s4.anilist.co`）；原生页面获取仍仅允许既有来源站点，不会因图片允许列表扩大任意 HTML 请求。`SanyeCatalog.save` 可选 `favorite: true` 在同一 SQLite 事务中保存来源元数据并收藏；不提供时保留已有收藏状态。详情页未保存作品可一键收藏，避免必须先保存再收藏而留下半成品。

更新记录：2026-09-24，v0.15，修复 PC 搜索来源图片域名与 SQLite 封面写入限制不一致，并增加单事务保存收藏；接口契约及拒绝越界域名单测同步。

本轮继续把来源预览从搜索页附属区提升为独立作品详情，首页、搜索、片库和排期进入详情后可返回原入口；详情展示来源封面/简介、当前选集与线路，支持刷新选集、明确保存以及已保存作品的收藏/取消收藏。收藏成功后以前端不可变状态更新响应，随后复查本地库，避免按钮沿用旧值；异步 HLS 加载增加播放代际校验，关闭或切集时废弃旧加载结果。隔离桥接回归覆盖搜索→详情→刷新→播放、片库→详情→收藏→返回及历史原线路失败；这些仍不是 Android 真机播放证据。

更新记录：2026-09-24，v0.14，记录独立详情页与收藏反馈、返回入口及 HLS 异步加载竞争处理；设备验收和 PC 全量功能边界未改变。

安卓首页增加与 PC 色彩、品牌和随包作品一致的推荐横幅，仍由独立 `androidApp.vue` 渲染，并非 PC `App.vue` 全页面移植。设备端保留 PC 默认两条 `yhdmtv.cc` 搜索地址；动态搜索结果的 `/v/<作品>/<线路>` 详情页现被白名单接受，同名结果优先详情页，`/p/<作品>/<线路>/<集数>` 再用于按需选集播放。PC 随包 `yinghuadongman.org.cn` 的无 `.module-play-list` 详情页能识别同作品 `/v/` 选集。对第三方页面只读取公开 HTML、不执行脚本，不随包保存 HTML。

本地于 2026-09-24 对上述来源取得搜索、详情、播放页 HTML 快照；解析回归提供 `SANYE_ANDROID_SOURCE_FIXTURE` 后实际执行（非跳过），确认搜索详情 URL、至少三个同作品选集和播放页 HTTPS 媒体地址。独立 HTTP 探针确认该次 HLS 清单和首个分片返回 200 且允许跨域；站点内容和 CDN 可随时变化，这些证据既不证明手机首帧、拖动或连续播放，也不证明全部 PC 来源。`pnpm typecheck`、`pnpm --filter @sanye/sanye_client build:android`、四项网页隔离测试 4/4、`npm run sync`、JDK 21 下 `:app:assembleDebug :app:lint :app:testDebugUnitTest` 通过，真实 HTML 解析测试 1/1 非跳过。当前调试 APK `android/app/build/outputs/apk/debug/app-debug.apk` 为 19,618,177 字节，SHA-256 `23BEEA33A020982ED9C3EDD160F13D5EB3FA48A1DE20BA926A43B47BAB909E9B`；`apksigner verify` 检查 v2 调试签名通过，`adb devices` 为空。设备、发行签名、安装拦截和完整 PC 功能仍为待环境/待开发。

更新记录：2026-09-24，v0.13，修复 PC 动态搜索详情 URL 选择与 PC 随包来源无包装选集解析，记录真实 HTML/清单/分片的证据边界和安卓首页视觉增量；独立入口与全量 PC 功能缺口保留。

## 2. 运行模型

目前采用 Vue + Capacitor + Java 原生桥接（未来设备能力可使用 Kotlin）。调用链：页面 → 安卓业务适配 → 设备端来源解析或本地数据库 → 播放器。当前本地数据库、直链播放器及限定公开站点的设备端来源解析已接入；真实站点兼容待验证。手机不访问 Windows 或自建业务服务器。

### 2.1 与 PC 客户端对等的真实范围

PC 安装包通过 `sanye_desktop/main.cjs` 启动 `runtime.cjs`，由后者提供网页客户端、本地 Java 21 的 `anime/search/favorite` 服务、PostgreSQL 模板及本机 HTTP 入口。安卓的 `android.ts` 目前只加载 `androidApp.vue`，不会启动这些服务，也不会自动继承 `App.vue`、`router/index.ts` 和 PC 的业务页面。不能因为 APK 包含 Capacitor 就写“已完成 PC 前后端移植”。目标是用户行为对等，安卓数据/服务实现应替代 PC 专用运行时；不把桌面可执行文件塞入手机。

| PC 客户端链路 | 安卓当前代码事实 | 下一完成条件 |
| --- | --- | --- |
| 首页、仓库及作品卡片 | PC 随包 `seed.sql` 已发布目录的离线快照及封面；本地 SQLite 片库、历史、最近保存和收藏 | 快照来源与更新时间明确；继续补完整卡片、筛选、详情和在线更新，不能把旧快照当实时目录 |
| 搜索与详情 | 单站白名单搜索、页面标题/封面/简介及选集样例解析 | PC 同等来源覆盖、取消/超时、实际站点页面验收、无结果与失败分开 |
| 预览、导入与更新 | 用户明确保存、按 URL 去重；现增量保存来源封面/简介 | 完整详情、选集与线路快照事务更新，失败保留旧值 |
| 播放与画质 | WebView MP4/HLS、基本全屏、倍速、按集/线路进度 | 真机首帧、拖动、切集、字幕、清晰度、播放器增强和受限来源兼容 |
| 收藏、历史、个人设置 | 设备端 SQLite v3 本地实现 | 真机重启、进程回收、覆盖升级与数据库失败恢复 |
| 一周排期与更新 | 已解析 PC 随包目录明确的“周几 HH:mm 更新”文本，展示有日期标注的离线排期；不推断集数和实时状态 | 来源在线更新时间证据、持久化快照及刷新失败仍显示旧值与时间 |
| 反馈 | 本地填写，主动复制或通过系统分享交给用户选择的应用 | 真机验证分享面板及取消，站内工单与回执待独立服务 |
| AI、模型配置、账户与其他入口 | 未实现 | 逐项定义设备端数据、用户供应商授权、权限及无服务器降级并实测 |
| 后端运行与分发 | 仅原生 SQLite/来源桥接，无 PC Java/PostgreSQL 对等业务闭包 | 本机独立业务能力逐项替代，完整设备验收与可信发行签名 |

每一行必须完成数据源、交互、失败出口和 Android 设备验收才可写“完成”；固定 HTML、浏览器模拟、静态检查和调试 APK 均不是实际使用证据。当前提供给他人测试的包只覆盖已标明的子集，非完整 PC 客户端。

设备端来源适配实现关键词搜索、详情、线路、集数和临时播放地址解析。迁移时参考现有 `ExternalSearchService`、`MediaImportService` 与 `HttpMediaPageFetcher` 的行为及回归样例，不携带 Spring 运行环境。使用结构化解析器，不执行来源页面脚本或下载任意代码。支持取消、总超时、并发上限与失败分类；来源规则随应用版本维护。

原生 HTTP 可以用于受限来源请求，但不代表 HLS.js 已能播放。须分别验证清单、分片、初始化段、字幕及授权密钥的 CORS、请求头和 Cookie；必要时采用 AndroidX Media3。禁止关闭证书校验、全局放开明文流量或开放任意 URL 桥接代理；跳转逐跳校验域名，拒绝非预期协议和本机/私网目标，不向无关域名转发凭证。

不把可选远程 API 作为默认补救依赖。特殊请求头和页面解析不必然需要服务器，先验证设备端方案；确实只能远端完成的能力记录为未支持，引入服务器必须另行决策。

## 3. 技术方案

| 层 | 首选方案 | 约束 |
| --- | --- | --- |
| 页面 | Vue 3 + TypeScript + Vite | 复用 `sanye_client`，增加 `android` 构建模式 |
| 安卓壳 | Capacitor Android | 使用 Android Studio/Gradle 生成 APK；不改 Windows Electron 配置 |
| 播放 | HTML5 video + HLS.js 或 AndroidX Media3 | A0 按真实来源选定主路径，不默认维护双播放器 |
| 本地数据 | SQLite 插件或窄接口原生桥接 | A0 锁定实现；IndexedDB 仅用于原型，不以 WebView 缓存代替数据库 |
| 普通设置 | Capacitor Preferences | 仅非敏感选项，不提供加密保证 |
| 敏感数据 | 如需要，使用 Android Keystore 支持的加密存储 | 不在源码、日志、APK 资源中放置凭证 |
| 网络 | 设备端 HTTP/解析与播放器请求层 | 不依赖网关；请求有界、可取消，日志不保留敏感播放 URL |

### 3.1 工程与工具链

已新增 `sanye_android/` 作为 `sanye_client` 的原生交付容器，不增加第四套核心业务工程；其下 `android/` 为框架生成目录。前端适配计划位于 `sanye_client/src/platform/android/`，已独立输出 `dist-android`，尚需在设备上验证本地加载页面、深层路由与返回。按实际复用需求提取接口，不复制整套前端，也不把安卓判断塞进 `desktopMode`。

内部产品标识保持 `sanye_anime`，安卓面向用户的显示名称为“三叶动漫”；原生 `applicationId` 为 `com.sanye.sanye_anime`，交付容器包名为 `@sanye/sanye_android`。上述目录与标识已创建，设备运行尚未验证。

最低系统建议 Android 10（API 29），布局从 360 CSS px 验证；A0 结合目标手机与插件确定支持范围。沿用仓库 Node.js 26.5.0、pnpm 10.15.0；Android Studio、SDK、Capacitor、AGP、Gradle 与 JDK 在 A0 验证兼容组合并锁定。仓库 Java 21 基线不能替代 AGP 兼容检查，如需独立 JDK，只配置安卓构建，不改全局环境。

### 3.2 数据与生命周期

保存目录、来源映射、收藏、集数进度和设置，以来源标识、作品标识、集数标识关联数据，线路单独存储，不能只用片名或显示集号去重。播放地址过期后重新解析，不把短期令牌作为永久数据。具体字段与迁移在实施前登记到[数据库设计](./database-design.md)，桥接方法与错误语义登记到[接口契约](./api-contract.md)，不另建重复事实源。

迁移使用事务并先备份，失败保留原库并停止写入，禁止自动删库重建。进度节流落盘，在暂停、切集、进入后台时补写；系统杀进程后恢复最近成功提交值。处理旋转、音频焦点、耳机断开和后台恢复，防止双播放器及重复监听。文件导入采用系统选择器，不要求全盘权限；媒体缓存与个人数据分开清理。

## 4. 分阶段任务

### 4.0 Windows 能力复用矩阵

| 安卓板块 | 可直接复用 | 需要重写/适配 | 完成证据 |
| --- | --- | --- | --- |
| 页面与路由 | Vue 页面结构、路由命名、状态文案和移动端 CSS | 安卓壳生命周期、返回键、深层链接、权限提示 | 页面构建、旋转/返回真机记录 |
| 搜索 | 关键词规范化、别名展开、标题去重、类型筛选规则 | 服务端 `ExternalSearchService` 改为设备端请求；取消、超时、并发和短缓存 | 固定 HTML 样例 + 真实来源搜索；旧请求取消、失败不缓存 |
| 预览 | `AnimeUrlImportService` 的预览零写入规则、元数据字段和错误分类 | 白名单请求、受限跳转、响应大小限制和 HTML 结构化解析 | 预览后本地库无新增；超时/跳转/超限拒绝 |
| 导入 | 现有来源 URL、作品、集数、线路的数据语义；完整解析后整体替换 | 管理端身份头和服务端写库不能搬运；改为用户显式保存、本地事务和稳定 ID | 重复导入更新同一记录；解析失败保留旧快照 |
| 播放 | 选集、线路排序、清晰度和进度语义；HLS/iframe 分类 | WebView CORS、Cookie、请求头、横屏、后台和原生 Media3 适配；iframe 不默认继承全部能力 | 代表作品首帧/30 秒/拖动/切集/后台恢复，记录每条线路实际能力 |
| 收藏与历史 | 现有页面行为、进度更新时机和展示规则 | PostgreSQL/JDBC 改为 SQLite；迁移、事务、清理边界 | 重启/杀进程/升级后数据保留，集数线路不串 |
| 设置与账号 | 设置项及未登录降级文案 | CAS、网关会话和服务间令牌不进入安卓首版；敏感值需 Keystore | 无服务器启动；敏感信息不出现在日志/APK |
| Windows 桌面能力 | 仅复用媒体交互和回归样例 | Java、PostgreSQL、Electron 主进程、托盘和本地服务完全排除 | APK 包内无桌面运行时，进程清单与依赖检查 |

复用以“行为契约”和纯前端代码为主，不复制 Spring 网关、集中缓存、服务间身份或 PostgreSQL 实现。现有 Windows 测试可转为固定样例和契约回归，但不替代安卓设备证据。

### A0 方案验证

- 在 `sanye_android/android/` 建立工程与 debug 构建，锁定工具链及插件。
- 在至少一台 Android 10+ 真机验证 WebView、返回键、文件选择和 HLS 播放。
- 用受控 HLS/MP4 及实际来源验证搜索到播放，包含多线路、重定向、过期地址和异常清单，不虚构已有来源数量。
- 输出设备矩阵、解析样例、网络证据、主播放器选择与不可支持原因；缺少真机或来源条件标记 `待环境`。套壳成功不代表方案成立。

验收重点：用一条直接 `.m3u8` 和一条 iframe 样例区分 WebView 与 Media3 主路径；验证清单、分片、字幕、请求头/Cookie、首帧、3 秒播放、切后台恢复和失败重试。

### A1 本地数据与基础页面

- 实现 SQLite 存储、迁移与设备端业务适配。
- 迁移外部搜索、详情及线路解析，替换安卓对 `/search/external`、`/anime/external-preview`、`/anime/import-url` 的依赖；排查首页、排期、收藏及认证的其余服务端调用。
- 接入内置目录和用户导入数据，覆盖空数据、损坏数据、迁移失败和清除数据。
- 完成首页、仓库、搜索、详情和播放页面的安卓布局适配。

导入链路为：搜索结果 → 详情预览（不写目录）→ 用户点击保存 → 本地事务写入作品/集数/线路 → 本地详情。直接观看是另一条分支：预览成功即可播放，不强制先导入。开始观看后可记录最小历史快照，不能因此自动加入片库；用户收藏临时作品时原子保存必要作品信息与收藏关系。解析失败不得写入半成品，新快照完整解析成功前保留旧快照。

### A2 播放体验

- 实现 HLS/MP4 播放、清晰度切换、选集、进度保存、全屏、系统返回和后台暂停。
- 按产品草案先默认关闭 Anime4K、实时补帧和 FFmpeg 插帧，有性能与功耗证据后评估实验入口。
- 对不支持的媒体类型、网络超时、证书错误和源失效提供可操作错误提示。

回归必须覆盖当前线路 ID 优先、集数与备用线路不混淆、电影语言线路不串到相邻集、过期地址重新解析，以及播放失败后回到详情仍可重试。

### A3 发布候选

- 生成 debug APK 与独立安卓签名的 release APK；配置递增 `versionCode`、展示版本、应用标识和图标。
- 执行类型检查、前端构建、安卓 Gradle 构建、真机冒烟和安装升级测试。
- 记录 APK SHA-256、证书摘要、构建环境、设备矩阵及限制。密钥在仓库外备份，升级保持签名身份；执行 `apksigner verify --verbose --print-certs` 和同签名覆盖安装。debug 签名不能替代正式交付身份；上架 AAB 与发布另行授权。

顺序为 A0 → A1 → A2 → A3，当前全部未实施。本文为工作分解，实际执行状态与证据后续登记[开发任务清单](./development-tasks.md)，不建立第二套状态台账。工期在 A0 确定来源迁移量和播放器路径后估算。

### 4.1 板块顺序与交付物

以下 `AND-Mxx` 是本文的计划定位编号，不代表代码任务已完成；产品编号 `AND-xx` 仍以需求草案为准。

| 编号 | 板块 | 前置依赖 | 交付物与阶段 |
| --- | --- | --- | --- |
| AND-M01 | 工程、启动与导航 | 无 | A0 原生壳与最小播放原型；A1 完整本地启动、路由与恢复 |
| AND-M02 | 本地数据与身份映射 | M01 最小工程 | A1 数据库、迁移、统一读写接口及数据失败恢复 |
| AND-M03 | 来源请求与解析 | M01 最小工程 | A0 来源可行性证据；A1 完整来源适配与规则样例 |
| AND-M04 | 搜索 | M02、M03 | A1 本地/外部搜索、取消与分页、直接观看入口 |
| AND-M05 | 预览、详情与导入 | M02、M03 | A1 只读预览、事务导入、线路与季度映射 |
| AND-M06 | 播放与生命周期 | A0 主播放器选型、M05 | A2 播放会话、切集/切线、后台恢复、错误处理 |
| AND-M07 | 首页与番剧仓库 | M02、M05 | A1 本地聚合、筛选分页、导入后的跨页刷新 |
| AND-M08 | 收藏、历史与继续观看 | M02、M05、M06 事件契约 | A1 收藏；A2 实际播放历史、进度持久化及恢复 |
| AND-M09 | 排期与更新 | M02、M03 元数据能力 | A2 有来源的周排期与刷新；来源缺少时间信息时保持空/未知 |
| AND-M10 | 设置、缓存与诊断 | M01、M02、M06 | A2 设置持久化、资源限额、清理和脱敏诊断 |
| AND-M11 | 扩展入口与能力开关 | M01 路由和能力声明 | A1 管理未适配入口；增强/AI/下载等另设后续技术门禁 |
| AND-M12 | 测试、打包与升级 | 纳入本次交付的 M01–M11 | A3 签名候选、升级保留数据和独立运行报告 |

M02 与 M03 可以在接口约定后并行；M07 不应等待所有来源适配完成，但只能使用真实本地数据或明确标注的测试样例。M06 与 M08 必须先约定播放事件和进度归属，避免分别实现两套历史。

### 4.2 AND-M01：工程、启动与导航

- **参考**：[路由](../sanye_client/src/router/index.ts)、[应用壳](../sanye_client/src/App.vue)、[构建配置](../sanye_client/vite.config.ts)。复用页面路由名称与可适配布局，安卓另设启动入口、构建输出和能力声明。
- **开发顺序**：锁定工具链 → 加载本地前端 → 初始化存储 → 注入设备能力 → 恢复路由。存储未就绪前不挂载依赖数据库的业务页面；异常显示可重试状态，禁止循环启动。
- **平台接线**：应用启动时选择一次安卓业务实现；页面不直接判断 Windows/Android 后拼 HTTP 地址。小屏导航适配手势区、状态栏、软键盘和横竖屏；顶部返回与系统返回走同一栈，首页返回遵循 Android 行为，不借用 Windows 托盘机制。
- **失败与验证**：覆盖首次启动、升级启动、外部链接进入、系统杀进程后重开、初始化失败、无网络。来源 URL 只作为经校验的数据，不允许加载带原生桥接权限的任意远端页面；普通外链交给系统浏览器或无桥接隔离页面。

### 4.3 AND-M02：本地数据与身份映射

- **参考**：[数据类型](../sanye_client/src/api/types.ts)、[收藏接口](../sanye_client/src/api/favorite.ts)、[播放器缓存](../sanye_client/src/video/playerCache.ts)。复用字段含义，不照搬 PostgreSQL 表、服务端用户身份或 `localStorage` 临时缓存的保留策略。
- **开发顺序**：定义本地作品身份 → 来源映射 → 集数与线路快照 → 收藏/历史 → 迁移。Windows 页面中的固定作品 ID 和 `/admin-profile` 路径须通过安卓数据映射或资源解析替换，不能直接当手机本地记录使用。
- **一致性**：目录保存和线路替换在事务内完成；同一来源作品重复导入更新原记录，标题相同但来源不同不自动合并。同一数据库为首页、仓库、详情和“我的”的事实源，写入提交后再通知页面刷新。
- **恢复与验证**：迁移前备份并检查磁盘空间；迁移失败、存储已满、写入中断时保留旧版本，不能以清库恢复掩盖错误。验证升级前后收藏/进度、重复导入、并发收藏和无效备份拒绝。数据库字段、桥接签名与版本在实施前写入既有权威文档。

### 4.4 AND-M03：来源请求与解析

- **参考**：Windows 的 `ExternalSearchService`、`AnimeUrlImportService`、`MediaImportService`、`HttpMediaPageFetcher`。详细文件与测试索引见第 5.1 节。
- **开发顺序**：来源清单与能力声明 → URL 规范化/受限跳转 → 搜索解析 → 详情元数据 → 集数/线路 → 临时播放地址。来源声明是否支持搜索、排期、直接媒体或 iframe，缺失能力有明确返回状态。
- **迁移规则**：参考当前关键词别名、去重、部分成功、请求合并和短缓存行为；响应体与总时间有上限，跳转逐跳校验。将 `player_aaaa`、`temLineList` 等现有解析规则转换为可测试的设备端实现，不用 `eval` 执行页面代码。
- **重点回归**：保留“当前线路 ID 优先”“电影语言线路不能误当历史集数”“相邻集不能变成本集备用线路”的 Windows 回归样例。页面完整解析且验证成功才生成新快照；过期地址按稳定来源身份刷新，不按旧签名 URL 去重。
- **失败恢复**：区分来源不支持、网络不可达、限流、解析结构变化和没有可播放线路。自动重试有界且仅用于可恢复读取，尊重来源限流；失败不覆盖缓存为假空结果，不触发无限切源。媒体 CDN 域名规则与详情页来源规则分开验证。

### 4.5 AND-M04：搜索

- **参考**：[搜索页面](../sanye_client/src/views/searchView.vue)、[搜索 API](../sanye_client/src/api/search.ts)。沿用输入规范化、类型筛选、优先结果与完整结果分步展示、取消过期请求；把服务端调用换成设备端能力。
- **开发顺序**：SQLite 本地关键词查询 → 外部来源搜索 → 合并展示与来源标记 → 分页 → 详情/直接观看导航。结果身份使用来源作品键，不以片名简单跨来源去重；季度聚合采用元数据，不能沿用特定作品的固定服务端 ID。
- **并发与状态**：每次搜索递增请求代次，切词/筛选/离页取消旧请求；原生桥接支持取消，无法立刻终止时也必须丢弃旧代次结果。同词请求合并、成功短缓存、容量有上限；多来源部分失败时展示已成功结果和失败状态。
- **验收**：输入法中文组合输入、快速切词、旧请求晚到、空输入、空结果、断网、部分来源失败、翻页后返回位置。安卓不沿用 Web 端演示数据回退，网络失败不能被样例目录遮盖；本地搜索在断网下仍可用。

### 4.6 AND-M05：预览、详情与导入

- **参考**：[详情页](../sanye_client/src/views/animeDetailView.vue)、[番剧 API](../sanye_client/src/api/anime.ts)。复用详情布局、请求取消、季度/集数选择和错误展示；临时预览与已保存作品区分身份。
- **两条分支**：直接观看只解析并创建临时会话，不自动入库；显式保存把完整作品与剧集快照一次提交。临时作品被收藏时只保存必要本地元数据和来源映射，不复制所有媒体内容。
- **更新策略**：重复导入保持本地作品 ID 和用户收藏/进度；更新剧集按稳定来源集数标识匹配。无法确定旧新集数对应时保留旧历史并标记不可恢复，不凭列表位置或相同集号绑定进度。
- **失败与验证**：无集数、仅 iframe、重复点击导入、离页后请求返回、解析一半失败、保存失败均可恢复；取消/失败不产生半套目录。返回搜索保留关键词和位置，保存后首页、仓库和详情看到同一条记录。

### 4.7 AND-M06：播放器与手机生命周期

- **参考**：[详情播放器](../sanye_client/src/views/animeDetailView.vue)、[拖动控制](../sanye_client/src/video/seekControl.ts)、[缓存与进度](../sanye_client/src/video/playerCache.ts)、[HLS 分片缓存](../sanye_client/src/video/hlsFragmentCache.ts)。只共享纯逻辑与事件含义；Media3 路径不能假设 ArtPlayer 控件可直接复用。
- **会话契约**：准备 → 就绪 → 播放/暂停 → 缓冲 → 结束/失败 → 释放。使用会话代次约束异步解析、播放器事件和进度写入，切集先保存旧进度并释放旧实例，新会话就绪后再恢复对应进度。
- **开发顺序**：基础 HLS/MP4 → 真实清晰度/线路/集数 → 拖动与恢复 → 全屏/旋转 → 音频焦点与后台暂停 → 释放与故障恢复。切画质尽量保留当前会话；切线路需核对同一集与时长，再决定是否继承进度，不能跨剪辑版本盲目恢复。
- **iframe 边界**：嵌入页不能使用应用原生桥接，非受信导航转系统浏览器；跨域播放器若没有可信事件协议，则暂停、进度、清晰度和画质增强不可假定可控。A0 验证可控播放方式；无法满足后台停止要求时离开前销毁嵌入实例，并明确该线路无法精确续播，不上报伪造播放事件。
- **验证**：播放推进和解码尺寸、拖动命中、连续切集不串音、切后台不继续隐性播放、耳机断开、来电/音频焦点、旋转、网络切换、结束后重播。增强功能另做性能门禁，菜单目标帧率不能当真实屏幕帧率证据。

### 4.8 AND-M07：首页与番剧仓库

- **参考**：[首页](../sanye_client/src/views/homeView.vue)、[首页聚合](../sanye_client/src/composables/useHomeFeed.ts)、[番剧仓库](../sanye_client/src/views/animeRepositoryView.vue)。沿用卡片、分类筛选、分页和收藏反馈，数据改为 SQLite 查询与设备来源刷新。
- **首页**：近期导入、已有目录和继续观看使用本地事实；静态推荐若保留须解析到实际可用条目，不携带 Windows 固定 ID、旧“已验证集数”或失效封面路径。没有可信热度来源时不把演示热度当真实统计。
- **仓库**：分页/筛选/排序由同一查询返回列表和总数；导入成功只刷新受影响查询，防止重复条目和回到空白页。封面失败用占位资源，封面下载不得阻塞文字与播放入口。
- **验证**：首次空库、只有本地库、来源离线、导入后刷新、筛选无结果、最后一页变动、收藏提交失败。页面显示的收藏状态与“我的”一致，不维护各自独立数组作为持久事实。

### 4.9 AND-M08：收藏、历史与继续观看

- **参考**：[我的页面](../sanye_client/src/views/mineView.vue)、[收藏/历史接口](../sanye_client/src/api/favorite.ts)、[进度缓存](../sanye_client/src/video/playerCache.ts)。现有历史接口以作品访问为主，具体秒数存于播放器缓存；安卓需整合为可恢复的本地观看记录，不能直接声称已有完整能力。
- **开发顺序**：幂等收藏读写 → 收藏分页 → 播放事件记录 → 秒数与集数保存 → 最近观看排序 → 从历史恢复。临时作品历史保留最小来源快照，不自动加入番剧仓库；已保存作品复用本地身份。
- **事件边界**：建议在真实播放推进后登记观看，预览失败不算观看。进度包括作品、集数、线路/版本及更新时间；近结尾和已看完有独立规则，不在每次 `timeupdate` 无节制写库。删除历史不删除收藏，取消收藏不清除进度。
- **失败与验证**：双击收藏、写入失败回滚、离页返回、杀进程、存储满、临时 URL 过期后重解析、已删除来源恢复失败。跨页面状态以提交后通知更新，不因乐观 UI 显示成功就判定保存成功。

### 4.10 AND-M09：排期与更新

- **参考**：[排期页](../sanye_client/src/views/scheduleView.vue)、[周排期接口](../sanye_client/src/api/schedule.ts)。复用星期切换和列表布局；现有失败回退包含本地示例日期，提醒只是在页面内切换数组，不能当手机系统通知已实现。
- **开发顺序**：明确来源时间字段与时区 → 本地周排期查询 → 手动刷新 → 关联本地作品和详情。来源没有播出时间时返回未知/空状态，不按静态样例编造更新日期。断网可以保留最近有效排期并标明更新时间。
- **可选通知**：如后续纳入通知，另做权限申请、拒绝降级、调度去重、取消、重启和时区改变测试；无服务器不能承诺实时推送，系统后台调度也不能承诺精确到秒。首版的关注标记不能写成系统通知能力。
- **验证**：跨周与时区、已完结作品、刷新失败、空排期、同作品重复记录、点击后的身份映射。未适配来源时说明能力限制，不阻断其他板块。

### 4.11 AND-M10：设置、缓存与诊断

- **参考**：现有播放器设置、`playerCache.ts` 和 `hlsFragmentCache.ts` 的有界缓存思路。将应用偏好、个人数据、元数据缓存、封面与媒体缓存分开管理；参数上限按 A0/A2 实测确定。
- **开发顺序**：设置读写 → 播放器能力反馈 → 缓存大小统计 → 清理 → 脱敏诊断。清理前确认作用域，正在播放的资源协调释放；清理媒体缓存保留 SQLite 个人数据，恢复默认设置不等于清库。
- **诊断**：记录应用/系统/WebView/播放器版本、来源标识、错误阶段和耗时；不记录完整签名地址、Cookie 或凭证。复制或导出日志由用户显式触发，不自动上传。
- **恢复与验证**：磁盘不足、清理取消、文件被占用、偏好损坏、插件暂不可用、敏感地址脱敏。备份恢复若后续纳入，采用带版本清单、结构校验和事务恢复，不依赖 Windows PostgreSQL 备份。

### 4.12 AND-M11：扩展板块与能力开关

对所有导航、深层路由、推荐按钮和“我的”入口做能力审计，不只隐藏菜单。AI、模型配置、导入申请、反馈上传、官网下载安装、桌宠、管理员功能逐项标记本地适配、外链或暂未提供，安卓请求失败不能跳 CAS 登录。

| 扩展板块 | 可以参考的现有能力 | 后续开发门槛 |
| --- | --- | --- |
| AI 与模型设置 | `aiView.vue`、`modelConfigView.vue`、流式响应 UI | 如纳入，设备直接调用用户配置供应商或本地模型，验证密钥存储、额度失败、取消和设备资源；不预置共享密钥 |
| 画质增强与补帧 | `anime4kRuntime.ts`、`frameEnhancer.ts`、`realtimeInterpolation.ts` | 先验证实际播放器能获取帧，再验证耗电、温度、丢帧及原画回退；Media3 不直接复用 WebGL 管线 |
| 离线下载 | 分片缓存、清单解析和错误处理样例 | 缓存不等于下载；需独立任务持久化、空间预算、分片完整性、权限、续传与本地播放验收 |
| 画中画与后台播放 | 播放会话和进度事件 | 必须另行定义与首版后台暂停的关系，验证媒体会话、通知权限与音频焦点 |
| 反馈与关于 | `androidFeedback.vue`、`officialLegalView.vue` | 本地表单提供用户主动分享与复制；诊断保持独立；关于页显示真实版本与第三方许可 |

上述为后续入口与技术门槛，不把尚未确认的功能删减写成已定范围，也不阻塞已确认的基础独立运行。

### 4.13 AND-M12：测试、构建与升级

- **复用方式**：参考 Windows 的定向回归、构建清单和包内资源检查，不携带 Electron 签名、PostgreSQL 模板或 Windows 安装脚本。测试代码中的桌面本地服务、Cookie 和浏览器假设需替换为 Android 环境。
- **开发顺序**：解析/数据库单测 → 页面适配测试 → 原生桥接与播放器仪器测试 → 真机业务链路 → release 签名包升级。A0 的一条来源探针优先于大规模 UI 搬运，避免所有页面接完才发现来源不能播放。
- **发布恢复**：保持签名与应用 ID，递增版本号，备份测试旧数据后覆盖安装；迁移失败保留原数据。Android 旧 APK 降版本安装与数据库逆迁移不保证可行，回滚优先制作更高 `versionCode` 的修复候选，不建议通过卸载丢失数据来回滚。
- **交付记录**：包含未提交工作区差异或提交标识、前端输出摘要、依赖版本、签名摘要、安装包摘要、设备矩阵、业务结果与未执行项。发布与上架继续单独授权。

### 4.14 端到端链路与失败出口

| 链路 | 必须贯通的步骤 | 失败出口与数据约束 | 涉及板块 |
| --- | --- | --- | --- |
| 冷启动 | 本地资源 → 存储检查/迁移 → 能力注入 → 首页查询 | 初始化失败可重试，网络异常不阻止浏览本地数据 | M01、M02、M07 |
| 在线直接看 | 关键词 → 来源搜索 → 只读预览 → 集数/线路 → 播放 → 历史快照 | 请求可取消，失败保留搜索位置；不强制导入，不伪造观看历史 | M03–M06、M08 |
| 保存到本机 | 地址或搜索结果 → 预览 → 显式保存 → 事务提交 → 仓库/详情刷新 | 重复保存更新同一记录，失败不污染旧目录 | M02–M05、M07 |
| 收藏闭环 | 首页/仓库/详情 → 本地收藏事务 → 我的分页 → 详情 | 写入失败回滚按钮；跨页显示一致，临时作品先保存最小元数据 | M02、M05、M07、M08 |
| 继续观看 | 播放推进 → 保存进度 → 暂停/重开 → 历史 → 刷新临时地址 → 同集恢复 | 来源不可用保留记录；跨集、跨剪辑版本不错误续播 | M03、M05、M06、M08 |
| 来源更新 | 手动刷新 → 新快照校验 → 本地合并 → 详情/排期更新 | 获取失败保留上次有效数据及更新时间，不丢收藏与进度 | M02、M03、M05、M09 |
| 缓存清理 | 设置统计 → 选择缓存类别 → 停用对应资源 → 清理 → 重载 | 用户数据保持；不以缓存清理掩盖数据库损坏 | M02、M06、M10 |
| 安装升级 | 校验签名 → 同身份覆盖安装 → 数据迁移 → 冷启动 → 收藏与续播验证 | 错签名拒绝升级；迁移失败保留数据并提供修复路径 | M01、M02、M08、M12 |

链路验收以用户操作和落盘状态共同判断，不能只看请求成功、按钮变色或播放器容器出现。

## 5. 验收标准

产品验收见[需求草案](../product/android-requirements.md)，工程完成还需以下证据：

- `pnpm --filter @sanye/sanye_client typecheck` 与 `pnpm --filter @sanye/sanye_client build` 通过。
- 前端进入更高环境前执行根目录 `pnpm typecheck` 与 `pnpm build`，另外执行安卓专用前端构建；普通网页构建不替代安卓构建。共享代码影响 Windows 时补充对应桌面回归。
- 在 `sanye_android/android/` 执行 `./gradlew.bat assembleDebug`、`./gradlew.bat lint`、`./gradlew.bat testDebugUnitTest`；候选另执行 `./gradlew.bat assembleRelease`。工程已建立，构建与静态检查结果须另附实际命令证据。
- 两台不同厂商真机安装运行，覆盖选定最低系统与较新系统/WebView；模拟器不代替解码、触控与功耗验证。
- 代表作品至少 3 个：搜索/目录进入详情、选集、首帧、连续播放 30 秒、拖动、全屏和返回均通过。
- 30 秒仅为冒烟，增加至少一段 30 分钟持续播放、切集与后台恢复，记录温度、内存和丢帧；不据此承诺所有设备性能。
- 电脑关闭、未配置远端业务 API 时完成上述流程，检查不存在隐性 Windows/网关请求。
- 固定样例验证分页、重复集数、多线路、超时和异常；数据库验证迁移失败恢复、重复导入、强制结束后的持久化；样例测试与真实外网证据分开记录。
- 断网、源失效、无权限文件、空目录和应用重启场景有截图或自动化日志。
- 明确区分“本地代码通过”“安卓模拟器通过”“真实设备通过”和“外部播放源待环境”；任何一项没有证据都不能写成整体完成。

### 5.1 Windows 源码与回归迁移索引

| 行为 | 当前实现依据 | 可迁移的回归样例 |
| --- | --- | --- |
| 搜索规范化、别名、请求合并与错误分类 | [ExternalSearchService](../sanye_server/sanye-server-search/src/main/java/com/sanye/anime/sanye_search/ExternalSearchService.java) | [搜索服务测试](../sanye_server/sanye-server-search/src/test/java/com/sanye/anime/sanye_search/ExternalSearchServiceTest.java)、[搜索导航](../e2e/search-navigation.test.cjs)、[搜索延迟](../e2e/search-latency.test.cjs) |
| 预览无写入、导入与来源定位 | [AnimeUrlImportService](../sanye_server/sanye-server-anime/src/main/java/com/sanye/anime/sanye_anime/AnimeUrlImportService.java) | [预览与导入测试](../sanye_server/sanye-server-anime/src/test/java/com/sanye/anime/sanye_anime/AnimeUrlImportServiceTest.java)、[导入观看](../e2e/import-watch.test.cjs) |
| 集数、当前线路与备用线路解析 | [MediaImportService](../sanye_server/sanye-server-anime/src/main/java/com/sanye/anime/sanye_anime/media/MediaImportService.java) | [媒体解析测试](../sanye_server/sanye-server-anime/src/test/java/com/sanye/anime/sanye_anime/media/MediaImportServiceTest.java)、[季度顺序](../e2e/e2e-season-order.mjs) |
| 总时限、响应大小及受限跳转 | [HttpMediaPageFetcher](../sanye_server/sanye-server-anime/src/main/java/com/sanye/anime/sanye_anime/media/HttpMediaPageFetcher.java) | [读取器测试](../sanye_server/sanye-server-anime/src/test/java/com/sanye/anime/sanye_anime/media/HttpMediaPageFetcherTest.java) |
| 拖动、播放与增强边界 | [播放器进度](../sanye_client/src/video/playerCache.ts)、[拖动控制](../sanye_client/src/video/seekControl.ts) | [拖动测试](../e2e/seek-performance.test.cjs)、[播放质量测试](../e2e/player-quality.test.cjs) |
| 完整搜索到播放证据结构 | [桌面外部播放验证](../sanye_desktop/verify-external-playback.cjs) | 安卓重写执行环境；记录解析结果、首帧、实际时间推进及网络失败，不能沿用桌面测试成功结论 |

本轮仅阅读这些源文件或其调用关系，不声称重新运行以上测试。将样例移植为安卓测试时保留原始异常触发条件，断言用户行为和持久化结果，不仅比较两端函数返回值。

## 6. 风险与决策门

- **播放源风险**：先验证设备端请求、解析与原生播放器。确实需要远端的能力保持未支持，不私自改变无自建服务器边界。
- **性能风险**：不同 SoC 对高码率 HLS、4K、WebGL 和补帧支持差异较大；首版以稳定播放优先，增强功能必须可关闭并有降级。
- **存储风险**：本地数据库升级和媒体缓存可能占用大量空间；首版不默认永久缓存视频，提供清理入口。
- **发布风险**：release 签名、商店审核和版权材料属于 `待环境`，不由本地构建成功推导。

## 7. 本轮证据与更新记录

本轮仅源码核对与文档编写。检查命令为仓库根目录 `pnpm docs:check`，不能作为安卓构建或真机证据。后续报告登记代码版本、工具链、设备/系统/WebView、来源、日志位置、通过/失败/未执行和恢复办法。

更新记录：2026-09-17，v0.1，建立独立运行技术草案、设备端搜索解析迁移、数据与生命周期、构建签名及阶段验收；功能范围由产品草案承载。依据本轮用户要求与上述源码，尚无安卓实现或运行验收。

更新记录：2026-09-17，v0.2，按用户要求对照 Windows 实现补充复用矩阵、12 个板块的开发步骤/依赖/失败恢复、8 条端到端链路及源码回归索引。纠正直接观看无需先导入、iframe 控制能力不能默认等同原生视频、访问历史与精确进度需分别适配等边界。检查为 `pnpm docs:check` 与本轮文档差异检查；仍为草案，未执行安卓构建或真机测试。

更新记录：2026-09-24，v0.3，依据用户确认以 PC 版作为安卓功能和交互参考，生成 `sanye_android/` 独立原生工程；前端安卓构建、相对资源路径和哈希路由已落地。本机使用 JDK 21、Android SDK 36、Gradle 8.14.3 执行 `assembleDebug lint testDebugUnitTest` 成功，APK 为 `android/app/build/outputs/apk/debug/app-debug.apk`（10,617,579 字节，SHA-256 `DAA22CE23E09C0E7DD1B582A55AEDE1106B504FADAEDD55FA9E75A7407744C93`）；`aapt dump badging` 验证应用标识、最低 API 29、目标 API 36，`apksigner verify` 验证调试签名，`adb devices` 为空。网关脱离、来源播放、发行签名与安装拦截待环境，不以 APK 构建推导通过。

更新记录：2026-09-24，v0.4，安卓入口从原网页壳改为真实空库与用户明确保存的本地媒体清单，原生 `SanyeCatalog` 使用 SQLite URL 唯一约束、事务保存和收藏持久化，拒绝可能带临时令牌的查询参数；关闭系统自动云备份并排除设备迁移中的应用数据；字段及方法分别登记在[数据库设计](./database-design.md)与[接口契约](./api-contract.md)。`pnpm typecheck`、`pnpm build`、`build:android`、`npm run sync` 和 JDK 21 下 `assembleDebug lint testDebugUnitTest` 通过，地址校验单测 1/1，`lint` 为 0 错误、16 条警告；APK 10,615,251 字节，SHA-256 `6120AD1C97778B45576878B15C0A8146086DB4F84FDFF158D6992FE3FD38CAAD`。SQLite 真机写入、外部搜索与播放均未验证或实现，不能据此承诺完整版。

更新记录：2026-09-24，v0.5，按全部功能目标继续实现直接观看与按源能力受限的 MP4/HLS 前端播放、播放后历史、设置、缓存清理、主动诊断和返回键；原生 SQLite v1→v2 增量迁移，不修改旧片库。本地仓库补标题筛选和 20 条一页的分页，空库与筛选无结果区分。本机 `pnpm typecheck`、`pnpm build`、安卓前端构建、`npm run sync`、JDK 21 下 `assembleDebug lint testDebugUnitTest` 通过；原生地址/进度/设置/标签单测 4/4，前端地址分类及隔离桥接浏览器检查 2/2；`lint` 0 错误、16 条警告。最终调试 APK 10,615,473 字节，SHA-256 `718ABD9E14FB1AB0ACB0D7484E1002E23526C3A624ED4733479E2845AEDC2DD2`；`apksigner verify` 通过，`aapt dump badging` 显示 `com.sanye.sanye_anime`、API 29/36，`adb devices` 为空。隔离桥接浏览器检查空库、保存、收藏、设置、直接播放弹层及分页，关闭前未推进媒体时间不生成历史；真机 SQLite 与真实来源播放待环境。PC 既有外部搜索目标本机 HEAD 请求 12 秒超时，来源解析不据此推定可用。

更新记录：2026-09-24，v0.6，按 PC `ExternalSearchService` 默认来源地址、详情 URL 与标题去重规则，以及 `MediaImportService` 的 `player_aaaa` 公开播放器配置，实现固定白名单设备端只读搜索/当前页预览；搜索页面大小限制 2 MiB、连接/读取 3 秒、总期限 15 秒、至多三次受控重定向，失败留在页面并允许重试。隔离浏览器检验搜索→只读预览→显式保存，原生固定 HTML 样例检验搜索、当前页直链及越界地址拒绝。PC 现有站点本机访问超时，真机搜索到播放和完整选集/多线路仍待环境或后续实现，不由样例推定。

验证补记：2026-09-24，修复最低 API 29 下编码和字节流转换的兼容调用后，`pnpm typecheck`、`pnpm build`、`pnpm --filter @sanye/sanye_client build:android`、`node --test e2e/android-ui.test.cjs e2e/android-media-source.test.cjs`（2/2）、`npm run sync`、JDK 21 下 `assembleDebug lint testDebugUnitTest` 和 `pnpm docs:check`（1488 项）均通过。调试 APK 19,381,358 字节，SHA-256 `FC79F3017D2D2AB96D78DE0CD91F8C3279379BB6F25AF27580CCE58F0A37AD34`；`apksigner verify` 验证 v2 调试签名，`aapt dump badging` 确认 `com.sanye.sanye_anime`、最低 API 29、目标 API 36。`adb devices` 没有连接设备；这些结果不代表真机安装、系统策略放行或真实来源播放已通过。

更新记录：2026-09-24，v0.7，已保存的来源页现可从片库重新预览并进入播放；历史中来源页记录续播前重新解析同一选集，避免依赖旧临时媒体地址。隔离桥接测试覆盖片库重新预览并播放；`pnpm typecheck`、安卓前端构建、`npm run sync`、`assembleDebug lint testDebugUnitTest`、`pnpm docs:check` 均通过。更新后调试 APK 19,381,358 字节，SHA-256 `B3DECB9A759346CA3CCC7EFE0D77C4893D8E27AE6B57939A36949D551D50BD32`；设备列表为空。完整多线路和选集、真实站点解析、真机升级安装以及可信发行签名均未通过验收；当前调试包不可标注为面向他人的正式发行版。

更新记录：2026-09-24，v0.8，继续按 PC 媒体来源规则解析同作品列表与公开 `temLineList`，只允许白名单选集页和 HTTPS HLS 媒体，用户选集后按需重新解析；按集数命名的线路不误作备用线路。相关固定样例和隔离桥接测试新增覆盖，实际打包摘要以本轮最终验证补记为准。站点真实页面兼容、完整功能范围与目标设备安装仍待环境，不把样例通过写成完整交付。

验证补记：2026-09-24，`pnpm typecheck`、安卓前端构建、两项隔离前端测试、`npm run sync`、`assembleDebug lint testDebugUnitTest`、`pnpm docs:check` 均通过；修复最低 API 29 不支持 `Stream.toList()` 的静态检查失败后重新执行完整原生门禁。最新调试 APK 19,617,762 字节，SHA-256 `EEE1CA884C09908AED20789F76E65CDF800D1F136137253C7B594C6A0589F8F0`，`apksigner verify` 验证 v2 签名；`adb devices` 无设备。该证据仍不包含目标设备安装及真实站点播放。

更新记录：2026-09-24，v0.9，历史续播按稳定来源页、选集 ID 和线路 ID 重新解析：选集列表仅提供待解析项时按需读取对应页，原线路失效时保留历史并向用户展示错误，不自动切换；直链历史也保留原线路标识。来源预览刷新失败保留最后有效预览，进入历史和首页时重新读取持久化历史。隔离桥接测试覆盖可用线路与线路失效路径；此处只验证模拟桥接交互，不等于真机进度恢复。

验证补记：2026-09-24，v0.9 修改后 `pnpm typecheck`、安卓前端构建、安卓隔离测试 2/2、`npm run sync`、`assembleDebug lint testDebugUnitTest` 和 `pnpm docs:check`（1490 项）通过；调试 APK 19,617,762 字节，SHA-256 `39B0C9CC865AC909C6E1A3F128CCB8987975B99E71E6314393116400C55045B5`，签名 v2 验证通过。`adb devices` 无连接设备；真机安装拦截与真实来源播放仍无法据此确认。

更新记录：2026-09-24，v0.10，发现此前安卓启动图标及启动页仍是原生模板素材，不能体现 PC 版封面；以 PC 实际使用的 `sanye_desktop/assets/icon.png` 生成所有密度的传统图标、自适应图标前景及启动页，并检查生成的桌面与竖屏图像。生成入口为 `sanye_android/generate-icons.py`，仅修改安卓资源，PC 原图不变。调试 APK 构建和桌面测试文件的最终摘要以本次验证补记为准；真机显示仍待环境。

验证补记：2026-09-24，安卓 `assembleDebug lint testDebugUnitTest` 与 `pnpm docs:check` 通过；核对 APK 中 `res/mipmap-xxxhdpi-v4/ic_launcher.png` 和生成文件像素一致，自适应图标资源也已打入包内。`apksigner verify` 的 v2 签名通过；调试 APK 19,617,762 字节，SHA-256 `B6DD626F3B5AF5F1D59D23C3E71A33C47E0FF810867780F3C9602C9CC24963D9`。复制到桌面的 `sanye_anime-android-test-pc-icon-2026-09-24.apk` 与原 APK 摘要一致；`adb devices` 为空，真实手机桌面图标尚未观察。

更新记录：2026-09-24，v0.11，纠正“换图标或基础页面等于 PC 完整客户端”的错误预期；按 PC 桌面运行时、客户端路由与设备端实际工程建立功能对齐和缺口矩阵。继续实现来源详情封面/简介、SQLite v3 增量字段与首页最近保存/收藏真实卡片；只在来源提供有效数据时展示，不预置演示目录。实际设备的原有数据升级和来源媒体播放待环境。

实现补记：2026-09-24，发现 PC 实际交付的 `sanye_desktop/runtime/seed.sql` 含 6 条已发布作品及实际封面，且这些作品使用 `yinghuadongman.org.cn`，原安卓仅支持 `yhdmtv.cc`，导致本机 PC 目录在安卓完全不可见。安卓原生来源白名单已与 PC `application.yml` 对齐增加该精确域名；`sanye_android/generate-catalog.cjs` 从 PC 随包 SQL 生成 6 条只读目录快照和已有封面，不导入播放直链、账户或历史，也不把快照写入用户片库。首页明确显示快照时间，浏览详情时才请求来源；初始为空只指个人片库，不代表 PC 随包目录为空。快照仍非实时结果，真实来源可用性待设备验证。

本轮验证补记：2026-09-24，`pnpm typecheck`、安卓前端构建、`node --test e2e/android-catalog-snapshot.test.cjs e2e/android-ui.test.cjs e2e/android-media-source.test.cjs`（3/3）、`npm run sync`、JDK 21 下 `assembleDebug lint testDebugUnitTest` 均通过；隔离浏览器观察到 6 条 PC 快照与原有封面，原生测试验证两类 PC 来源域名及不受信封面拒绝。调试 APK 19,618,177 字节，SHA-256 `4FE530C12977035C9E44C7B98CA27A8E886343C7200B7ABA875E315C40131506`，签名 v2 校验通过；本机无 Android 模拟器和连接设备，SQLite 旧库真机升级、安装显示及真实来源播放均为待环境。

功能补记：2026-09-24，安卓搜索页合并本机片库、PC 随包快照与外部来源，离线筛选不触发网络；一周排期仅按 PC 已交付目录明确的星期时间文本分组，不照搬服务端从赛季起点推算的集数和播出状态。固定文本测试与隔离页面测试通过，来源实时更新与故障保留旧排期仍未实现。

更新记录：2026-09-24，v0.12，按 PC 搜索/排期入口增加设备端离线检索与有依据的排期分组；PC 全量前后端功能仍不完整，当前调试 APK 只能用于子集验收。

验证补记：2026-09-24，更新后 `pnpm typecheck`、安卓前端构建、安卓四项固定/隔离测试 4/4、`npm run sync`、JDK 21 下 `assembleDebug lint testDebugUnitTest` 和 `pnpm docs:check`（1491 项）通过。调试 APK 19,618,177 字节，SHA-256 `6F42C6814DD67D5101B9299CAD3C23441E35F71F2F40B6B178A1613F1D6C5956`，`apksigner verify` 验证 v2 签名；`adb devices` 仍无设备，不作为真实安装和完整 PC 功能通过的证据。

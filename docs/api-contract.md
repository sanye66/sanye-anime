# sanye_anime 接口与字段契约

更新记录：2026-12-15，v0.47，公开作品导入停用，管理端网址导入只生成草稿且需要独立审核发布。继续观看增加按单集条件保存；浏览历史增加单条删除与清空；CAS 刷新有效期与文件扫描状态按实际行为更新。

更新记录：2026-11-06，v0.46，收敛首页 `tab` 参数与参数错误契约。`GET /api/v1/home` 接受 `FEATURED/JV/MOVIE`，按大小写不敏感和首尾空白规范化；`FEATURED` 保持完整首页，`JV` 返回非剧场版内容，`MOVIE` 只返回剧场版，其余值返回业务码 `1001` 且不读取目录或写入缓存。路径、分页、年份、季度和季数等类型转换失败及缺少必填参数统一返回 HTTP 400／业务码 `1001`，请求编号保留，响应和日志不包含原始非法值。

更新记录：2026-11-05，v0.45，番剧仓库列表增加结构化 `language`、`broadcastYear` 与 `broadcastQuarter`。`AnimeCard`/`AnimeDetail` 返回可选 `language`（BCP-47）、`broadcastYear`（1900–2100）和 `broadcastQuarter`（1–4）；未知值保留为空而不是 0。`GET /api/v1/anime` 增加同名可选查询参数并在分页前筛选；管理端新建/编辑 AnimeDraft 增加同名字段并允许显式清空，非法语言、年份、季度或孤立季度返回 `PARAM_INVALID`。正式目录仍只有 6 部且授权未取得证据，因此这不关闭 20 至 50 部门槛。

更新记录：2026-11-05，v0.44，收紧 Android 个人备份桥接契约。`exportPersonalData`、`validatePersonalData` 与 `importPersonalData` 拒绝凭证式记录 URL、用户信息、敏感片段、敏感查询键、请求头文本及来源规则中的凭证字段；`E_BACKUP_EXPORT/E_BACKUP_PARAM` 保持原有错误族但具体文案不返回数据。普通业务查询参数可继续出现在记录 URL。导入仍先完成全部校验再开启 SQLite 事务，恢复日志在数据库提交后保留并按匹配令牌收口。

更新记录：2026-11-04，v0.43，番剧仓库列表新增可选 `kind=main|special|movie`、`season=1..100` 与 `sort=catalog|newest|score|title`。形态与季度在服务端分页前筛选和稳定排序，`catalog` 按系列、季、Part、特别篇顺序输出；非法参数返回既有 `PARAM_INVALID`。授权数据、语言元数据与 20 至 50 部门槛不因接口字段增加而视为完成。

更新记录：2026-11-04，v0.42，补齐 Android 与 Electron 本机应用内提醒契约。Android 使用持久化提醒项、稳定 requestCode、`AlarmManager` 和启动/校时/时区/覆盖安装重排；触发前按当前 `id + triggerAt` 复核，取消或改期后的旧广播不得通知。Electron 原子持久化提醒并在启动时恢复，定时器最多每 60 秒复核一次系统时钟；应用完全退出期间不承诺后台送达，提醒时间前重新打开才会恢复调度。两端均明确通知不可用、权限拒绝和取消失败时的日历降级。

更新记录：2026-11-04，v0.41，登记 `web-json-api v1` 受限契约并贯通 PC 与 Android。API 来源使用 `arguments.apiConfig`，只接受字段、数组索引和 `[*]` 组成的 JSONPath；搜索、详情和选集映射统一限制响应大小、路径深度、结果数量与详情主机。PC 可选择 API 来源并按稳定身份恢复选择，Android 原生来源引擎从“不支持”改为同语义的搜索与直链选集解析；聚合状态新增 `empty` 与 `invalid`，不再把无匹配或规则不兼容写成普通网络失败。

更新记录：2026-11-04，v0.40，番剧仓库增加可选 `tag` 精确筛选参数，保持原关键词、类型、状态、年份、分页字段不变；订阅解析对 `.mpd` 返回 `application/dash+xml`，对 MKV 补齐 `video/x-matroska`。DASH 只表示媒体类型识别，不承诺 DRM、BT 或所有外部播放器兼容。

更新记录：2026-11-03，v0.39，订阅搜索与预览补齐封面字段契约。`POST /api/v1/search/subscription/search` 的每项可返回 `coverUrl`，服务端从该作品自己的搜索卡片读取图片懒加载属性，不跨卡片借图；`POST /api/v1/search/subscription/preview` 返回 `{title,sourceUrl,coverUrl,tags,type,episodes,warnings}`。封面可为空，空值与加载失败均由客户端按同作品随包封面、通用占位图顺序降级。PC 与安卓订阅搜索都复用已登记的明确简称扩展，未知短词仍不猜测；合法的元数据标题、来源地址、规则和 `sourceIndex` 语义保持不变。

更新记录：2026-10-29，v0.37，继续观看增加版本冲突保护：列表、单集查询和保存响应增加 `revision`。新增 `GET /api/v1/users/me/continue-watching/{animeId}/{episodeId}`，无记录时成功返回 `data:null`。PUT／POST 请求新增 `revision`：0 或省略只允许新建，新建返回 1；更新须传已读正版本，成功递增，版本冲突返回 HTTP 409／业务 `code=409`。旧客户端无法无条件更新已有记录，升级必须协调服务端 V4 迁移和客户端，不能宣称无行为影响的兼容。当前页面冲突后停止旧队列，用户显式重新读取并采用返回位置后才可恢复保存。PC 聚合仍复用既有订阅搜索／预览／解析接口，按每项已保存订阅和原索引传参；没有新增任意 URL 代理或跨站权限。

| 项目 | 内容 |
| --- | --- |
| 文档版本 | v0.47 |
| 文档状态 | 设计基线，与 [详细技术设计](./technical-design.md) 对应；实现时以此为准并回填字段变更 |
| 适用范围 | `sanye_server` 业务接口、SSE 流式事件、管理平台协作接口 |
| 更新时间 | 2026-12-15 |

更新记录：2026-10-23，v0.36，网页订阅搜索、预览和解析贯通原始 `sourceIndex`，同域名多规则须使用用户选中的规则；未提供编号且域名对应多条规则时拒绝猜测。RSS 资源搜索保留原有行为。本轮只更新源码与契约，未打新包；验收范围见[评审记录](./document-review.md)。

## 网关信任边界补充（2026-10-13）

网关清除外部请求中的 `X-User-Id`、`X-Internal-Token` 与 `X-Caller-Name`；用户身份仅由有效 JWT 注入，客户端不能以内部调用头获得权限。游客业务继续沿用设备标识，不改变既有数据归属。诊断白名单不再覆盖整个 `/actuator/` 与 `/api/v1/monitor/` 前缀，只保留精确健康及前端错误上报入口；管理采集端口默认回环监听，网络隔离要求见[安全设计](./security-design.md)。

更新记录：2026-10-13，v0.35，补齐请求头及诊断边界，不改变既有业务字段与游客归属；依据网关实现、回归及[评审记录](./document-review.md)。

更新记录：2026-10-12，v0.34，安卓原生播放留窗与性能观测契约，不改变服务端 HTTP。

- `SanyeMedia3.capabilities` 新增可选 `inPlaceSwitch:true`；旧桥接未声明时仍按关闭后重开处理。
- `open` 新增 `replaceId?:string`、`autoNext?:boolean`。替换只接受仍存在且未关闭的当前窗口匹配 id，不创建过期窗口；替换成功后事件使用新 `id`，旧监听结果不能影响新会话。`autoNext` 独立于本次起播 `autoPlay`，由持久播放偏好传入。
- 留窗事件为 `{reason:'transition',action:<已提供选项id>|'next'|'previous'|'retry'|'switch',closed:false,handoff:true}`。故障携带 `error/errorCode`，前端归类为播放失败而非成功换线；未知动作不留窗。`transitionFailed({id})` 匹配旧移交会话后终止等待并关闭，前端不能解析目标时调用；不支持此接口的旧桥接回退 `close({id})`。
- `playbackState` 新增可选 `videoWidth/videoHeight/videoFps/videoBitrate/droppedFrames/decoder/seekLatencyMs/bufferedMs`。单位为像素、片源帧/秒、比特/秒、帧数、毫秒；格式未知不填写。`seekLatencyMs` 是定位到首个视频帧元数据回调耗时，不是实际屏幕呈现。诊断导出 v3，只保留最新有效白名单快照并在清理时删除；不持久保存原生媒体地址。

更新记录：2026-10-12，v0.33，安卓 `SanyeMedia3.open` 增加可选 `lightTheme:boolean` 与 `choices:[{id,label,group?,selected}]`；最多 500 个选项，id 唯一非空且最多 1024 字符，标签和组名非空且最多 160 字符。不传媒体 URL 给选择面板，选择由原生事件 `{reason:'choice',action:<id>,closed:true}` 返回，前端只接受当前会话提供的选项 id。当前选项不重复关闭播放，取消不变更身份；选择后仍进入原有安全来源解析，不把显示标签作为来源身份。`playbackState` 新增可选 `volume`，0–1 有限数，最终音量随个人设置保存。其余订阅和服务端接口不变。

更新记录：2026-10-12，v0.32，补充安卓来源原生归属、恢复日志、画中画与脱敏诊断。下方 v0.29–v0.31 描述保留历史语境；“仅 WebView 规则快照”和“画中画固定 false”由本节替代，不修改服务端 HTTP。

### 安卓可靠性新增契约（2026-10-12）

- `SanyeSource.subscriptionCapabilities({content})` 返回 `{sources:[{sourceIndex,name,search,playback,repository,pagination,reason}]}`。`subscriptionRepository({content,sourceIndex,page})` 返回 `{hits,warnings,sourceIndex,page,hasMore,nextPage?,truncated}`；响应必须与请求订阅/来源/页码一致。可选 `arguments.repositoryConfig` 为 `{version:1,url,subjectFormatId:'a'|'indexed',selectorSubjectFormatA?:{selectLists},selectorSubjectFormatIndexed?:{selectLinks,selectNames},selectNextPage?}`；分页必须同时声明 `{page}` 与下一页 CSS，真实下一页地址须与模板匹配。只接受所属公网 HTTPS 主机，不执行脚本，未声明返回能力不可用。
- `SanyeDownload` 条目新增 `position/duration/mimeType`；`play({id})` 返回 `{id,path,title,position,duration,mimeType}`，新增 `recordProgress({id,position,duration})` 单位秒，仅写下载 UUID 的独立进度。下载队列 v2 保存强 ETag、完成文件摘要与位置；旧 v1 自动迁移。网络续传及安全边界见[开发计划](./android-development-plan.md)，不支持 HLS/DASH/DRM 离线。

- `SanyeCatalog.save/recordProgress` 接受可选 `sourceContext:{content,sourceIndex?}`，读取与写入返回 `sourceKey/sourceContext`；原生身份及唯一约束见[数据库设计](./database-design.md)。`migrateSourceBindings({saved:[{id,context}],history:[{mediaUrl,episodeId,lineId,context}]})` 只迁移默认归属并返回 `{migrated}`。旧安装包 `UNIMPLEMENTED` 兼容读取旧快照，其他失败必须显式重试。
- 个人备份为 `sanye-personal-data` v2，仍接受 v1。记录 URL、订阅 URL、封面和来源规则不得包含凭证式字段、请求头或敏感查询键；导入前、导出时和来源身份计算均执行同一拒绝规则。`importPersonalData({data,recovery?:{token,subscriptions}})` 原子提交资料和恢复日志；`getRestoreState()` 返回 `{pending}`，`completeRestore({token})` 仅完成匹配令牌的日志。前端 `retryPendingRestore()` 幂等合并订阅后清除日志，不切换当前订阅。
- `SanyeMedia3.capabilities()` 增加 `appVersion/appBuild/androidSdk/manufacturer/model/engine`，`pictureInPicture` 按实际系统能力返回。`playbackState` 增加 `errorCode/pictureInPicture`。诊断导出 v2 只允许白名单字段，字符串移除控制字符并截 120 字符，数字要求有效非负整数，错误码仅允许 1–80 个大写字母、数字或下划线。不能导出原生返回对象的任意字段、完整播放地址、规则正文或搜索词。

更新记录：2026-10-12，v0.31，新增安卓 `SanyeMedia3` 原生主播放契约，不改服务端 HTTP、个人数据库版本或订阅规则契约。

### 安卓原生主播放契约（2026-10-12）

`SanyeMedia3.capabilities()` 返回 `{supported,native,hls,mp4,pictureInPicture}`，当前画中画为 `false`；`open({id,url,mimeType,title,episode,position,rate,volume,autoPlay,hasNext,hasPrevious,firstFrameTimeoutMs})` 返回 `{accepted:true}` 表示窗口请求已接收，不代表首帧或成功播放。媒体仅公网 HTTPS MP4/HLS 或下载插件索引确认的完整私有文件。首帧预算为有既有线路可接管时 20000 毫秒、其他情况 30000 毫秒；实际播放后的卡顿预算 12000 毫秒，暂停/后台不计超时。`close({id})` 只关闭匹配的当前会话，过期标识不得关闭新视频。内部会话令牌防止旧窗口或重建窗口接管新媒体，播放界面非导出。

`playbackState` 为 `{id,position,duration,playing,buffering,firstFrame,ended,closed,rate,reason?,action?,error?,firstFrameMs?,watchedSeconds?,stallSeconds?}`，位置/时长单位秒、首帧毫秒。动作 `next/previous/episodes/retry/switch` 交回当前来源解析；关闭/出错/后台状态和旧事件按会话处理。周期进度及最终位置按捕获的作品/集/线路队列写入，原生结果不会改变当前订阅。来源观测只在真实首帧或有效失败样本后记录；首帧前取消不计成功。本机下载播放保留原始 `file:` 地址供原生校验，WebView 兼容地址仅给旧播放路径，不入公网个人历史。

接口入口为 `sanye_client/src/platform/android/nativePlayback.ts`、`SanyeMedia3Plugin.java` 和 `SanyeMediaPlayerActivity.java`；状态事件不是服务端接口，也不代表真机验收通过。

### 应用内提醒本机契约（2026-11-04）

Android `SanyeReminder`：

- `capabilities()` 返回 `{supported:true,permission:'granted'|'denied'|'prompt'|'prompt-with-rationale'|'limited'}`；`requestPermission()` 返回 `{granted}`。权限被拒绝时仍可保留排期标记并导出 ICS，但不能宣称系统通知已送达。
- `schedule({id,title,body,triggerAt})` 返回 `{accepted:true}`。标识 1–240 字符，标题 1–120 字符，正文最多 240 字符，时间必须在未来 30 秒至 370 天内。相同 `id` 幂等替换，不累加通知。
- `cancel({id})` 先删除当前持久化项，再取消对应闹钟和已显示通知。取消、改期或过期后的旧广播在通知前必须再次匹配当前 `id + triggerAt`，不一致直接忽略。
- 每个提醒持久化稳定 `requestCode`，避免不同提醒复用同一 `PendingIntent`。监听 `BOOT_COMPLETED`、`TIME_SET`、`TIMEZONE_CHANGED` 和 `MY_PACKAGE_REPLACED`，只重新登记仍处于未来的条目并清理过期项。
- 采用 `AlarmManager.setAndAllowWhileIdle(RTC_WAKEUP)`，在省电机制下允许系统延迟，不声明精确到秒；真实设备/模拟器、权限拒绝和日历备用路径分别验收。

Electron 预加载桥：

- `window.sanyeDesktop.reminders.capabilities()` 返回 `{supported}`；`schedule(item)` 返回 `{accepted,supported}`；`cancel(id)` 返回空响应。
- 提醒文件为 `local-reminders.json`，采用临时文件替换的原子写入，最多 100 条；同一 `id` 只保留最新一条。启动时恢复所有未来项并清理过期项。
- 定时器每次最多等待 60 秒后重新读取系统时间；系统时钟前进或回退后在下一复核点校准，不在长于 `maxDelay` 的首个计时点提前通知。
- 系统通知不可用时 `schedule` 返回 `accepted:false`，客户端保留 ICS 降级。应用完全退出后 Electron 不承诺后台唤醒，只有提醒时间前重新启动才恢复本机通知。

更新记录：2026-10-12，v0.30，补充安卓个人备份预检/合并、系统文件选择、系统播放会话及离线下载桥接契约；不修改服务端 HTTP API 或数据库版本。

### 安卓备份、下载与系统播放新增契约（2026-10-12）

- `SanyeCatalog.exportPersonalData()` 返回 `{data}`，格式 `sanye-personal-data` v1，包含 `exportedAt/savedMedia/watchHistory/settings`；`validatePersonalData({data})` 只预检，`importPersonalData({data})` 事务合并，返回计数 `savedMedia/watchHistory/settings`、`savedIdMap`、`restoredSavedIds`、`restoredHistory`。来源快照只对实际恢复记录重映射，不覆盖较新本机规则。
- `SanyeBackupFiles.save({content,name})` 与 `pick()` 使用系统选择器，返回 `{cancelled}`，选择成功另含 `content`；严格 UTF-8、10 MiB 限制，流关闭成功后才报告保存成功。外层 `sanye-android-backup` v1 含 `personalData/subscriptions/sourceBindings`，预览后确认恢复，不持久化视频文件。
- `SanyePlayer.getSystemPlaybackCapabilities()` 返回 `{supported}`；`updateSystemPlayback({id,title,episode,position,duration,playing,explicitPlay,buffering,ended,rate,initialize})` 与 `requestSystemPlaybackFocus({id})` 返回 `{accepted}`；`releaseSystemPlayback({id})` 只释放匹配会话。`systemPlaybackAction` 事件为 `{id,action:'play'|'pause'|'seek',position?}`，旧会话事件忽略。能力不可用安全降级；焦点拒绝不能冒充播放成功。
- `SanyeDownload.list()/resume()/enqueue({url,title})/cancel({id})/retry({id})/remove({id,confirmed})` 返回 `{items,usedBytes,maxStorageBytes,maxFileBytes}`；条目为 `{id,title,state,bytes,total,error,createdAt}`，状态 `queued/downloading/completed/failed/cancelled`。`play({id})` 仅接受完整、仍存在的插件私有文件，返回 `{path,title}`，由前端转换为 Capacitor 本地播放地址，不再走公网来源解析。错误以 `E_DOWNLOAD` 拒绝。只支持 HTTPS MP4，全部安全与容量限制见[安卓开发计划](./android-development-plan.md) v1.04；恢复不是断点续传。

更新记录：2026-10-12，v0.29，安卓订阅搜索命中、详情、选集及解析返回 `sourceIndex`（原始 `exportedMediaSourceDataList.mediaSources` 数组位置，过滤规则不改变编号）。`subscriptionPreview({content,sourceUrl,sourceIndex?})` 与 `subscriptionResolve({content,sourceUrl,sourceIndex?})` 按编号选择受支持网页规则，同时验证地址仍归属于该规则主机；编号不得绕过原有公网地址和 TLS 边界。显式编号必须是有效整数且命中受支持规则，否则通过既有 `E_SUBSCRIPTION_SOURCE` 拒绝；未提供编号只在唯一主机匹配时兼容，多个匹配明确拒绝，不自动选择首项。相同网址、不同来源编号的搜索命中分别保留。`sourceContext` 为安卓前端附加上下文，不是原生存储字段；规则快照在 WebView 本机存储，关联保存作品 id 或历史键，原生历史 upsert 语义不变。普通内置来源接口不接受订阅规则执行，旧桥接是否加载新编号契约须由新包和真机验收确认。

更新记录：2026-10-12，v0.28，安卓 `SanyeSource.search` 与 `subscriptionSearch` 增加可选 `searchGroup: string`、`background: boolean`。同组新关键词取消旧任务，前台可抢占后台，取消拒绝码为 `E_SEARCH_CANCELLED`；同关键词不同订阅可并存，但客户端仍按完整规则隔离结果。新增 `cancelSearch({searchGroup})`，非空组取消该组任务，返回 `{}`。订阅前台总预算 10 秒、后台 8 秒，从入队前起算；取消后不再发送旧进度，底层连接关闭，既有安全限制不变。前端使用 `android-interactive-search` 与 `android-repository` 分组，旧桥接不提供事件时保留最终返回兼容。本机套接字取消与调度单元测试见文档评审记录，真机和外站延迟未验证。

更新记录：2026-10-12，v0.27，安卓订阅搜索增加可选 `requestId`，通过 `searchProgress` 通知累计快照 `{ requestId, hits, warnings, completed, total }`，最终 Promise 仍返回完整快照，不支持事件的旧桥接保持最终返回兼容。命中项可含 `responseMs`，仅代表该来源搜索响应时长，不能作为播放质量或作品评分；网页命中封面从同作品卡片的图片属性解析。来源处理仍限定静态声明式规则，不新增脚本执行、内网访问或图片代理。验证入口为安卓订阅原生单元测试与浏览器隔离桥接回归，真机待环境。

更新记录：2026-10-10，v0.25，新增订阅 JSON 读取契约：网页 `GET /api/v1/search/subscription?url=<编码地址>` 使用现有 `ApiResponse`，数据为 `{ content: string }`；安卓 `SanyeSource.fetchSubscription({ url })` 同样返回 `{ content }`。仅接受公网 HTTPS、443 端口，不含凭据与片段，拒绝内网/保留 IP、跳转，校验后固定 IP 建连并验证 TLS 主机；正文最多 2MB，传输总期限 8 秒，客户端另有 15 秒兜底。只读取 JSON，不执行来源脚本，不扩大既有搜索/详情白名单。客户端验证 `exportedMediaSourceDataList.mediaSources`，最多 100 来源、20 订阅，本机保存完整配置及当前订阅地址。网页选择器与 BT 引擎均尚未接入，不把配置切换描述成播放线路切换。

## 订阅搜索与播放（2026-10-10，v0.26）

当前网页接口可选传入原始 `sourceIndex`：`search` 的请求为 `{content,keyword,size?,sourceIndex?}`，`preview` 为 `{content,sourceUrl,title?,sourceIndex?}`，`resolve` 为 `{content,sourceUrl,sourceIndex?}`。客户端对可播放订阅始终传当前选中的编号；服务端仅使用对应规则并校验来源主机与公网 HTTPS。编号从 `exportedMediaSourceDataList.mediaSources` 原数组计算，过滤或停用规则不重排。未提供编号的旧请求只在来源归属无歧义时继续解析；同主机多规则会返回明确错误。`search` 的 `sourceIndex=-1` 只检索 RSS 资源，不借用同一订阅内其他网页规则；结果只提供资源入口，不能用于 `preview` 或 `resolve`。订阅 `search` 的网页候选可带同作品 `coverUrl`，`preview` 同样返回 `coverUrl`；字段为空表示来源没有可确认封面，不是客户端应猜测相似作品图片的依据。

更新记录：2026-10-10，v0.26，在 v0.25 的安全传输基础上接入声明式网页规则与 RSS 搜索。v0.25 中“尚未接入”的描述为历史状态，不再代表当前源码。网页新增 `POST /api/v1/search/subscription/search`（`{content, keyword, size?}`）、`preview`（`{content, sourceUrl, title?}`）、`resolve`（`{content, sourceUrl}`），均使用 `ApiResponse`。搜索返回外部候选数组，RSS 的 `type=resource`；预览返回 `{title, sourceUrl, tags, type, episodes, warnings}`，选集包含 `sourcePageUrl`，未解析的 `playbackUrl` 为空；解析返回 `{url, mimeType, warnings}`。不得把选集页面作为视频地址。

安卓对应 `SanyeSource.subscriptionSearch({content, keyword})` 返回 `{hits,warnings}`、`subscriptionPreview({content,sourceUrl})` 返回 `SourcePreview`、`subscriptionResolve({content,sourceUrl})` 返回 `{playbackUrl,mimeType,warnings}`。按作品/选集地址保存规则上下文，切换订阅隔离缓存与过期回调，不改变正在播放的视频。

支持 `web-selector v2` 的 `a/indexed` 与 `index-grouped/no-channel`、`web-json-api v1` 受限 JSON 映射，以及 `rss v1` 资源搜索；只提取静态 HTTPS 媒体，不执行来源脚本、任意 JSONPath 表达式或用户正则。不实现 BT 内置下载/流式解码；动态播放器、验证码、特定请求头与视频跨域仍为支持边界。来源正文复用固定 IP TLS、公网地址校验、2MB、8 秒、禁止跳转。服务端一次最多处理 24 个来源，安卓最多 100 个；两端限制并非所有规则完整兼容。

### `web-json-api v1` 来源契约

`web-json-api v1` 的配置位于 `arguments.apiConfig`，字段如下：

| 字段 | 必填 | 语义 |
| --- | --- | --- |
| `searchUrl` | 是 | 公网 HTTPS 搜索端点，必须包含一个 `{keyword}`；关键词按 UTF-8 编码后替换 |
| `listPath` | 是 | 搜索结果数组路径，例如 `$.data[*]` |
| `namePath` | 是 | 每个结果中作品标题的标量路径 |
| `sourcePath` | 是 | 每个结果中详情标识的标量路径；没有 `sourceTemplate` 时相对搜索响应地址解析 |
| `sourceTemplate` | 否 | 公网 HTTPS 详情模板，必须包含且只含一个 `{source}`；展开值按 URL 编码 |
| `episodesPath` | 是 | 详情响应中的选集数组路径 |
| `episodeNamePath` | 是 | 每个选集的标题标量路径 |
| `playbackPath` | 是 | 每个选集的公网 HTTPS 媒体直链标量路径；只接受 MP4、HLS、DASH、WebM 或 MKV |
| `coverPath` | 否 | 搜索结果或详情响应中的公网 HTTPS 封面路径 |
| `summaryPath` | 否 | 详情响应中的简介路径；安卓最多截取 4000 字符 |
| `channelName` | 否 | 选集线路名称，默认使用来源名称 |
| `title` | 否 | 详情标题兜底，默认使用来源名称 |

JSONPath 只允许 `$` 根、`.field`、`[index]` 和 `[*]`；最长 512 字符、最多 32 段、最多返回 1000 项。递归下降、过滤表达式、函数、任意脚本和 `__proto__`、`prototype`、`constructor` 字段必须拒绝。单个 API 响应必须是单个 JSON 文档且不超过 2 MB；搜索每来源最多返回 100 条，详情最多返回 500 集。

搜索详情只允许来自 `searchUrl` 主机，或 `sourceTemplate` 明确声明的模板主机；未声明主机返回“不属于当前订阅来源”且不得发起请求。作品页面与封面使用公网 HTTPS；选集媒体还必须通过公网 DNS 校验并具有可识别媒体类型。API 选集直接返回 `playbackUrl`，正常播放不要求再通过 `resolve` 读取 HTML。

来源身份由工厂、来源名称、搜索主机和可选详情模板主机组成。规则重排时按原数组索引迁移选择；名称、工厂、搜索主机或详情模板主机变化，以及重复身份无法唯一匹配时，客户端必须要求重新选择，不能静默绑定另一来源。来源状态至少区分 `success`、`empty`、单源 `error`、`timeout`、`cancelled` 和契约不兼容 `invalid`；所有来源均无可用结果才显示搜索失败。

验证入口：`SubscriptionPlaybackServiceTest`、`SubscriptionSourceEngineTest`、`e2e/subscription-playback.test.cjs` 与安卓订阅专项。确定性解析、模拟接口/桥接及本地构建不能证明第三方站点当前可用或安卓真机播放；未部署。

## 安卓本地桥接契约（2026-10-09）

`SanyeCatalog` 是仅供安卓包调用的 Capacitor 插件，不是 HTTP 接口。`list()` 返回 `{ items: SavedMedia[] }`，按更新时间倒序；`save({ title, url, coverUrl?, summary?, favorite? })` 返回 `{ item }`，仅接受 1–120 字符标题和不超过 2048 字符的 HTTPS 地址（拒绝用户信息、本地或数字 IP 主机名、控制字符；**作品地址允许查询参数与片段**，因为来源播放页地址天生是 `.../p/123?from=search#ep-2` 这种形态，限制参数会把用户的保存与历史整条拒掉）。可选封面允许随包相对路径 `/assets/...`（禁止 `..`）与公网 HTTPS 图床地址（可带查询参数），拒绝用户信息、片段、非 443 端口与非公网主机名（无点号、纯数字 IP、`.local`/`.localhost`/`.internal`）；图片白名单不赋予页面请求权限；简介上限 500 字。写入类方法失败时使用带错误码的桥接拒绝：`E_CATALOG_PARAM`（参数非法）、`E_CATALOG_NOT_FOUND`（收藏目标不存在）、`E_CATALOG_READ`、`E_CATALOG_WRITE`、`E_CATALOG_DELETE`，并把原始异常交给 Capacitor 写日志，前端不提前展示成功状态。相同 URL 更新标题和时间并保留收藏，未提供新封面/简介则保留旧值；可选 `favorite: true` 在同一事务中将新建或已有作品收藏，不传时新作品不收藏、已有收藏状态不变。`setFavorite({ id, favorite })` 返回 `{ item }`，目标不存在则失败。`SavedMedia` 包含 `id`、`title`、`url`、`coverUrl`、`summary`、`favorite`、`updatedAt`（毫秒）。

更新记录：2026-10-09，v0.24，按 VQ-61 补齐安卓设置的音量键与缓存清理的实际调用面：`settings` 新增 `volume`（0–1 的有限数，0 表示静音；原生 `validSetting`／`readSettings` 同步支持，落盘仍是 `app_settings` 键值表、无需迁移），客户端拖动音量条后 400 毫秒合并写入一次、启动读取设置时恢复（此前音量只存在内存里，每次启动跳回 100%）；`clearMediaCache()` 从「声明但从未被调用」改为「我的 → 存储 → 清理媒体缓存」，调用时同时清空原生缓存目录与页面内存里的分片缓存表，返回的 `removed` 口径不变；`SanyeSource.search`／`preview` 在客户端补 15 秒 JS 侧上限（原生 6 秒／15 秒期限之外的兜底），超时按失败处理并让在途记录出表，不再把 Promise 永久留在 `previewPending`。证据：原生 JVM 单测 `gradlew --offline :app:testDebugUnitTest`（31 项 30 通过／1 跳过／0 失败，含新增音量档位断言）、安卓浏览器门禁 15 个文件 55 项 55 通过 0 失败（`e2e/android-playback-resilience.test.cjs` 断言音量落盘与缓存清理）。真机落盘与迁移仍待环境。

更新记录：2026-10-09，v0.23，按 VQ-60 把安卓桥接契约回填到当前实现并补上失败语义：作品地址允许查询/片段（封面仍拒绝片段、非 443 端口与非公网主机名）、`save` 与历史写入的失败带错误码并保留异常日志、设置项补 `qualityProfile`/`frameTarget`、`clearMediaCache()` 的 `removed` 为删除的文件与子目录总数、`SanyeSource.search` 在入口全失败时以 `E_SOURCE_UNAVAILABLE` 拒绝而不是返回假空结果、`preview` 标题缺失不再整次失败、`SanyePlayer` 失败以 `E_PLAYER_WINDOW` 拒绝。证据为原生 JVM 单测 `gradlew --offline :app:testDebugUnitTest`（30 通过／1 跳过／0 失败）、安卓浏览器门禁 47 项通过；真实设备与真实站点兼容仍待环境。

更新记录：2026-09-24，v0.22，安卓桥接保存增加可选的事务内收藏，公开来源封面单独按精确图片主机白名单接纳；来源页面请求白名单未扩大。证据为原生单测、真实 HTML 快照解析与隔离前端交互，真机持久化仍待环境。

更新记录：2026-09-24，v0.17，登记安卓本地片库桥接的方法、验证约束和错误边界；真机调用待环境。

安卓桥接新增 `recordProgress({mediaUrl,title,episodeId,episodeTitle,lineId,positionSeconds,durationSeconds,completed}) → {item}`，按稳定作品 URL、集数和线路去重；只在播放确实推进后写入，不要求先保存作品；写入用 `INSERT OR REPLACE` 的返回行号判成败并直接组装返回项（不再回读同一条记录），返回项字段与 `listHistory()` 的单条记录完全一致。`listHistory() → {items}` 按 `updated_at DESC, media_url, episode_id, line_id` 倒序返回全部历史（不截断用户数据，排序由匹配的四列索引承担）。`clearHistory() → {removed}` 不影响片库与收藏。`getSettings() → {settings}` 和 `setSettings({settings}) → {settings}` 支持 `theme`（`system/light/dark`）、`autoPlay`（布尔）、`playbackRate`（0.5–2）、`qualityProfile`（`off/fast/balanced/sharp`）、`frameTarget`（`off/auto/60/90/120/144/165/240`，数字档位同样接受）及 `volume`（0–1，0 表示静音）；任一键非法则整次设置保存被拒，原有设置不变。`clearMediaCache() → {removed}` 仅清理应用专属缓存目录，`removed` 是删除的文件与子目录总数（不含缓存根目录本身）；页面侧「我的 → 存储 → 清理媒体缓存」会同时清空内存分片缓存表（VQ-61），底层媒体缓存写入仍由原生播放器路径决定。调用方按暂停、后台和时间节流保存，并对读取类调用（`list`/`listHistory`/`getSettings`）与写入类调用（`recordProgress`）统一加 8 秒上限，超时按失败重试处理而不是永久停在「正在读取」；搜索与预览另有 15 秒客户端上限。真实设备落盘/迁移尚未验证。

更新记录：2026-10-09，v0.23，同上一条：历史写入不回读、历史排序索引、设置白名单补档位、缓存清理计数口径与读取超时；真机落盘/迁移仍待环境。

更新记录：2026-09-24，v0.18，补充安卓历史、设置及限定缓存清理桥接契约；实现以本机源码和单测为据，不推断真机通过。

安卓 `SanyeSource` 原生只读桥接：`search({keyword}) → {hits:[{title,sourceUrl,coverUrl,summary}]}`，搜索词 1–50 字（按码点计），搜索页仍是 PC 已配置的 `yhdmtv.cc` 页面，最多返回 30 条；两个搜索入口并发竞速，先返回非空结果者胜，**只有两个入口都取不到页面时**才以 `E_SOURCE_UNAVAILABLE` 拒绝（空 `hits` 只表示确实没有匹配），这样调用方的一次静默重试才会生效。`preview({sourceUrl}) → {title,sourceUrl,coverUrl,summary,episodes:[{id,title,sourceUrl,playbackUrl,mimeType,lineId}]}`，仅 PC 媒体导入白名单 `yhdmtv.cc` 与 `yinghuadongman.org.cn` 的 HTTPS 详情 URL（`/p/` 或 `/v/`，不带查询串与片段），预览不写本地库，最多 1000 条选集；解析页面明示的 `player_aaaa` MP4/HLS 直链、同作品列表及 `temLineList` HTTPS HLS 地址，不执行脚本或把 iframe 冒充原生媒体；临时播放 URL 仅进入播放器，历史使用稳定的来源页 URL。选集项尚未解析时 `playbackUrl` 为空，由用户选择后再访问对应来源页；预览会并发探测最多 3 条首集候选（1 秒预算）补齐 `playbackUrl`，超时返回已完成的部分而不是丢弃。页面没有标题时 `title` 返回空串（不再整次失败），由调用方用搜索命中或已保存作品的标题补齐。原生预览缓存 20 秒、上限 24 条，超限只淘汰最快过期的一条。单次请求与整体期限为 6 秒／15 秒，期限在入队前起算。真实站点兼容尚待验证。

更新记录：2026-10-09，v0.23，同上一条：搜索入口全失败改为报错（不再假空）、标题缺失降级、首集探测保留已完成结果、缓存改逐条淘汰、并登记 30 条结果／1000 条选集／20 秒 24 条缓存等此前未写入的上限。

安卓 `SanyePlayer` 原生桥接只操作当前窗口，不写本地库：`setLandscape({enabled})` 进入横屏前记录当前方向、退出时还原，`setImmersive({enabled})` 隐藏或恢复系统栏（全屏时允许内容铺进刘海/挖孔区），`setKeepAwake({enabled})` 按播放状态开关屏幕常亮；三者成功时返回空对象。窗口不可用（`getActivity()` 为空）或主线程执行失败时以 `E_PLAYER_WINDOW` 拒绝，不会把 Promise 永久挂起；WebView 重载后插件内的横屏标志与记录方向回到初始值，避免「上次退出后仍是横屏」让下一次进入播放器不再下发横屏请求。

更新记录：2026-10-09，v0.23，同上一条：补记 `SanyePlayer` 三个窗口方法的参数、错误码与重载复位语义（此前只有实现、未进入契约）。

更新记录：2026-09-24，v0.21，补设备来源详情封面/简介字段以及 SQLite v3 片库桥接可选元数据，失效或非白名单封面拒绝持久化；不把源页面样例推导为 PC 全量详情能力。

核对补记：2026-09-24，PC 搜索页面与 PC 媒体导入白名单是不同契约；安卓 `preview` 白名单新增 PC 已交付目录中的 `yinghuadongman.org.cn`，但 `search` 仍只调用原有 `yhdmtv.cc` 搜索地址。包内只读目录快照来源 `sanye_desktop/runtime/seed.sql`，不是 `SanyeCatalog` 中的用户作品，也不是在线搜索结果。

更新记录：2026-09-24，v0.20，`preview` 的每个选集项增加 `sourceUrl` 和 `lineId`；同作品播放列表可返回 `playbackUrl` 为空的待解析项，用户选中后对其白名单来源页再次调用 `preview`。页面公开 `temLineList` 可提供 HTTPS HLS 线路，来源仍不执行脚本或获取第三方媒体内容。来源网站真实结构兼容待环境，不将样例解析视为全部来源契约完成。

更新记录：2026-09-24，v0.19，补安卓设备端来源搜索与当前播放页只读预览子集，证据限固定样例与本机构建，真实站点待环境。

## 外部搜索备用来源（2026-09-17）

更新记录：2026-09-17，v0.16，外部搜索候选增加 `alternativeSourceUrls: string[]`，默认空数组、最多三个。按同名作品合并结果时仍保留主要 `sourceUrl` 和分类优先级，但不丢弃其他不同的来源页。客户端将其传入直接观看页面，各来源继续通过现有白名单预览接口解析；仅对同名、单集电影合并播放线路，电视剧不跨来源合并集数。

## 当前核对（2026-09-10）

可靠事件、搜索重建和 RuoYi XXL-JOB 的当前契约见本文前部；源代码与本次测试范围见[当前审计](./current-status-audit.md)。接口定义、Mock 成功和真实服务可用性是不同证据；真实 CAS、AI 与目标环境端到端验收仍待环境。

更新记录：2026-09-10，v0.15，按当前代码与进度校正本文事实或证据范围；依据上述源码、任务与审计引用。

## 索引重建内部接口

`POST /api/v1/search/reindex` 仅接受 `X-Caller-Name` 为 `sanye-server-job` 或 `sanye-admin-server`，且 `X-Internal-Token` 与搜索服务配置匹配的调用。缺失、错误或空配置均返回业务码 `2002`，不开始索引操作。普通搜索调用者无权触发重建。

成功响应保持 `ApiResponse`，`data` 为 `{ "indexed": 2 }`，计数为本次完整公开目录写入数量，允许空目录为 `0`。重建并发、源数据失败、分页不完整、重复作品、非发布状态、批量写入失败或校验失败，均返回 `SEARCH_UNAVAILABLE`，不把异常原文返回给调用者。候选索引验证成功后原子切换别名；失败保留旧索引。

XXL-JOB 3.1.0 管理台的登录会话、任务触发和日志接口由 RuoYi 服务端代理访问。原 `/monitor/job/*` 仍为 Quartz；新增以下独立接口，公开网关前缀为 `/api/v1/admin`：

| 方法与路径 | 权限 | 响应或约束 |
| --- | --- | --- |
| `GET /monitor/xxl-job` | `monitor:job:list` | `data` 含 `configured`、`jobId`、`jobName`、`executorAppName`、`executorOnline`；未配置明确返回 `configured=false` |
| `GET /monitor/xxl-job/logs` | `monitor:job:query` | 参数 `pageNum`、`pageSize`、`status`，状态只允许 -1/1/2/3（全部/成功/失败/进行中）；`data={rows,total}` |
| `POST /monitor/xxl-job/trigger` | `monitor:job:changeStatus` | 不接受可变任务参数；成功仅表示调度已提交，实际结果由日志确认；记录 RuoYi 操作审计 |

日志行包含 `id`、`jobId`、`triggerTime`、`handleTime`、`triggerCode`、`handleCode`、`status`、`triggerMessage`、`handleMessage`。状态为 `PENDING/RUNNING/SUCCESS/FAILED`。消息为固定状态摘要，不透传调度台 HTML、内部地址、堆栈、Cookie 或凭据；详情弹窗展示该行摘要。服务端只允许配置中的任务编号，核对执行器组、`BEAN`、`rebuildAnimeIndex`、`DISCARD_LATER`、无自动重试和空参数。浏览器无法指定任务编号、调度台地址或执行器地址。提交超时或响应不明确时提示先查日志，不自动重发。

更新记录：2026-09-09，v0.14，登记 RuoYi XXL-JOB 状态、日志、触发与权限契约，依据管理后端测试和真实浏览器验收。

更新记录：2026-09-09，v0.13，收紧重建入口权限并固定响应与失败语义；证据为 `SearchControllerSecurityTest` 和 T-R-03 调度报告。

## 可靠作品事件契约

`anime.status.changed` 同时表示作品状态或正文元数据改变。信封为 `eventId`、`type`、字符串 `aggregateId`、正整数 `version`、`occurredAt` 和 `payload`。载荷包含 `animeId`、`id`、`title`、`originalTitle`、`type`、`year`、`score`、`status`、`coverUrl`、`tags`、`updateText`、`summary`；两个作品编号必须一致。版本由作品行的数据库事务递增，消费者按聚合串行处理，只接受高于已处理版本的事件；所有非已发布状态均删除索引文档。

`POST /api/v1/manage/anime/{id}/events/compensate` 从当前主数据生成新版本事件，成功返回 `data: "queued"`。要求与其他管理接口一致的 `X-Caller-Name` 和 `X-Internal-Token`，网关不公开该路径。不存在作品返回既有 NOT_FOUND，未授权使用既有 FORBIDDEN。验收证据见 [任务清单](./development-tasks.md)。

## 1. 通用约定

### 1.1 请求头

| 头 | 必填 | 说明 |
| --- | --- | --- |
| `Authorization` | 登录后 | `Bearer {accessToken}` |
| `X-Request-Id` | 否 | 客户端生成或服务端生成，贯穿日志 |
| `X-Device-Id` | 匿名时 | 匿名设备标识（UUID），用于匿名额度与浏览统计 |
| `Content-Type` | 有体时 | `application/json` |

### 1.2 统一响应

```json
{ "code": 0, "message": "ok", "data": {}, "requestId": "1f2a..." }
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| code | int | 0 成功；非 0 见错误码表 |
| message | string | 人类可读提示 |
| data | object/array/null | 业务数据 |
| requestId | string | 请求标识 |

### 1.3 分页结构（PageResult）

```json
{ "items": [], "page": 1, "size": 20, "total": 128, "totalPages": 7 }
```

### 1.4 错误码

| code | 含义 | 客户端表现 |
| --- | --- | --- |
| 1001 | 参数校验失败 | 表单错误 |
| 1002 | 请求过于频繁 | 限流提示 |
| 2001 | 未登录/凭证过期 | 登录引导，保留现场 |
| 2002 | 无权限 | 权限不足 |
| 2003 | 资源不存在或不可见 | 不泄露存在性 |
| 3001 | 业务状态不允许 | 状态矩阵对应提示 |
| 3002 | 额度用尽 | 额度提示+恢复时间 |
| 4001 | AI 供应商超时/失败 | 失败重试 |
| 4002 | ES 不可用 | 搜索暂不可用 |
| 5001 | 服务内部错误 | 通用错误 |
| 5002 | 服务暂不可用（网关上游故障/连接拒绝/超时） | 统一错误提示，前端按错误码降级（T-G-06） |

## 2. 公共数据对象

### 2.1 UserSummary

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | long | 用户 ID |
| username | string | 登录名（CAS 主体映射） |
| nickname | string | 昵称 |
| avatarUrl | string | 头像地址（签名 URL） |
| status | string | ACTIVE/DISABLED |

### 2.2 AnimeCard

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | long | 作品 ID |
| title | string | 标题 |
| originalTitle | string | 别名/原名 |
| type | string | ORIGINAL/TV/MOVIE/WEB |
| year | int | 年份 |
| score | decimal | 评分 |
| status | string | PUBLISHED 才出现在公开接口 |
| coverUrl | string | 封面地址 |
| tags | string[] | 标签 |
| updateText | string | 更新状态文案（如“周三 22:00 更新”） |
| language | string | 可选，BCP-47 原始语言；未知为空 |
| broadcastYear | int | 可选，正式首播年份；未知为空 |
| broadcastQuarter | int | 可选，正式首播季度 1–4；未知为空 |

### 2.3 AnimeDetail

AnimeCard 全部字段 +：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| summary | string | 简介 |
| characters | object[] | 角色：{name, role, avatarUrl} |
| schedule | object[] | 排期：{episodeNo, airDate, airTime, status} |
| similar | AnimeCard[] | 相似作品 |
| isFavorite | boolean | 当前用户是否收藏（未登录 false） |
| source | string | 来源与授权说明 |

### 2.4 Conversation

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | long | 会话 ID |
| title | string | 标题（≤20 字符摘要） |
| status | string | ACTIVE/ARCHIVED/DELETED |
| spoilerMode | string | SAFE/ALLOW |
| contextAnimeId | long/null | 当前作品上下文 |
| lastMessage | string | 最近消息摘要 |
| createdAt/updatedAt | datetime | 时间 |

### 2.5 Message

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | long | 消息 ID |
| conversationId | long | 所属会话 |
| role | string | USER/ASSISTANT/SYSTEM |
| content | string | 内容 |
| status | string | PENDING/COMPLETED/FAILED/STOPPED |
| generateTry | int | 生成尝试次数 |
| recommendations | object[] | 推荐卡片：{animeId, title, reason} |
| createdAt | datetime | 时间 |

### 2.6 QuotaInfo

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| used | int | 已用次数 |
| limit | int | 上限（匿名 5/登录 30） |
| resetAt | datetime | 重置时间 |
| anonymous | boolean | 是否匿名额度 |

### 2.7 Feedback / FileObject

Feedback：`id, type(CONTENT_ISSUE/AI_ISSUE/SUGGESTION/OTHER), content, refType(ANIME/CHAT), refId, status(OPEN/PROCESSING/CLOSED), priority(NORMAL/HIGH), createdAt`。
FileObject：`id, objectKey, url, contentType, sizeBytes, scanStatus(PENDING/CLEAN/INFECTED), status`。

## 3. sanye_core（系统）

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/system/ping` | 公开 | 存活检查，返回 `{pong: true}` |
| GET | `/api/v1/system/capabilities` | 公开 | 当前能力清单 |
| GET | `/actuator/health` | 内部 | 存活/就绪/依赖探活（PG/Redis/ES/RabbitMQ/MinIO） |

## 4. sanye_auth（认证与账户）

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/auth/cas/login` | 公开 | 返回 CAS 登录跳转地址 `{redirectUrl}` |
| GET | `/api/v1/auth/cas/callback?ticket=` | 公开 | CAS 回调，成功签发 token，返回 5.1 结构 |
| POST | `/api/v1/auth/cas/refresh` | Refresh | body：`{refreshToken}`，轮换签发 |
| POST | `/api/v1/auth/cas/logout` | 登录 | body：`{refreshToken}`，吊销本地会话并返回 CAS 登出地址 `{redirectUrl}` |

CAS 回调成功响应（data）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| accessToken | string | JWT，30 分钟 |
| refreshToken | string | 服务端有效期 7 天，轮换后旧令牌失效，停用账户不能刷新 |
| expiresIn | int | 秒 |
| user | UserSummary | 用户 |
| isNewAccount | boolean | 是否自动建号 |

> 已落地实现（T-F-01 本地联调）：`GET /api/v1/auth/cas/login?service=` 返回 `{redirectUrl}`；
> `GET /api/v1/auth/cas/callback?ticket=&service=` 经 CAS `/serviceValidate`（一次性 ticket）校验后
> 自动建号/映射并签发 `{accessToken(HS256 JWT), refreshToken, expiresIn, isNewAccount, user}`；
> dev 环境使用本地 Mock CAS（`sanye_deploy/cas-mock.mjs`，端口 8095，`CAS_SERVER_URL` 配置），
> 正式环境替换为真实 CAS 服务器即可（`serviceValidate` 契约一致）。
> 网关对客户端 JWT 校验后注入 `X-User-Id`（业务服务 AuthContext 读取）；RuoYi 管理端 token 由其自身校验。
> `POST /api/v1/auth/cas/refresh`（body `{refreshToken}`）轮换签发新 access/refresh，旧 refresh 一次性失效；
> `POST /api/v1/auth/cas/logout`（body `{refreshToken}`）吊销本地 refresh 并返回 `{redirectUrl}`（CAS 登出地址）。

## 5. sanye_anime（首页/仓库/详情/排期/榜单）

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/home?tab=` | 公开 | tab 仅支持 `FEATURED/JV/MOVIE`，大小写不敏感；`FEATURED` 为完整首页，`JV` 排除剧场版，`MOVIE` 仅剧场版；其他值返回 `1001`，返回 5.1 |
| GET | `/api/v1/anime?keyword=&type=&status=&tag=&kind=&season=&language=&broadcastYear=&broadcastQuarter=&year=&yearBefore=&sort=&page=&size=` | 公开 | 番剧仓库列表，PageResult<AnimeCard>；`tag` 为标签精确匹配，`kind` 为 `main/special/movie`，`season` 为 1–100，`language` 为 BCP-47，`broadcastYear` 为 1900–2100，`broadcastQuarter` 为 1–4，`sort` 为 `catalog/newest/score/title`，缺失时默认 `catalog` |
| GET | `/api/v1/anime/{id}` | 公开 | 作品详情 AnimeDetail；非 PUBLISHED 返回 2003 |
| GET | `/api/v1/anime/{id}/episodes` | 公开 | 已发布作品的剧集媒体元数据；不代理第三方媒体内容 |
| GET | `/api/v1/schedule/week` | 公开 | 一周排期 WeeklySchedule（T-D-05，解析更新文案按周分组） |
| GET | `/api/v1/public/legal` | 公开 | 官网法律正文（T-D-07，仅已发布版，见 5.3） |

> 当前版本没有独立榜单、Banner 和单日排期接口；首页精选、热门分区和周排期分别由 `/api/v1/home`、`/api/v1/public/home` 与 `/api/v1/schedule/week` 提供。网关不会保留没有后端实现的死路由。

### 5.1 HomeResponse

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| banners | object[] | {animeId, title, imageUrl, tagline} |
| sections | object[] | {key, title, anime: AnimeCard[]} |
| quickLinks | object[] | 排行榜/排期入口 |

### 5.1.1 AnimeEpisode

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | number | 媒体元数据编号 |
| episodeNo | number | 作品内剧集序号 |
| title | string | 剧集显示标题 |
| sourcePageUrl | string | 授权来源页面地址 |
| playbackUrl | string | 页面可见的外部播放器地址；项目不代理其内容 |
| mimeType | string | `text/html` 或 `video/*` |
| sourceLabel | string | 来源说明 |

### 5.2 WeeklySchedule（GET /api/v1/schedule/week）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| generatedAt | string | 生成日期（ISO，`YYYY-MM-DD`） |
| days | object[] | 7 天排期，固定顺序：monday→sunday |
| total | number | 本周场次合计 |

`days[]` 元素：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| day | string | monday/tuesday/wednesday/thursday/friday/saturday/sunday |
| label | string | 周一至周日 |
| items | object[] | 当日场次，按更新时间升序 |

`items[]` 元素：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| animeId | number | 作品 ID |
| title | string | 作品标题 |
| time | string | 更新时间 `HH:mm` |
| episode | string | 当前集数文案（`第 N 集`，按一季起点确定性推导，1-26） |
| description | string | 作品简介 |
| state | string | 已播出 / 待播出（当天当前时间之后为待播出） |
| tone | string | blue / coral / gold（卡片视觉色） |

约束：仅返回管理状态为“已发布”的作品；更新文案不匹配 `周X HH:mm 更新` 的连载作品不出现在排期。

### 5.3 PublicLegalDocument（GET /api/v1/public/legal）

返回已发布法律正文数组（仅 4 个 key：privacy/terms/copyright/contact；草稿不返回）。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| key | string | privacy / terms / copyright / contact |
| title | string | 文档标题（≤100 字） |
| content | string | 正文纯文本，空行分段（≤20000 字） |
| updatedAt | string | 最近发布/保存时间 |

约束：本接口走网关公开白名单匿名可读；不返回 status、updatedBy 等内部字段。

## 6. sanye_search（搜索）

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/search?keyword=&type=&status=&year=&page=&size=` | 公开 | ES 检索，PageResult<AnimeCard>；keyword 必填（≤50 字符） |

返回 data 额外字段：`query, corrected`（纠正词，可选）。ES 不可用返回 4002。

## 7. sanye_ai_chat（AI 对话）

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/ai/conversations?page=&size=` | 登录 | 会话列表 PageResult<Conversation> |
| POST | `/api/v1/ai/conversations` | 登录 | body：`{title?, spoilerMode?, contextAnimeId?}`，创建会话 |
| GET | `/api/v1/ai/conversations/{id}` | 登录 | 会话详情（所有权校验） |
| PATCH | `/api/v1/ai/conversations/{id}` | 登录 | body：`{title?, spoilerMode?, contextAnimeId?, status?}` |
| DELETE | `/api/v1/ai/conversations/{id}` | 登录 | 删除会话（确认后） |
| POST | `/api/v1/ai/conversations/{id}/messages` | 登录/匿名 | 发送消息，SSE 流式返回（见 7.1）；body 见 7.2 |
| GET | `/api/v1/ai/conversations/{id}/messages?after=` | 登录 | 补拉消息（断线恢复） |
| POST | `/api/v1/ai/messages/{messageId}/stop` | 登录 | 停止生成 |
| POST | `/api/v1/ai/messages/{messageId}/regenerate` | 登录 | 重新生成（generateTry+1，不新增用户消息） |
| GET | `/api/v1/ai/quota` | 登录/匿名 | 返回 QuotaInfo |
| GET | `/api/v1/ai/model-info` | 登录/匿名 | 服务端模型状态（只读，见 7.3，不下发密钥/内部地址） |
| GET | `/api/v1/ai/preferences` | 登录/匿名 | 当前设备/用户的 AI 回答偏好（见 7.4） |
| PUT | `/api/v1/ai/preferences` | 登录/匿名 | 保存回答偏好；body 见 7.4；非法值返回 1001 |

### 7.1 发送消息请求体

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| content | string | 是 | 问题，1-2000 字符 |
| clientMessageId | string | 是 | 幂等键（UUID） |
| spoilerMode | string | 否 | SAFE/ALLOW，缺省用会话值 |

### 7.2 SSE 事件

`Content-Type: text/event-stream`，每行 `event:` + `data:` JSON：

| 事件 | data 字段 | 说明 |
| --- | --- | --- |
| message.accepted | messageId, conversationId | 已接受并进入生成 |
| message.delta | messageId, delta | 文本增量 |
| recommendation | messageId, recommendations[] | 推荐卡片（回源校验后） |
| message.completed | messageId, status, quota{used,limit} | 生成完成 |
| message.failed | messageId, code, reason | 失败（4001 等） |
| message.stopped | messageId | 用户停止 |

### 7.3 ModelInfo（GET /api/v1/ai/model-info）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| provider | string | dev / openai 等提供方标识 |
| providerLabel | string | 提供方展示名（本地模拟 / OpenAI 兼容在线模型） |
| model | string | 当前模型名 |
| temperature | number | 服务端默认温度（0-1） |
| memoryStore | string | pg / memory（记忆持久化类型） |
| memoryLabel | string | 记忆存储展示名 |
| ragEnabled | boolean | 检索增强（RAG）是否装配 |
| safetyEnabled | boolean | 剧透/安全规则是否启用 |
| preferenceStore | string | pg / memory（偏好存储类型） |
| allowedContextLengths | number[] | 允许的上下文长度：[4096, 8192, 16384] |

约束：本接口只读，不返回 AI_API_KEY、base-url 等运维配置。

### 7.4 AI 回答偏好（GET/PUT /api/v1/ai/preferences）

按 owner_key（device:xxx / user:xxx）维度存储，默认 PostgreSQL 持久化（sanye_ai_preference，V7 迁移）。

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| temperature | number/null | 否 | 0-1，null 表示跟随服务端默认 |
| contextLength | number/null | 否 | 4096/8192/16384，null 表示服务端默认 |
| modelName | string/null | 否 | ≤50 字，null 表示服务端默认模型 |
| updatedAt | string | 否（返回时） | 最近保存时间 |

上下文长度映射 AI 会话记忆窗口：4096→10 条、8192→20 条、16384→30 条；保存后该设备/用户已缓存记忆窗口按新值重建。温度与模型名作为偏好保存，模型请求参数化在 OpenAI 提供方接入时生效。

## 8. sanye_favorite（收藏与历史）

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/users/me/favorites?page=&size=` | 登录 | 收藏列表 PageResult<FavoriteItem> |
| GET | `/api/v1/users/me/favorites/{animeId}/status` | 登录 | 返回 `{favorite: boolean}` |
| POST | `/api/v1/users/me/favorites/{animeId}` | 登录 | 收藏（幂等，重复收藏不新增） |
| DELETE | `/api/v1/users/me/favorites/{animeId}` | 登录 | 取消收藏（幂等） |
| GET | `/api/v1/users/me/history?page=&size=` | 登录 | 浏览记录 PageResult<HistoryItem> |
| POST | `/api/v1/users/me/history/{animeId}` | 登录 | 记录一次作品浏览 |
| DELETE | `/api/v1/users/me/history/{animeId}` | 登录或当前设备 | 删除当前身份的单条浏览记录，幂等 |
| DELETE | `/api/v1/users/me/history` | 登录或当前设备 | 清空当前身份的浏览记录，保留收藏与继续观看 |
| GET | `/api/v1/users/me/continue-watching/{animeId}/{episodeId}` | 登录或当前设备 | 读取单集位置与版本，无记录返回 `data:null` |
| PUT | `/api/v1/users/me/continue-watching/{animeId}/{episodeId}` | 登录或当前设备 | 请求体作品及集数须匹配路径；`revision` 必填，`0` 仅创建，正版本用于条件更新；冲突返回 HTTP 409 |

继续观看的集合 PUT／POST 保留旧调用入口。省略版本时仅允许创建。新版客户端使用单集入口；回退到不支持该入口的服务时保留本机进度并提示用户，避免使用无条件更新。

## 9. sanye_file（文件）

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| POST | `/api/v1/files` | 登录 | `multipart/form-data`，字段 `file` 与可选 `bucket`；服务端校验大小/扩展名/类型后返回文件 ID |
| GET | `/api/v1/files/{id}` | 登录用户（需 `X-Device-Id` 与 Bearer Token，且仅限文件所有者） | 返回文件二进制流；当前内容保存在 `FILE_STORAGE_DIR` |
| GET | `/api/v1/files/{id}/meta` | 登录用户（需 `X-Device-Id` 与 Bearer Token，且仅限文件所有者） | 返回文件元数据；生产环境再接入 MinIO 对象存储与病毒扫描 |

## 10. sanye_feedback（反馈）

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| POST | `/api/v1/feedback` | 登录/匿名 | body：`{type, content, refType?, refId?}` |

客户端“作品导入申请”复用反馈通道提交，`type` 固定为 `作品导入申请`，`content` 内包含用户粘贴的 HTTPS 作品详情页 URL 和可选说明。正常链路只创建待处理工单，不导入作品、不写媒体资源；管理端审核后才调用内容导入接口。若反馈/审核链路不可用，客户端按降级策略调用公开降级导入接口直接通过。

### 10.1 客户端降级导入

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| POST | `/api/v1/anime/import-url` | 旧客户端兼容响应 | HTTP 403／业务码 `2002`；不执行作品导入。Web 客户端通过反馈提交申请 |

降级接口与管理端 URL 导入复用同一服务端解析和白名单校验，只读取 HTTPS 公开页面，视频资源只登记外部播放地址，不下载、转码、缓存或代理媒体文件。

### 10.2 外部作品搜索候选

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/search/external?keyword=&type=&preferredOnly=&size=` | 登录/匿名 | 读取授权外部搜索页，返回可直接观看或导入的 `/p/` 详情页候选；`type` 可选；`preferredOnly=true` 时先返回别名正式标题结果 |

当前外部搜索格式为 `https://yhdmtv.cc/search/index.html?keyword=<urlencoded keyword>`，该页面的候选列表由公开的 `/public/auto/search1.html?keyword=<urlencoded keyword>` 动态返回。`keyword` 参数可传普通关键词，也可传完整 `https://yhdmtv.cc/search/index.html?keyword=...` 搜索 URL；服务端会提取其中的 `keyword` 后再查询外部候选。明确登记的作品简称会扩展为正式标题和用户原词，例如“春物”会并行查询“我的青春恋爱物语果然有问题”和“春物”；正式标题结果优先，随后保留原词本身能够召回的其他标题，未登记短词只查询原词且不做别名猜测。响应候选字段为 `title`、`sourceUrl`、`coverUrl`、`summary` 和 `type`。服务端只遍历 `/p/` 详情页候选，每路结果的规范化标题必须严格包含该路查询词，再按标题合并去重；分类只在来源文本具有确定证据时映射为“电视动画”“剧场版”“网络动画”或“原创动画”，无确定分类的候选只出现在“全部”。可选 `type` 参数按该字段精确筛选。

每个实际查询词的有效候选缓存 120 秒，空结果缓存 10 秒，并发相同查询词合并为一次远端读取。客户端并行查询站内搜索、`preferredOnly=true` 的高相关候选和完整外部候选；正式标题结果先返回并立即展示，原词回源完成后再补齐其他标题，两次外部请求共享正式标题的同一次远端读取。外部候选与“已在片库”结果分区显示，因此站内命中不会阻止外部结果出现。来源封面地址长期不可用且已核对同一作品元数据时，服务端按失效图片 URL 精确替换为可用真实封面；其他加载失败仍由客户端回退到网关占位封面，不按模糊标题猜测图片。网页外部候选可直接观看或申请导入。直接观看通过站内路由和只读预览接口解析播放信息。申请导入进入反馈审核表单，Windows 本地版仅保留直接观看。站内直接观看不创建作品、不写入剧集，也不代理或下载视频流。

| GET | `/api/v1/anime/external-preview?sourceUrl=` | 登录/匿名 | 只读解析白名单外部作品页面，返回标题、简介、封面、剧集和播放器地址，供站内预览页播放 |

预览响应字段：

```text
title
originalTitle
type
year
summary
tags
updateText
coverUrl
sourceUrl
episodes
```

该接口不创建或更新作品，不写入剧集媒体记录；外部播放地址仍由站内 ArtPlayer/HLS 播放器加载。预览与导入共享详情页元数据解析，`type` 会同时读取作品名、明确类型字段和页面分类标题，并按“剧场版”“网络动画”“原创动画”“电视动画”顺序确定性映射。

## 11. 管理端协作接口（sanye_admin ↔ sanye_server）

鉴权：`X-Caller-Name` + `X-Internal-Token`（服务间凭证）。管理端角色经 RuoYi 校验后调用。

| 方法 | 路径 | 角色 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/admin/anime` | 内容查看/超管 | 含非公开内容列表 |
| GET | `/api/v1/admin/anime/{id}` | 内容查看/超管 | 内容详情 |
| POST | `/api/v1/admin/anime` | 内容编辑/超管 | 新建草稿，body：AnimeDraft（见 11.1），可带 `sourceUrl`、`coverUrl`、`language`、`broadcastYear`、`broadcastQuarter` |
| POST | `/api/v1/admin/anime/import-url` | 内容编辑/超管 | body：`{sourceUrl, publish?}`；从授权 URL 导入草稿，`publish: true` 会被拒绝 |
| PATCH | `/api/v1/admin/anime/{id}` | 内容编辑/超管 | 编辑作品内容，可更新 `sourceUrl`、`coverUrl`、`language`、`broadcastYear`、`broadcastQuarter`；空字符串显式清除语言/季度 |
| PATCH | `/api/v1/admin/anime/{id}/status` | 内容审核/超管 | body：`{status}`，支持草稿/待审核/已发布/已下架 |
| POST | `/api/v1/admin/anime/{id}/episodes/import` | 内容编辑/超管 | body：`{sourceUrl}`；导入公开页面媒体元数据，不下载视频 |
| GET | `/api/v1/admin/feedback` | 反馈查看/超管 | 反馈管理列表 |
| PATCH | `/api/v1/admin/feedback/{id}` | 反馈处理/超管 | body 当前仅支持 `{status}` |
| GET | `/api/v1/admin/legal` | 内容编辑/审核员/超管 | 官网正文列表（含草稿，T-D-07） |
| PUT | `/api/v1/admin/legal/{key}` | 内容编辑/超管 | 保存官网正文：body `{title, content, status(草稿/已发布)}` |
| GET | `/api/v1/admin/system/user/list?pageNum=&pageSize=` | 超管 | RuoYi 用户列表 |
| PUT | `/api/v1/admin/system/user/changeStatus` | 超管 | 启用/停用 |
| PUT | `/api/v1/admin/monitor/job/run` | 运维/超管 | 立即执行 Quartz 任务 |
| GET | `/api/v1/admin/monitor/job/list?pageNum=&pageSize=` | 运维/超管 | 任务列表 |
| GET | `/api/v1/admin/monitor/jobLog/list?pageNum=&pageSize=` | 运维/超管 | 执行记录列表 |

> 已落地实现（T-D-07）：`/api/v1/admin/legal` 经 RuoYi 代理调用 anime 服务受控接口 `/api/v1/manage/legal`
> （`X-Caller-Name` 服务间凭证，缺省返回 2002），RuoYi 侧方法级权限 `legal:content:list` / `legal:content:edit`
> （菜单种子 1065/1066）。保存“草稿”后官网公开接口立即隐藏该文档，保存“已发布”后立即可见。

> 内容管理已落地实现（T-F-03 深化）：`/api/v1/admin/anime` 支持 GET 列表、GET `/{id}` 详情、POST 新建草稿、
> POST `/import-url` URL 一键导入、PATCH `/{id}` 编辑（title/type 必填，year 1900-2100，tags 逗号分隔）、PATCH `/{id}/status` 状态流转；
> 权限串 `anime:content:list`（查看）/ `anime:content:edit`（新建与编辑，菜单种子 1067）/ `anime:content:status`（状态）。
> 新建作品默认“草稿”，公开列表/详情不可见，发布后立即可见；数据面默认 PostgreSQL
> （`sanye_anime` 表，V3 迁移扩展列与历史 15 部种子，V7 清理迁移和 V8 正式元数据迁移后当前运行数据为 6 部，T-B-04），`CATALOG_STORE=memory` 可回退内存实现；
> 服务重启后作品、简介、标签、角色、排期与发布状态均保留。

### 11.0 URL 一键导入

`POST /api/v1/admin/anime/import-url` 请求：

```json
{ "sourceUrl": "https://example.com/p/900/", "publish": false }
```

返回：

```json
{
  "anime": { "id": 900, "title": "作品标题", "status": "草稿" },
  "episodesImported": 12
}
```

服务端只读取白名单 HTTPS 公开页面，解析标题、简介、年份、标签、封面地址和公开播放器配置。视频资源只登记外部播放地址，不下载、转码、缓存或代理媒体文件；同名作品重复导入时按标题更新，不新增重复记录。

导入性能边界：详情页与播放页可并发读取；同一进程的选集 HTML 使用固定线程池最多 8 路并发，全部选集一次提交后由线程池限流，不再按批次等待，且不超过 `sanye.media.import.max-episodes`。已读取的来源 HTML 会复用，剧集快照使用 JDBC 批量写入。并发只读取公开 HTML，不请求视频流。

管理端审核链路：`/api/v1/admin/feedback` 返回 `type/content/contact`。拥有作品编辑和反馈处理权限的管理员可把导入申请保存为草稿，再关闭反馈。下载或解析不到剧集时保留既有记录。转为待审核后，只有具备 `anime:content:status` 的人员才能将作品发布。下架作品重新发布时须重新提交审核。对已进入审核流程的作品补充剧集，应先将作品转为草稿。

### 11.1 AnimeDraft

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| title | string | 是 | 标题 |
| originalTitle | string | 否 | 别名 |
| type | string | 否 | ORIGINAL/TV/MOVIE/WEB |
| year | int | 否 | 年份 |
| summary | string | 否 | 简介 |
| source | string | 否 | 来源与授权 |
| imageState | string | 否 | 已核验/待补充 |
| tags | string[] | 否 | 标签 |
| schedule | object[] | 否 | 排期条目 |
| sourceUrl | string | 否 | 公开作品详情页 HTTPS 地址 |
| coverUrl | string | 否 | 站内封面路径或 HTTPS 封面地址；导入脚本会先上传到管理端 |
| language | string | 否 | BCP-47 原始语言；空字符串表示未知 |
| broadcastYear | string | 否 | 首播年份字符串，服务端校验 1900–2100；空字符串表示未知 |
| broadcastQuarter | string | 否 | 首播季度字符串 1–4；必须与 `broadcastYear` 同时存在，空字符串表示未知 |

## 12. RuoYi 标准接口（管理平台前端）

沿用 RuoYi-Vue 3.9 标准路径，本文档只登记本系统使用到的类别：

| 类别 | 路径 | 说明 |
| --- | --- | --- |
| 登录 | `POST /login`、`POST /logout`、`GET /getInfo`、`GET /getRouters` | 登录、信息、动态路由 |
| 用户 | `GET/PUT/DELETE /system/user/*` | 用户管理 |
| 角色/菜单 | `GET/PUT /system/role/*`、`/system/menu/*` | 权限管理 |
| 任务 | `GET/POST/PUT/DELETE /monitor/job/*`、`/monitor/jobLog/*` | Quartz 任务与日志 |
| 审计 | `GET /monitor/operlog/*`、`/monitor/logininfor/*` | 操作/登录日志 |
| 缓存 | `GET /monitor/cache/*` | 缓存监控 |
| 系统 | `GET/PUT /system/config/*`、`/system/dict/*` | 配置与字典 |

字段约定与响应结构遵循 RuoYi 标准（`code/msg/data`、`total/rows` 分页），实现时以 RuoYi 源码为准，不做二次发明。

## 13. 接口响应示例（实测，2026-08-19）

以下示例来自本地联调实测（网关 `http://localhost:8091`），作为字段结构与类型的实现参考；
字段定义以各节表格为唯一基准，示例仅展示形态。

### 13.1 统一信封与错误

成功信封：

```json
{ "code": 0, "message": "ok", "data": {}, "requestId": "9d3b0a5e-…" }
```

网关鉴权失败（HTTP 401，区分两种原因）：

```json
{ "code": 2001, "message": "缺少 X-Device-Id，无法识别请求来源", "data": null, "requestId": "…" }
```

```json
{ "code": 2001, "message": "登录凭证无效或已过期", "data": null, "requestId": "…" }
```

说明：业务路由必须携带 `X-Device-Id` 标识请求来源；携带 `Authorization: Bearer <我方 JWT>` 且校验失败时返回第二种文案。前端收到 401 后先单飞调用 `POST /api/v1/auth/cas/refresh` 自动续期并重放原请求（并发 401 只发起一次 refresh），refresh 无效才清会话跳 CAS；refresh 服务暂不可用时保留会话仅提示稍后重试。

`POST /api/v1/monitor/frontend-errors` 为公开遥测端点（网关 `/api/v1/monitor/**` 白名单放行，仅结构化日志 + 内存快照，无敏感数据），供三端匿名上报前端错误，不受鉴权影响。

网关上游故障（HTTP 503，requestId 与请求头一致）：

```json
{ "code": 5002, "message": "服务暂不可用，请稍后重试", "data": null, "requestId": "…" }
```

无路由（HTTP 404）：

```json
{ "code": 2003, "message": "资源不存在", "data": null, "requestId": "…" }
```

### 13.2 系统

`GET /api/v1/system/ping`：

```json
{ "code": 0, "message": "ok", "data": { "pong": true }, "requestId": "…" }
```

`GET /api/v1/system/capabilities`：

```json
{ "code": 0, "message": "ok", "data": ["anime", "search", "ai_chat", "favorite", "feedback", "admin"], "requestId": "…" }
```

### 13.3 anime（首页/仓库/详情/排期/法律）

`GET /api/v1/anime?type=剧场版&size=2`（PageResult，当前正式片库）：

```json
{
  "code": 0, "message": "ok", "requestId": "…",
  "data": {
    "items": [
      { "id": 127, "title": "你的名字", "originalTitle": "君の名は。", "type": "剧场版", "year": 2026,
        "score": 9.1, "status": "已发布", "coverUrl": "/admin-profile/profile/upload/2026/08/24/anime-cover_20260824100635A046.jpg",
        "tags": ["剧场版", "爱情", "奇幻"], "updateText": "已完结" }
    ],
    "page": 1, "size": 2, "total": 2, "totalPages": 1
  }
}
```

`GET /api/v1/anime/127`（详情聚合）：

```json
{
  "code": 0, "message": "ok", "requestId": "…",
  "data": {
    "id": 127, "title": "你的名字", "originalTitle": "君の名は。", "type": "剧场版", "year": 2026,
    "score": 9.1, "status": "已发布", "coverUrl": "/admin-profile/profile/upload/2026/08/24/anime-cover_20260824100635A046.jpg",
    "tags": ["剧场版", "爱情", "奇幻"], "updateText": "已完结",
    "summary": "在远离大都会的小山村，两个素不相识的少年少女在梦中交换人生，并开始寻找彼此。",
    "isFavorite": false,
    "characters": [],
    "similar": [{ "id": 133, "title": "无职转生 · 第一季", "type": "电视动画", "year": 2026, "score": 9.2 }],
    "schedule": [],
    "source": "公开作品元数据（授权状态待核验，GAP-005）"
  }
}
```

`GET /api/v1/home`（分区）：

```json
{ "code": 0, "message": "ok", "requestId": "…",
  "data": {
    "banners": [],
    "sections": [
      { "key": "recent", "title": "最近更新", "anime": [ { "id": 127, "title": "你的名字" } ] },
      { "key": "popular", "title": "热门动漫", "anime": [ { "id": 133, "title": "无职转生 · 第一季" } ] }
    ],
    "quickLinks": []
  } }
```

`GET /api/v1/schedule/week`（节选）：

```json
{ "code": 0, "message": "ok", "requestId": "…",
  "data": {
    "generatedAt": "2026-08-19",
    "total": 7,
    "days": [
      { "day": "wednesday", "label": "周三",
        "items": [{ "animeId": 128, "title": "无职转生 · 第三季", "time": "21:00", "episode": "第 10 集",
                    "description": "异世界的新篇章继续展开。", "state": "待播出", "tone": "violet" }] }
    ]
  } }
```

`GET /api/v1/public/legal`（节选）：

```json
{ "code": 0, "message": "ok", "requestId": "…",
  "data": [
    { "key": "privacy", "title": "隐私政策摘要",
      "content": "sanye_anime 只在提供账户…\n\nAI 回答是基于已发布作品信息生成的辅助内容…",
      "updatedAt": "2026-08-19T03:38:42Z" }
  ] }
```

### 13.4 搜索（ES 就绪与降级）

`GET /api/v1/search?keyword=你的名字` 在 Elasticsearch 已就绪时返回命中结果；依赖不可用时返回降级错误：

```json
{ "code": 4002, "message": "搜索服务暂不可用，请稍后重试", "data": null, "requestId": "…" }
```

缺关键词 / 超长关键词：`code: 1001`（参数校验先于 ES 调用）。

### 13.5 AI 对话

`GET /api/v1/ai/quota`：

```json
{ "code": 0, "message": "ok", "data": { "used": 0, "limit": 5, "resetAt": "2026-08-20T00:00", "anonymous": true }, "requestId": "…" }
```

`GET /api/v1/ai/model-info`：

```json
{ "code": 0, "message": "ok", "requestId": "…",
  "data": { "provider": "dev", "providerLabel": "本地模拟（dev-mock）", "model": "gpt-4o-mini",
            "temperature": 0.7, "memoryStore": "pg", "memoryLabel": "PostgreSQL 持久化",
            "ragEnabled": true, "safetyEnabled": true, "preferenceStore": "pg",
            "allowedContextLengths": [4096, 8192, 16384] } }
```

`GET /api/v1/ai/preferences`（未设置时）：

```json
{ "code": 0, "message": "ok", "data": { "temperature": null, "contextLength": null, "modelName": null, "updatedAt": null }, "requestId": "…" }
```

`POST /api/v1/ai/conversations/{id}/messages`（SSE 事件流，`text/event-stream`）：

```text
event: message.accepted
data: {"messageId":12,"conversationId":3}

event: message.delta
data: {"messageId":12,"delta":"根据你的偏好，我推荐《纸月计划》…"}

event: recommendation
data: {"messageId":12,"recommendations":[{"animeId":3,"title":"纸月计划","reason":"近未来悬疑，节奏紧凑"}]}

event: message.completed
data: {"messageId":12,"status":"COMPLETED","quota":{"used":1,"limit":5}}
```

失败事件（参数错误/额度用尽）：

```text
event: message.failed
data: {"messageId":0,"code":3002,"reason":"匿名每日额度已用完，登录后可继续使用"}
```

### 13.6 收藏与历史

`GET /api/v1/users/me/favorites`：

```json
{ "code": 0, "message": "ok", "requestId": "…",
  "data": { "items": [
    { "anime": { "id": 3, "title": "纸月计划", "type": "剧场版", "year": 2025, "score": 9.0 },
      "createdAt": "2026-08-19T07:14:03Z" }
  ], "page": 1, "size": 20, "total": 1, "totalPages": 1 } }
```

`GET /api/v1/users/me/favorites/3/status`：

```json
{ "code": 0, "message": "ok", "data": { "favorite": true }, "requestId": "…" }
```

`GET /api/v1/users/me/history`：PageResult，条目含 `{anime:{…}, lastViewAt}`。

### 13.7 文件

`POST /api/v1/files`（multipart，file + bucket）：

```json
{ "code": 0, "message": "ok", "data": { "id": 42, "objectKey": "…uuid.svg" }, "requestId": "…" }
```

`GET /api/v1/files/{id}/meta`：

```json
{ "code": 0, "message": "ok", "requestId": "…",
  "data": { "id": 42, "bucket": "anime", "objectKey": "…uuid.svg", "originalName": "anime-1.svg",
            "contentType": "image/svg+xml", "sizeBytes": 547, "sha256": "…", "scanStatus": "PENDING", "status": "ACTIVE" } }
```

`GET /api/v1/files/{id}`：文件所有者可下载通过格式和完整性复核的数据。响应带 `nosniff` 和内容安全沙箱策略。`PENDING` 表明仍未完成病毒扫描，感染或扫描失败状态禁止获取内容。

### 13.8 反馈

`POST /api/v1/feedback`：

```json
{ "code": 0, "message": "ok", "data": { "id": 88 }, "requestId": "…" }
```

非法类型 / 空内容：`code: 1001`。

### 13.9 管理端（RuoYi 经网关）

`POST /api/v1/admin/login`：

```json
{ "code": 200, "msg": "操作成功", "token": "eyJhbGciOi…" }
```

错误密码：`HTTP 200` + `{ "code": 500, "msg": "用户不存在/密码错误" }`。

`GET /api/v1/admin/getInfo`（顶层字段，不走 data）：

```json
{ "code": 200, "msg": "操作成功",
  "user": { "userId": 1, "userName": "admin", "nickName": "管理员" },
  "roles": ["admin"], "permissions": ["*:*:*"] }
```

`GET /api/v1/admin/anime`（RuoYi 信封，data 为业务数组）：

```json
{ "code": 200, "msg": "操作成功", "data": [
  { "id": 127, "title": "你的名字", "originalTitle": "君の名は。", "type": "剧场版",
    "source": "已核验", "status": "已发布", "updated": "2026-08-24" }
] }
```

`GET /api/v1/admin/dashboard/stats`（节选）：

```json
{ "code": 200, "msg": "操作成功", "data": {
  "animePublished": 6, "animeReview": 0, "animeOffline": 0,
  "feedbackPending": 1, "jobs": 3, "users": 2,
  "aiTotalConversations": 52, "aiTodayMessages": 22 } }
```

## 更新记录

2026-09-09，v0.12：补充 T-R-02 事件信封、版本、完整快照和受控补偿接口；未授权调用已在真实服务验证。

| 日期 | 版本 | 变更 | 依据 |
| --- | --- | --- | --- |
| 2026-08-19 | v0.2 | 追加第 13 节接口响应示例（实测）与更新记录 | 企业级文档完善 |
| 2026-08-21 | v0.3 | 增加剧集媒体查询和管理端授权来源导入契约 | 媒体导入评审与实现设计 |
| 2026-08-24 | v0.4 | 将当前接口示例、作品统计和 PostgreSQL 迁移说明同步到 6 部正式片库；历史 15 部种子仅保留为迁移背景 | V7/V8 迁移、接口与管理端统计实测 |
| 2026-08-25 | v0.5 | 补充外部搜索动态结果接口、完整搜索 URL 输入和多段 `/p/` 详情路径契约 | 搜索服务测试、直连/网关接口实测 |
| 2026-08-25 | v0.6 | 补充外部候选直接观看与导入观看双路径，以及 URL 导入并发读取限制 | `searchView.vue`、`AnimeUrlImportService`、`MediaImportService`、anime 测试与客户端 typecheck |
| 2026-08-25 | v0.7 | 将外部候选直接观看收口为站内 `/watch/external` 预览，补充只读预览接口和响应字段契约 | `AnimeController`、`AnimeUrlPreviewResult`、`searchView.vue`、站内 Playwright 回归、anime 76 项测试 |
| 2026-08-25 | v0.8 | 搜索增加 ES 零命中目录回源、外部候选短时缓存和并发请求合并；导入改为 8 路固定线程池与剧集批量写入 | search 12 项、anime 76 项单元测试，客户端 typecheck/build |
| 2026-08-26 | v0.9 | 外部候选与站内片库改为并行分区展示；增加标题严格匹配、确定性分类、同名去重、历史类型展示校正、封面失败回退，并同步预览/导入详情分类 | search 15 项、anime 80 项单元测试，客户端 typecheck/build、搜索专项 Playwright 5/5 |
| 2026-08-26 | v0.10 | 增加精确作品简称解析，“春物”按正式标题查询并排除无关子串结果；搜索封面改为立即加载、5 秒超时回退且窄屏保持可见 | search 17 项、客户端 typecheck/build、搜索专项 Playwright 5/5 |
| 2026-08-26 | v0.11 | 将作品简称从替换查询修正为扩展查询：正式标题和用户原词并行回源，先渐进展示正式标题结果，再补齐原词能召回的其他标题；为已核验失效图片精确替换同作品真实封面 | search 18/18、客户端 typecheck/build、搜索 Playwright 5/5、真实外部接口与图片复测 |

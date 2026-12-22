# sanye_anime CI/CD

| 项目 | 内容 |
| --- | --- |
| 文档版本 | v1.24 |
| 文档状态 | 基线（流水线唯一基准） |
| 唯一基准 | 是（CI 工作流、门禁、构建产物） |
| 关联文档 | [质量门禁](./quality-gates.md)、[发布管理](./release-management.md)、[环境配置](./environment-config.md)、[版本基线](./version-baseline.md) |
| 更新时间 | 2026-12-15 |

更新记录：2026-12-15，v1.24，PostgreSQL 专项对任务和保护分支推送与 PR 自动运行，真实库报告缺失、零执行、跳过或失败均阻断。发布候选要求四个工作流同一提交通过，将作业编号、物料清单和扫描报告摘要绑定。镜像暂存后对十二个不可变摘要执行严格扫描，全部通过才生成可部署清单。远端工作流、镜像和分支保护待环境运行。

更新记录：2026-11-09，v1.23，PC CI 新增本地缓存与故障矩阵纯逻辑测试；Android CI 新增播放路由/生命周期/本地存储策略、6 个确定性专项和测试矩阵完整性检查，并在 debug/release 构建后强制执行 APK、DEX、assets 与原生库体积门禁。7 个设备/真实来源/固定版对比测试登记为 `manual-live`，不计入普通 CI 通过。

更新记录：2026-11-06，v1.22，本地完整业务栈运行通过，但普通 CI 仍保持无外部中间件的确定性子集。新增管理登录权限集合、Redis `CacheManager`、FastJson 会话边界和坏会话隔离回归；`smoke-local.ps1` 改为结构断言，并在 ES 未运行时显式跳过命中专项。全接口 60 场景 3600 请求在本地通过，不把该结果替代远端 CI、RabbitMQ/ES 或部署环境。

更新记录：2026-10-26，v1.16，按 `feature-T-B-01` 的真实 Actions 失败项复核：`ci` 的依赖审计因 Electron、Vite、undici 的有修复版本告警与失效豁免失败，安卓专项因备份/离线下载页面测试沿用旧界面入口失败；两者已作源码修正并完成对应本地回归。网页安全回归的公开作业日志不可读，本轮给失败用例增加注解及日志产物入口，须以新一轮远端运行确认；桌面专项在旧提交已通过。各工作流的触发、门禁与候选放行仍以实际运行和当前提交号核对，不能以本地通过代替远端 CI 成功。

更新记录：2026-10-26，v1.17，远端提交 `642b782` 的 `ci` 依赖扫描、前端、后端、文档和密钥作业通过，浏览器作业注解定位到订阅测试读取开发机忽略目录中的 MP4；现已改用自包含媒体桩并在本地 9 个脚本全通过。`android-check` 后续失败定位到前端体验测试沿用旧的搜索输入保留断言；本地按原媒体步骤 16 项通过。`desktop-check` 的同提交源代码作业成功；修正项须由下一轮远端三工作流确认，发布候选与部署链路仍另按人工触发和环境门禁执行。

更新记录：2026-10-26，v1.18，发现 `check-ci.mjs` 要求当前提交同时拥有 `ci`、`android-check` 和 `desktop-check` 成功记录，而专项工作流原有路径过滤会让仅改测试或文档的提交缺少精确提交收据。现移除安卓和桌面专项的路径过滤，目标分支每次 push 和 PR 均运行三套检查；并发取消同分支旧运行。此变更增加运行次数，但使候选的精确提交门禁可自动满足。新提交的远端三工作流结果仍须回读，不能由工作流配置推定已成功。

更新记录：2026-10-26，v1.19，`bb3eeaf` 的普通 CI 六作业与桌面专项已在远端通过；安卓专项在前端隔离桥接阶段两项失败。定向复现后，修复竖屏下一集、选集和音量入口被隐藏及播放中竖屏控制条自动消失的问题；更新仅把“请求画质/帧率”误当“实际生效”的旧断言。安卓前端原工作流命令本地 65/65 通过，远端新提交仍须验证；普通 CI 通过不替代安卓或候选发布。

## 本轮流水线基准（2026-10-13）

日常 CI 与候选构建固定使用 Microsoft JDK 21.0.11，本机工具链保持 21.0.12。候选工具只接受这两个已登记补丁与 Node.js 26.5.0，材料记录实际编译器；不放宽到任意 Java 21。下文 2026-09-10 和 2026-10-10 的候选工具链阻塞记载属于历史。

主要 Action 固定提交摘要，CI 限定只读权限及任务超时。候选核验当前提交和分支的最新工作流结果、重跑次数与有效时间，分页查询不完整时失败；完整候选必须同时具备普通 CI、安卓及桌面的当前提交成功收据；路径过滤导致未触发时，须手动补跑对应专项，不能以未触发替代验收。浏览器回归清单以 [run-ci.mjs](../e2e/run-ci.mjs) 为准，当前包含搜索、订阅及会话竞态；仍是受控接口回归。

Trivy 保留无修复版本的命中（ignore-unfixed: false），报告结构错误必须失败。日常豁免限定评审版本与期限，候选发布前执行两套漏洞检查的 --strict 模式，高危和严重风险禁止豁免。候选流水线另生成 CycloneDX 物料清单并保留报告；此配置不证明远端物料清单已经生成或全部发行物的许可审核完成。

更新记录：2026-10-13，v1.15，修正候选编译补丁、门禁证据及供应链材料，扩展回归并固定工作流权限与摘要；本地命令结果见[当前审计](./current-status-audit.md)与[评审记录](./document-review.md)，远端未执行。


## 当前核对（2026-09-10）

当前基础检查已重新执行，详见[审计](./current-status-audit.md)。T-R-06 本地容器报告为 `sanye_deploy/.local/tr06/sanye_tr06_2e4e2557f579/report.json`，8 项通过，仅覆盖网关与 Web 冒烟。本次未查询远端 CI/分支保护或发布注册表；历史远端访问失败不能推断当前权限状态。

交付补充（2026-09-10）：独立分支 `feature-delivery-20260910` 已推送，首轮 [CI 34458436550](https://github.com/sanye66/sanye-anime/actions/runs/34458436550) 暴露 Microsoft 下载源缺少 21.0.12、GNU tar 不支持 ZIP 创建的问题。持续集成显式使用下载源可用的 Microsoft JDK 21.0.11，扫描夹具使用 JDK `jar` 创建；本机 21.0.12 基线保留。候选发布仍要求 21.0.12，供应源与候选构建待环境，不因 CI 工具链调整放宽发布门禁。

同日通过 GitHub API 设置并回读 `dev`、`test`、`release` 的六项必需检查、严格更新检查及管理员约束，禁止强推和删除。实际 CI 成功、分支同步和环境发布仍须分别核对，不能由保护规则已配置推定完成。

更新记录：2026-09-10，v1.8，登记实际远端失败与跨平台修复、CI/本机 JDK 补丁差异和分支保护证据；依据上述运行链接及 GitHub API 回读。

更新记录：2026-09-10，v1.9，第二轮前端、浏览器、文档与密钥作业通过，两个 Java 作业停留在 Maven 历史归档下载；固定安装脚本改为 Apache CDN 优先、历史归档回退，并设置连接及传输超时，继续执行 SHA-512 校验。依据 [CI 34458911285](https://github.com/sanye66/sanye-anime/actions/runs/34458911285) 的步骤状态；最终执行结果按后续提交核对。

更新记录：2026-09-10，v1.7，按当前代码与进度校正本文事实或证据范围；依据上述源码、任务与审计引用。

## 1. 流水线总览

工作流：[.github/workflows/ci.yml](../.github/workflows/ci.yml)

触发：push 到 `feature-*`、`dev`、`test`、`release` 分支，或任意 PR。
并发：同分支取消进行中的旧任务（`concurrency.cancel-in-progress`）。

```text
┌─ frontend（前端类型与构建）
├─ backend（业务后端与管理后端编译测试）
├─ browser-security（自包含浏览器安全回归）
├─ dependency-scan（依赖漏洞）
├─ secret-scan（密钥扫描）
├─ docs（文档一致性检查）
└─ 任一失败 → PR 标记失败、阻断进入 test/release
```

## 2. 任务说明

### 2.1 frontend：前端类型检查与构建

- 环境：ubuntu-latest，pnpm 10.15.0（pnpm/action-setup@v6），Node.js 26.5.0（非 LTS；actions/setup-node@v7，pnpm 缓存）。
- 步骤：`pnpm install --frozen-lockfile` → `pnpm typecheck` → `pnpm build`。
- 覆盖：`sanye_client`、`sanye_admin`、`sanye_pet`（workspace `pnpm -r`）。
- 门禁：类型错误或构建失败即阻断。

### 2.2 backend：后端编译与测试

- 环境：ubuntu-latest，Microsoft JDK 21.0.11（actions/setup-java@v6），Maven 3.9.16 由 [固定安装脚本](../sanye_deploy/setup-ci-maven.sh) 下载并校验 SHA-512；JVM 默认时区固定为 UTC。本机 JDK 为 21.0.12。Microsoft 发行版索引当前只提供到 21.0.11，把工作流写成 `21.0.12` 会让 `actions/setup-java` 在准备阶段直接失败（注解原文：`No matching version found for SemVer '21.0.12'`，可用版本列表为 25.0.3、21.0.11、21.0.10…），因此 CI 固定 21.0.11；2026-10-10 修正了三处回退到 `21.0.12` 的漂移（[CI 38012739529](https://github.com/sanye66/sanye-anime/actions/runs/38012739529)、[android-check 38012739524](https://github.com/sanye66/sanye-anime/actions/runs/38012739524)），候选发布工作流现已与 CI 使用相同的 21.0.11，具体白名单与证据范围以上方本轮基准为准。远端实际执行结果以作业日志为准。
- 步骤：
  - `mvn -B -f sanye_server/pom.xml test`：全模块编译 + 单测 + JaCoCo 覆盖率门禁（6 模块阈值，见 testing-strategy）。
  - `mvn -B -f sanye_admin_server/pom.xml test`：RuoYi 管理后端编译与测试，包含管理代理端点方法级权限契约。
- 门禁：编译/测试/覆盖率任一失败即阻断。

### 2.3 browser-security：浏览器安全回归

- 环境：ubuntu-latest、Node.js 26.5.0（非 LTS）、pnpm 10.15.0、Chromium。
- 步骤：冻结锁文件安装依赖，构建 `sanye_client`，启动本地 Vite preview，再执行季度、外部搜索、电影线路、清晰度、订阅和会话竞态等自包含回归，完整清单由 `run-ci.mjs` 管理。
- 命令：`pnpm e2e:ci`。
- 门禁：任一断言失败、预览服务启动失败或脚本异常退出即阻断。

### 2.4 dependency-scan：依赖漏洞扫描

- `pnpm audit:deps`（[sanye_deploy/audit-dependencies.mjs](../sanye_deploy/audit-dependencies.mjs)）：解析 `pnpm audit --json`，**只为可升级修复的高危/严重告警阻断**；上游没有修复版本（`patched_versions` 为 `<0.0.0`）的条目必须登记在 [sanye_deploy/audit-exemptions.json](../sanye_deploy/audit-exemptions.json) 才放行，登记项写明 advisory、包名、引入路径、原因与 `reviewBy` 复核期限——期限一过、或审计结果里已不存在该登记项，作业都会失败；有修复版本却仍被登记的高危告警不享受豁免。Trivy 保留无修复版本的命中，由脚本核验登记，不在扫描阶段忽略风险。
- 复核入口：`pnpm audit:deps`（现场执行）、`pnpm audit:deps --report <审计 JSON>`（离线复核已落盘的报告）、`pnpm test:audit-deps`（[门禁判定逻辑回归](../sanye_deploy/audit-dependencies.test.mjs)）。
- Trivy Action v0.36.0 使用 Trivy v0.74.0 执行文件系统漏洞扫描：先以 JDK 21 跳过测试构建两套后端并安装到本地 Maven 仓库，复用 Maven 缓存以避免远端仓库限流；只扫漏洞、只按 HIGH/CRITICAL 取数、并带 `ignore-unfixed: false`。扫描结果写成 `trivy-report.json` 后交 `pnpm audit:trivy` 判定，作业自身的 `exit-code` 恒为 0——判定与阻断都由门禁脚本负责，避免 Action 与登记式豁免两套结论打架。密钥扫描由独立 Gitleaks 作业负责。
- `pnpm audit:trivy`（[sanye_deploy/audit-trivy.mjs](../sanye_deploy/audit-trivy.mjs)）：把报告里的命中按「漏洞 ID ＋ 包名 ＋ 已安装版本」去重（同一个 CVE 会在各模块 `pom.xml` 与 fat jar 里重复出现），再逐条判定：可升级修复的高危/严重命中阻断；上游只在更高主版本修复、当前兼容线没有回补版本的命中，必须与 `pnpm audit:deps` 一样登记在 [sanye_deploy/audit-exemptions.json](../sanye_deploy/audit-exemptions.json) 才放行（`source` 为 `trivy`，advisory 用 CVE 编号，两个门禁各看各的来源）；豁免过期或登记项在本次扫描里不再出现同样判失败。
- 复核入口：`pnpm audit:trivy --report <Trivy JSON>`（离线复核已落盘的报告）、`pnpm test:audit-trivy`（[门禁判定逻辑的 12 项单元测试](../sanye_deploy/audit-trivy.test.mjs)）。失败时门禁结论会整段打成 `::error::` 注解并随 `trivy-report.json` 一起上传，公开仓库不登录也能读到命中项。
- 结果纳入 PR 检查。

### 2.5 secret-scan：密钥扫描

- Gitleaks：含提交历史（`git log` 全量扫描）。
- 命中密钥/口令/Token 即阻断；误报豁免需登记说明。
- 与 [security-design.md](./security-design.md) §6 密钥策略一致。

### 2.6 docs：文档一致性检查

- 命令：`node sanye_deploy/check-docs.mjs`，本地等价入口为 `pnpm docs:check`。
- 同作业还执行性能统计与基线回归 `node --test sanye_deploy/performance-stats.test.mjs`，本地等价入口为 `pnpm test:performance`。
- 同时执行启动脚本生命周期回归 `node --test sanye_deploy/run-local.test.mjs`，本地等价入口为 `pnpm test:run-local`。
- 门禁：Markdown 链接、当前事实或命令基线漂移、性能统计、基线判定或本地启动生命周期回归即阻断；这些测试不宣称完整接口性能达标。

### 2.7 android-check：安卓原生门禁

- 工作流：[.github/workflows/android-check.yml](../.github/workflows/android-check.yml)。触发：push 到 `feature-*`、`dev`、`test`、`release` 或创建 PR，不按文件路径过滤；并发：同分支取消旧任务。
- 步骤：`pnpm install --frozen-lockfile` → `pnpm --filter @sanye/sanye_client build:android` → 安装 Chromium → `pnpm test:player-policy` → 15 个安卓端 e2e 文件 → `sanye_android` 内 `npm ci && npm run sync` → `./gradlew :app:assembleDebug :app:testDebugUnitTest :app:lintDebug`。
- 门禁：单元测试、`lintDebug`（误报登记在 `sanye_android/android/app/lint.xml`）或原生构建任一失败即阻断；单元测试 XML 与 lint 报告无论成败都作为构建产物上传。安卓前端回归里有 2 项依赖 `sanye_desktop/runtime/seed.sql`（PC 随包目录与已有线路的比对），该目录被 `.gitignore` 忽略、干净检出上不存在，因此按守卫跳过：CI 为 53 通过 / 2 跳过 / 0 失败，本机准备好运行时后为 55 通过。失败时会把 TAP 的 `not ok` 行打成 `::error::` 注解并上传完整日志，公开仓库不登录也能定位。
- 本地等价：`pnpm --filter @sanye/sanye_client build:android`；`cd sanye_android/android` 后 `./gradlew --offline :app:testDebugUnitTest :app:lintDebug`（本机需 `JAVA_HOME` 指向 JDK 21、`ANDROID_HOME` 指向已安装的 Android SDK）。

### 2.8 desktop-check：桌面打包门禁

- 工作流：[.github/workflows/desktop-check.yml](../.github/workflows/desktop-check.yml)。触发：push 到 `feature-*`、`dev`、`test`、`release` 或创建 PR，不按文件路径过滤；运行在 `windows-2025`，超时 30 分钟，同分支取消旧任务。
- 步骤：安装固定 Maven 与 Chromium → `pnpm install --frozen-lockfile` → `pnpm test:desktop` → `pnpm typecheck` → `pnpm build` → `pnpm --filter @sanye/sanye_client build:desktop` → 打包三套桌面服务源码；后端 surefire 报告无论成败都上传。
- 门禁：桌面回归、类型检查、构建或源码打包任一失败即阻断。`sanye_desktop/runtime/**`（约 548MB，含 PostgreSQL 模板与 Java 运行时）被 `.gitignore` 忽略，需要在本地执行 `pnpm desktop:prepare` 生成，所以 CI 上依赖该目录的用例按守卫跳过（`pnpm test:desktop` 在干净检出下为 65 通过 / 4 跳过 / 0 失败，本机准备好运行时后为 69 通过）。发行物本身的强制规则（免安装包 EXE 逐字节一致、不得改写 EXE、依赖闭包等）见[本地桌面运行与打包](./local-desktop.md)。

## 3. 门禁与分支策略

| 分支 | CI 执行 | 进入条件 | 说明 |
| --- | --- | --- | --- |
| feature-* | 是 | 任务分支 | 任务范围代码 |
| dev | 是 | 合并门禁通过 | 日常集成 |
| test | 是 | dev 验收通过 | 验收环境 |
| release | 是 | 发布门禁通过 | 稳定基线，只允许修复 |

失败处理：PR 显示失败、分支保护阻止合并（GitHub branch protection 待配置）。

## 4. 构建产物与部署

当前阶段产物：

| 产物 | 位置 | 消费方 |
| --- | --- | --- |
| sanye_server 各服务 jar | 各模块 target/*.jar | run-local / compose / 部署 |
| sanye_admin_server jar | sanye_admin_app/target/sanye_admin_app.jar | 管理端部署 |
| 前端 dist | sanye_client/dist、sanye_admin/dist | nginx 静态托管 |

候选应用镜像入口为 [release-candidate.yml](../.github/workflows/release-candidate.yml)，仅允许从 `test` 分支手动触发。现有 `compose.yaml`、`images.lock` 仍属于本地中间件配置，不能视为测试环境锁定清单。远端镜像推送、TLS、测试部署及生产部署仍待环境；当前证据见 T-R-06。

### T-R-06 候选镜像与实例核验

1. `check-ci.mjs` 要求当前分支、完整候选提交对应的最新 push CI 已成功；运行中、取消或失败不能复用旧成功记录。远端分支保护另由 `check-remote.mjs` 只读检查，不能用流水线文件代替远端强制规则。
2. 工作流从独立 checkout 执行冻结依赖安装、类型检查、前端构建及两套后端 `clean package`，保留测试和覆盖率门禁。新增工作流使用固定 Action 提交；运行时基础镜像固定于 [base-images.json](../sanye_deploy/release/base-images.json)，Java 为 Temurin 21.0.12，构建 JDK 仍为 Microsoft 21.0.12。
3. `prepare.mjs` 拒绝提交不符、脏工作区和已存在输出目录。仅复制一个可执行 JAR 或前端 dist、健康探针与容器配置进入各自上下文。`candidate.json` 记录提交、源码树、锁文件、POM、迁移 SQL 和上下文文件摘要；此入口须消费刚完成的干净构建，不能仅靠同提交标记证明任意历史 target 文件来自源码。
4. `build.mjs` 重验上下文摘要，构建 12 个 `linux/amd64` 镜像：网关、八个业务服务、管理后端、客户端和管理前端。推送目标为 GHCR 中当前所有者的 `sanye_*` 包，使用完整提交标签及 OCI revision，最终 `release.json` 记录注册表摘要、基础镜像和工作流运行号。`--push` 成功后才生成全摘要引用的 `compose.json`；本地 `--load` 结果不作为可拉取发布清单。
5. 受控主机准备配置后，`bind-config.mjs` 绑定配置版本、维护人、目标、配置文件指纹、上一发布清单及备份和迁移评审材料指纹。它只确认材料存在且绑定，不判定材料中的恢复成功或迁移兼容结论。具体字段见[环境矩阵](./environment-config.md#t-r-06-候选构建与受控配置)。
6. 部署后运行 `verify.mjs`，核对发布清单、配置指纹与实际容器环境、镜像 ID 和镜像内 revision、容器健康状态，并在指定 Nacos namespace 中核对九个业务实例的 IP、端口、健康状态和提交元数据。管理后端根路径只证明存活；真实登录、数据库、对象、事件、调度及回滚属于 T-R-07 验收。

工作流只发布候选镜像与证据，不自动部署主机。T-R-06 当前没有固定候选提交、真实注册表推送或十二实例验收记录，不得称为测试环境就绪。镜像按摘要固定保证消费同一内容，不承诺 Maven 下载和容器输出逐字节可重现；第三方镜像安全审计仍须通过发布门禁。

```powershell
pnpm test:release
node sanye_deploy/release/check-remote.mjs sanye66/sanye-anime <新报告.json>
# 以下命令在干净构建或已确认的受控环境执行，变量见环境矩阵。
node sanye_deploy/release/prepare.mjs prepare <全新上下文目录>
node sanye_deploy/release/build.mjs <上下文目录> --push
node sanye_deploy/release/bind-config.mjs <release.json> <部署计划.json>
node sanye_deploy/release/verify.mjs <release.json> <新实例报告.json>
```

## 5. 本地等价命令

CI 各步骤本地等价命令：

```powershell
pnpm install --frozen-lockfile
pnpm typecheck
pnpm build
pnpm test:performance
pnpm test:run-local
$env:MAVEN_OPTS = '-Duser.timezone=UTC'
mvn -B -f sanye_server/pom.xml test
mvn -B -f sanye_admin_server/pom.xml test
pnpm e2e:ci
pnpm audit:deps
pnpm test:audit-deps
pnpm audit:trivy --report <Trivy JSON 报告>
pnpm test:audit-trivy
pnpm docs:check
pnpm --filter @sanye/sanye_client build:android
cd sanye_android/android; ./gradlew --offline :app:assembleDebug :app:testDebugUnitTest :app:lintDebug
pnpm test:desktop
```

## 6. 待完善（外部环境）

- GitHub branch protection（PR 必须全绿才能合并）。
- 候选镜像实际推送、测试主机部署与回滚验收（T-R-06/07）；构建入口已实现，环境证据未完成。
- 普通依赖审计支持登记和过期核验。发布候选启用严格扫描及 CycloneDX 源码清单和 BuildKit 镜像物料清单，实际发布运行结果待环境。

## 更新记录

| 日期 | 版本 | 变更 | 依据 |
| --- | --- | --- | --- |
| 2026-11-06 | v1.22 | 管理认证/缓存/会话边界修复并纳入测试；本地完整栈冒烟 76/76、全接口 60 场景 3600 请求通过 | 管理 64/64、性能工具 7/7、完整冒烟与全接口 JSON |
| 2026-11-06 | v1.21 | CI 文档作业增加本地启动生命周期回归；网关增加 Netty 4.2 与 Gateway 5 路由命名空间测试 | 网关 24/24、性能工具 6/6、启动脚本 1/1、核心 660 请求 |
| 2026-11-06 | v1.20 | CI 文档作业增加性能统计与 P95 基线回归；实际接口采样仍待完整运行栈 | `performance-stats.test.mjs` 4/4、Docker 与标准端口检查 |
| 2026-09-10 | v1.6 | 新增候选镜像构建、配置指纹、实例与远端门禁核验；明确未部署边界 | T-R-06 本地回归与容器冒烟、远端保护 HTTP 401 记录 |
| 2026-08-19 | v1.0 | 建立 CI/CD 基线：流水线、任务、门禁、产物、本地等价命令 | 企业级文档完善 |
| 2026-08-26 | v1.1 | 管理后端改为执行测试；新增三项自包含 Playwright 浏览器回归，并同步文档与高危依赖门禁 | `.github/workflows/ci.yml`、`pnpm e2e:ci`、管理端权限契约测试 |
| 2026-08-26 | v1.2 | 升级 GitHub 官方 Action 与 pnpm Action，修复 Trivy 无法解析；后端门禁固定 UTC 并修正跨时区测试夹具 | `.github/workflows/ci.yml`、`FavoriteServiceTest`、GitHub Actions 远端执行 |
| 2026-08-26 | v1.3 | 按 HIGH/CRITICAL 门槛修正 Trivy 扫描范围，升级后端安全补丁并固定 Trivy 引擎版本 | Maven 依赖树、Trivy v0.74.0、GitHub Actions 远端执行 |
| 2026-08-26 | v1.4 | Trivy 扫描前预填并缓存两套后端 Maven 依赖，避免 Maven Central HTTP 429；关闭与 Gitleaks 重复的 secret scanner | `.github/workflows/ci.yml`、GitHub Actions 远端日志 |
| 2026-09-09 | v1.5 | 同步 Node.js 26.5.0 与 Java 21 工具链；本机补丁版本和 CI 执行证据分别登记，本次修改不代表远端流水线通过 | 用户确认、[版本基线](./version-baseline.md)、`.github/workflows/ci.yml` |
| 2026-10-09 | v1.10 | 补记 `android-check`（含新增 `:app:lintDebug` 与报告上传、推送触发、并发取消）与 `desktop-check`（补推送触发）两个专项工作流，并在本地等价命令里登记安卓与桌面入口 | [android-check.yml](../.github/workflows/android-check.yml)、[desktop-check.yml](../.github/workflows/desktop-check.yml)、`pnpm docs:check` 1925 项通过 |
| 2026-10-10 | v1.11 | 修正工作流的 JDK 版本漂移：`ci.yml` 两处与 `android-check.yml` 回到下载源可用的 21.0.11（原写成 21.0.12，`actions/setup-java` 在准备阶段即失败，`后端编译与测试`／`依赖漏洞扫描`／`android-check` 三个作业都没走到实际检查），候选发布保留 21.0.12 严格门禁；同时登记桌面门禁在干净检出下的 65 通过 / 4 跳过边界 | GitHub Actions 注解 `No matching version found for SemVer '21.0.12'`（run 38012739529 的 `后端编译与测试`／`依赖漏洞扫描`、run 38012739524 的 `android-check`）、本机 `pnpm test:desktop` 移除 `runtime/` 模拟 65 通过 4 跳过 0 失败 |
| 2026-10-10 | v1.12 | 依赖审计改为登记式门禁并升级可修依赖：`electron-builder` 26.0.12→26.15.3（连带 `app-builder-lib` 26.15.3、`tar` 7.5.22，`@electron/rebuild` 4.2.1 与 `node-gyp` 12.4.0 改走 registry，锁文件里不再有 `@electron/node-gyp` 的 git 依赖）、`vue` 3.5.13→3.5.43，并为 `brace-expansion`／`source-map-js`／`undici`／`ip-address` 增加根 `overrides`；告警由 43 条（21 high／1 critical）降到 7 条（1 high／6 moderate），无上游修复的 `http-cache-semantics`（high）与 `sprintf-js`（moderate）登记在 `sanye_deploy/audit-exemptions.json`（2027-01-10 前复核），`ci.yml` 的 `前端依赖审计` 改为 `pnpm audit:deps` | 本机 `pnpm install --frozen-lockfile`、`pnpm audit:deps`（7 条、0 阻断、0 过期、0 失效）、`pnpm test:audit-deps`（13 通过）、`pnpm typecheck`、`pnpm build` |
| 2026-10-10 | v1.13 | 收口 Trivy 侧门禁：`前端依赖审计` 转绿后失败点前移到 `文件系统漏洞扫描`（34 条命中，30 高／4 严重，其中 30 条高都是 `jackson-core` 2.21.5 的两条 CVE 在各模块 fat jar 里重复出现）。其一，两套后端 Jackson 2.21.5→2.21.7（`jackson-bom.version`／`jackson.version`），命中降到 4 条。其二，Trivy 改为输出 `trivy-report.json` 且作业内 `exit-code: 0`，判定交给新增的 `sanye_deploy/audit-trivy.mjs`：按「漏洞 ID ＋ 包名 ＋ 已安装版本」去重后只阻断可升级修复的高危/严重命中，与 `pnpm audit:deps` 共用 `sanye_deploy/audit-exemptions.json`（`source` 区分来源）。其三，剩余 2 条严重命中 `spring-webmvc` CVE-2026-47884 与 `spring-webflux` CVE-2026-47890 只在 Spring Framework 7.x 修复、6.2.x 线（已到 6.2.19）无回补版本，登记为待 Spring Boot 4.x 迁移项，复核期限 2027-01-10；门禁结论打成 `::error::` 注解并连同 JSON 报告上传，公开仓库不登录也可读 | 本机 `pnpm test:audit-trivy`（12 通过）、`pnpm test:audit-deps`（13 通过）、`pnpm audit:deps`（7 条、0 阻断）、按远端报告复刻的 `trivy-report.json` 模拟（4 条重复命中 → 2 条唯一命中，0 阻断，退出码 0；把 CVE 换成未登记编号则退出码 1）、`mvn -B -ntp -f sanye_server/pom.xml test` 与 `-f sanye_admin_server/pom.xml test`（JDK 21.0.12，均 BUILD SUCCESS，`dependency:list` 回读 Jackson 2.21.7）、GitHub Actions 注解（run 38015791524 的 `Total: 34`、run 38016685345 的 `Total: 4`） |
| 2026-10-10 | v1.14 | 按 `文件系统漏洞门禁` 首次远端判定收口第二轮（5 条唯一命中／去重前 33 条，严重 4／高 1）：`org.jsoup:jsoup` 1.18.3→1.23.2（CVE-2026-75140，高）三处声明同步升级——`sanye-server-anime`／`sanye-server-search` 的 `pom.xml` 与 `sanye_android/android/app/build.gradle`，安卓侧因包内容变化把 `versionCode` 44→45／`versionName` 5.3→5.4 并重建 debug／release；Jackson 之后暴露的 `spring-webmvc` CVE-2026-47890（首次只按 `spring-webflux` 登记，包名不符被阻断）与 `spring-webflux` CVE-2026-47892 补登记，豁免匹配同时从「按漏洞 ID」改为「按漏洞 ID ＋ 包名」配对（同一个 CVE 会命中多个包，必须逐包写明），单元测试补到 13 项 | 远端注解（run id 38017074601：5 条唯一命中、阻断 3 条即 jsoup、`spring-webmvc` CVE-2026-47890、`spring-webflux` CVE-2026-47892）、本机 `pnpm test:audit-trivy`（13 通过）、按该报告复刻的模拟（4 条唯一严重命中全部登记后退出码 0；抽掉一条登记即「失效豁免 1 条」退出码 1）、`mvn -B -ntp -f sanye_server/pom.xml test`（jsoup 1.23.2，BUILD SUCCESS）、安卓 `gradlew :app:assembleDebug :app:testDebugUnitTest :app:lintDebug :app:assembleRelease`（BUILD SUCCESSFUL，debug 11,451,490 字节、未签名 release 2,738,725 字节、lint 0 error／7 warning、单测 32 项 31 通过 1 跳过 0 失败） |
| 2026-10-10 | v1.15 | 安卓门禁补「交付资源一致性」并回读远端：`android-check.yml` 在 `npm run sync` 之后新增 `校验包内页面资源与前端构建一致` 步骤（`pnpm test:verify-android-assets` + `pnpm verify:android-assets`），逐文件比对包内 `assets/public` 与 `sanye_client/dist-android` 的名字与 SHA-256（忽略 Capacitor 生成的 `cordova.js`／`cordova_plugins.js`）——起因是本地交付漏跑 `cap sync`，打出的包带着 2026-09-30 的旧页面资源却「构建成功」，而包内 `assets/public` 被 `.gitignore` 忽略所以 git 状态看不出来。同时回读远端：提交 `a23d944` 在 `feature-T-B-01`／`dev`／`test`／`release` 上，`ci` 六项必需检查与 `android-check`／`desktop-check` 全部成功，`dev`／`test`／`release` 已快进同步到该提交 | 本机 `pnpm test:verify-android-assets`（8 通过）、`pnpm verify:android-assets`（27/27 逐文件一致；修复前 27/29、8 项差异）、`gradlew --offline :app:assembleDebug :app:testDebugUnitTest :app:lintDebug`（BUILD SUCCESSFUL）、`apksigner verify --verbose`（退出码 0）、`aapt dump badging`、js-yaml 校验工作流 YAML、GitHub Actions API 回读四分支作业结论（ci #30 38017708131、#31 38017985929、#32 38018285625、#33 38018588007） |
| 2026-10-10 | v1.16 | 安卓门禁第二次实战：提交 df77cea 上 `ci` #34 六项必需检查与 `desktop-check` #14 通过、可据此同步 `dev`／`test`／`release`，但 `android-check` #14（run 38019831269）卡在 `安卓前端回归（隔离桥接）`——3 项失败来自交付链第一步 `generate-catalog.cjs` 的输出把《你的名字》的随包候选来源由 4 条收窄成 1 条（`android-bundled-fallback` 两项静默回退、`android-ui` 的「切换备用来源」）。本地按工作流原命令复现 `55 tests / 52 pass / 3 fail`，回退该数据改动后 `55 tests / 55 pass / 0 fail`，并覆盖交付 v68（11,464,143 字节，SHA-256 818255BF…A3FE）；同时给 `android-check.yml` 的 `push`／`pull_request` 路径过滤补上 `sanye_deploy/verify-android-assets.mjs` 与其单测，避免只改门禁脚本时不触发该工作流 | 本机 `node --test`（15 个安卓 e2e 文件，回退前 55/52/3、回退后 55/55/0）、`pnpm verify:android-assets`（27/27）、`pnpm test:verify-android-assets`（8 通过）、`gradlew --offline :app:assembleDebug :app:testDebugUnitTest :app:lintDebug`（BUILD SUCCESSFUL）、`apksigner verify`（退出码 0）、桌面交付包与构建产物 SHA-256 一致、远端注解（run 38019831269 的 `not ok 40`／`not ok 2`／`not ok 1`） |

# 一键打包与操作入口

| 项目 | 内容 |
| --- | --- |
| 文档版本 | v1.5 |
| 文档状态 | 基线 |
| 关联文档 | [本地桌面运行与打包](../docs/local-desktop.md)、[安卓开发计划](../docs/android-development-plan.md) |
| 更新时间 | 2026-11-05 |

## 最简单的用法

在资源管理器中双击 `一键打包.cmd`，按编号选择：

1. Windows 免安装包，推荐发给其他 Windows 10/11 x64 用户。
2. Android 测试包，只生成版本文件夹和桌面快捷方式，使用调试签名，只用于测试和内部安装。
3. 依次生成 Windows 免安装包和 Android 测试包。
4. Windows 本地安装包，使用当前用户信任库中的自测试证书，仅限本机验证。
5. 检查 Node.js、pnpm、Java、Maven、PostgreSQL 和 Android SDK。
6. 打开两个默认产物目录。

窗口会持续显示当前步骤。成功后显示产物、SHA-256、报告和日志位置；失败时保留窗口并指出日志位置，不会把半成品冒充成功产物。

## 固定双击入口

| 文件 | 用途 |
| --- | --- |
| `一键打包.cmd` | 推荐入口，提供全部打包选项 |
| `01-一键打包免安装版.cmd` | 直接生成并发布 Windows 免安装包 |
| `02-一键打包安卓APK.cmd` | 直接生成 Android 测试文件夹与桌面快捷方式 |
| `03-一键打包本机测试安装包.cmd` | 直接生成当前用户自签名安装包，仅限本机测试 |

脚本会自动切换到仓库根目录，不要求用户预先打开指定目录。打包入口统一要求 PowerShell 7，避免 Windows PowerShell 5.1 对 UTF-8 中文脚本的编码兼容问题；缺少时会给出安装地址并停止。

## 命令行入口

```powershell
# 免安装包
pwsh -NoProfile -File sanye_tools/run.ps1 -Action portable

# Android 测试包
pwsh -NoProfile -File sanye_tools/run.ps1 -Action android

# 两个平台依次打包，不自动打开目录
pwsh -NoProfile -File sanye_tools/run.ps1 -Action all -NoOpen

# 自定义 Android 输出目录
pwsh -NoProfile -File sanye_tools/run.ps1 -Action android -OutputDirectory D:/sanye_packages
```

`-Action` 支持 `menu`、`portable`、`android`、`all`、`installer`、`check` 和 `output`。`-NoOpen` 用于 CI、远程终端或批量构建。

## 产物位置

- Windows 免安装包：`sanye_desktop/dist/portable-packages/`
- Windows 发布副本：桌面下的版本目录、同名 ZIP 和 `三叶动漫.lnk`
- Android 测试包：`sanye_android/dist/三叶动漫-安卓测试版-v<版本>-<构建号>/`
- Android 桌面快捷方式：`三叶动漫-安卓测试版.lnk`，指向最新的 Android 测试包文件夹
- Windows 本地安装包：`sanye_desktop/dist/self-signed/`
- 构建日志：`sanye_deploy/.local/tool-logs/`

每次构建使用独立时间和版本编号。免安装包包含同名 `.report.json`；Android 测试文件夹包含 APK、APK 同名 `.report.json`、`安装说明.txt` 和 `icon.ico`。Android 打包不生成 ZIP 压缩包，桌面快捷方式只用于打开最新测试文件夹。

## 打包流程

Windows 免安装包会执行锁定依赖、固定种子校验、前端类型检查与构建、三个 Java 服务打包、Java/PostgreSQL 运行时准备、桌面回归、Electron 应用生成、官方 EXE 字节一致性检查、运行闭包校验、ZIP 逐文件摘要校验和桌面发布。

Android 测试包会执行随包目录快照、Android 前端构建、Capacitor 同步、Gradle APK 构建、单元测试、lint、页面资源一致性、APK 签名和包信息检查，然后把 APK、报告、安装说明和应用图标放入版本文件夹，并更新桌面快捷方式；不会生成 ZIP。

Windows 本地安装包会构建桌面前端和业务服务、准备运行时、执行桌面测试，再生成当前用户信任库中的自签名安装器。它不是可以公开分发的正式签名版本。

本机安装包默认使用项目登记的长期测试证书 `79398737B4195416A6EC21802900F0D6F34F2118`；如维护者需要切换，可通过 `SANYE_DESKTOP_CERT_SHA1` 指定其他当前用户证书。证书缺失、没有私钥、过期或指纹格式错误时，预检会直接说明，不会等到构建末尾才失败。

## 首次准备

构建机基线为 Node.js 26.5.0、pnpm 10.15.0、Java 21.0.12 和 Maven 3.9.16。`use-local-toolchain.ps1` 会自动选择项目 JDK。

免安装包需要 PostgreSQL 18。默认目录为 `C:/Program Files/PostgreSQL/18`，也可通过 `SANYE_DESKTOP_PG_HOME` 指定。Android 构建会自动识别 `ANDROID_HOME`、`ANDROID_SDK_ROOT`、默认 `%LOCALAPPDATA%/Android/Sdk` 或 `local.properties`。

首次安装依赖或本机 Maven/Gradle 缓存不完整时需要网络。可以先用“检查打包环境”定位缺项。

## 常见问题

| 现象 | 处理 |
| --- | --- |
| 提示缺少 command | 安装对应工具后关闭并重新打开终端，再运行环境检查 |
| 提示另一个打包任务正在运行 | 等待已有窗口结束；不要同时启动两个打包进程 |
| 找不到 PostgreSQL | 安装 PostgreSQL 18，或设置 `SANYE_DESKTOP_PG_HOME` |
| 找不到 Android SDK | 设置 `ANDROID_HOME`，或在 `sanye_android/android/local.properties` 写入 `sdk.dir` |
| APK 安装提示调试应用 | 这是测试 APK；正式分发需要独立的 release 签名 |
| Windows 阻止免安装 EXE | 包内 EXE 保持官方 Electron 原始字节；把构建报告和 SHA-256 一并交给接收方，不通过改名、自签名或修改系统安全策略规避 |

## 交付边界

免安装包主程序未取得可信发布签名；Android 当前一键入口生成 debug APK；本地安装器使用自测试证书。三者都会生成机器可复核的构建报告。以上产物用于内部测试时必须明确标注，不能描述成正式商店包或公开可信发行版。脚本验收也不替代实体手机、另一台 Windows 电脑、长时播放和系统策略验收。

## 本轮验证

- `pnpm test:packaging`：6/6，通过 PowerShell 语法、统一环境检查、四个双击入口、Android 构建脚本产物约束和桌面快捷方式目标回读。
- `pwsh -NoProfile -ExecutionPolicy Bypass -File sanye_tools/build-android.ps1 -NoOpen`：完整构建成功，生成 `sanye_android/dist/三叶动漫-安卓测试版-v56-6.5-20261105-180251-830/`，其中 APK、报告、安装说明和图标齐全；`sanye_android/dist` 下没有 ZIP。
- 实际 APK 为 31,919,159 字节，SHA-256 `C25222BE17C85B45C9CFCDE85FCC68379116AF2C33DD5C295B6717E6ED135A8B`；27/27 页面资源一致、v2 调试签名和包名/版本检查通过。
- 桌面 `三叶动漫-安卓测试版.lnk` 回读目标为上述最新文件夹，目标与图标均存在；报告记录 `archive=not-created`。

Android APK 仍是调试签名测试包；实体手机安装、启动和播放验收仍待环境（报告 `deviceAcceptance=not-run`）。

## 更新记录

2026-11-05，v1.5，按“Android 打包时只打文件夹与快捷方式，不要打压缩包”调整输出：Android 构建改为创建独立版本文件夹，内含 APK、报告、安装说明和图标，并在桌面更新 `三叶动漫-安卓测试版.lnk` 指向最新文件夹；不再生成任何 ZIP。`pnpm test:packaging` 6/6 通过；实际构建产物为 `三叶动漫-安卓测试版-v56-6.5-20261105-180251-830`，APK SHA-256 `C25222BE17C85B45C9CFCDE85FCC68379116AF2C33DD5C295B6717E6ED135A8B`，快捷方式目标回读、27/27 资源、v2 签名和包信息检查通过。

2026-11-03，v1.4，重新生成包含搜索封面修复的 Android 测试 APK；最终产物为 `三叶动漫-安卓测试版-v56-6.5-20261103-163544-661.apk`，构建、单测、lint、28 个资源哈希、v2 签名和包信息检查通过。

2026-11-03，v1.3，重新执行 Android 一键打包并登记最终 PC/安卓真实复测产物；安卓 APK 为 `三叶动漫-安卓测试版-v56-6.5-20261103-155927-469.apk`，构建、单测、lint、资源、签名和包信息检查通过。

2026-11-03，v1.2，新增统一打包菜单、Android 与本机安装包双击入口、全平台环境检查、自动 SDK/PostgreSQL/签名证书定位、中文步骤、统一日志、构建锁、Android APK 报告及签名/包信息校验；保留原免安装入口和命令兼容。

2026-09-16，v1.1，取消独立 `.sha256` 文件，保留内部校验和构建报告摘要。

2026-09-16，v1.0，新增免安装包双击入口和完整打包流水线。

# 三叶动漫（sanye_anime）

<img src="sanye_desktop/assets/icon.png" width="72" height="72" align="right" alt="三叶动漫图标">

**按题材找番、看哪天更新、接着上次的进度看；没有想法时，也可以告诉 AI 动漫助手自己想看什么。**

三叶动漫提供 PC Web 客户端，并包含 Windows 桌面和 Android 工程。仓库还包含面向内容运营的 RuoYi 管理平台。

[快速开始](#快速开始) · [Windows 桌面](docs/local-desktop.md) · [Android 工程](sanye_android/README.md) · [项目现状](docs/current-status-audit.md) · [问题反馈](https://github.com/sanye66/sanye-anime/issues)

[![持续集成](https://github.com/sanye66/sanye-anime/actions/workflows/ci.yml/badge.svg?branch=dev)](https://github.com/sanye66/sanye-anime/actions/workflows/ci.yml) [MIT 许可证](LICENSE)

> 项目当前处于开发和内部验收阶段。生产环境、真实 AI 服务和媒体授权仍有待验收，见[发布就绪评估](docs/release-readiness.md)和[差距登记](docs/gap-register.md)。

<details>
<summary>文档版本信息</summary>

| 项目 | 内容 |
| --- | --- |
| 文档版本 | v0.5 |
| 文档状态 | 基线 |
| 关联文档 | [功能规格](product/feature-specification.md)、[版本基线](docs/version-baseline.md) |
| 更新时间 | 2026-12-08 |

</details>

## 可以做什么

| 场景 | 功能 |
| --- | --- |
| 想找番或追更 | 浏览精选和热门作品，搜索番剧，看详情和一周排期。 |
| 想接着看 | 通过收藏和观看记录找回作品，从上次的进度继续。 |
| 不知道下一部看什么 | 用自然语言向 AI 描述题材或氛围，找相似作品，询问角色资料与观看顺序，也可以选择避免剧透。Web 端的真实模型回答需要配置和验收供应商。 |
| 管理作品内容 | 在 RuoYi 管理平台查看运营信息，维护内容、审核发布和处理用户反馈。 |

## 快速开始

使用 [版本基线](docs/version-baseline.md) 中约定的 Node.js、pnpm 和 Java 工具链。在仓库根目录执行：

```powershell
pnpm install --frozen-lockfile
pnpm dev:client-only
```

在浏览器打开 `http://localhost:5173` 浏览客户端，`/official` 是公开产品介绍。仅启动前端时可检查界面；需要登录、真实片库或 AI 接口时，请按[环境配置](docs/environment-config.md)启动网关和相应服务。

- **Windows 桌面**：按[本地运行与打包指南](docs/local-desktop.md)启动或构建 Electron 客户端。
- **Android**：按[安卓工程指南](sanye_android/README.md)配置 SDK、构建或运行客户端。
- **管理平台**：运行 `pnpm dev:admin`，默认端口为 `5175`；[管理后端指南](docs/ruoyi-admin-backend.md)包含数据库初始化与运行方式。
- **完整开发环境**：参见[部署说明](sanye_deploy/README.md)和[环境配置矩阵](docs/environment-config.md)。

## 仓库结构

| 目录 | 用途 |
| --- | --- |
| [`sanye_client`](sanye_client/) | Vue 3、TypeScript 和 Vite 客户端，包含 `official` 官网路由。 |
| [`sanye_server`](sanye_server/) | Spring Boot / Spring Cloud Alibaba 业务后端，负责网关、账户、内容、搜索、AI 对话等服务。 |
| [`sanye_admin`](sanye_admin/) / [`sanye_admin_server`](sanye_admin_server/) | RuoYi 管理平台的前端和独立后端。 |
| [`sanye_desktop`](sanye_desktop/) / [`sanye_android`](sanye_android/) | Windows 桌面运行与打包、Android 原生工程。 |
| [`product`](product/) / [`docs`](docs/) / [`sanye_deploy`](sanye_deploy/) | 产品说明、工程文档和部署配置。 |

产品行为查阅[功能规格](product/feature-specification.md)；服务边界查阅[技术架构](docs/technical-architecture.md)；实现与验证进度查阅[开发任务](docs/development-tasks.md)。

## 参与开发

`dev` 是日常集成和仓库默认展示分支，`test` 用于验收，`release` 保存通过目标环境验收后的稳定版本。任务开发使用 `feature-<task>` 分支。

提交变更前阅读[协作规则](AGENTS.md)与[开发流程](docs/development-plan.md)，并运行对应检查：

```powershell
pnpm typecheck
pnpm build
pnpm docs:check
```

报告问题时，请附分支或提交、运行环境、复现步骤及预期与实际结果，并移除日志中的凭据和个人数据。专项测试和发布检查见[质量门禁](docs/quality-gates.md)。

## 许可与第三方内容

项目自有代码采用 [MIT 许可证](LICENSE)。第三方依赖保留各自许可证；动漫视频、封面、商标等素材不属于项目的 MIT 授权范围。相关来源和使用边界见[第三方许可说明](docs/third-party-notices.md)。

## 更新记录

| 日期 | 版本 | 变更 |
| --- | --- | --- |
| 2026-12-08 | v0.5 | 重写 GitHub 仓库首页介绍，突出找番、追更和 AI 推荐，补齐三个客户端形态的入口，集中说明运行方式与发布边界。 |
| 2026-09-21 | v0.4 | 为项目自有代码增加 MIT 许可，明确第三方组件与素材边界。 |
| 2026-09-10 | v0.3 | 完善仓库导航、持续集成状态、分支用途及专项入口。 |
| 2026-09-10 | v0.2 | 依据源码、任务与审计校正项目现状和证据范围。 |
| 2026-09-09 | v0.1 | 同步工具链版本与管理后端本地启动说明。 |

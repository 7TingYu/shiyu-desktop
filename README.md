# 时屿 Shiyu

> 把待办、番茄专注和习惯打卡放进同一张桌面的 Windows 本地效率应用。

时屿用「今天」串联任务计划、专注计时和习惯坚持：任务可以一键进入专注，专注结束后可以推进任务或完成习惯打卡，所有数据默认保存在本机。

## 功能特性

- **今日工作台**：集中查看今日待办、已完成任务、专注时长和习惯进度。
- **任务管理**：支持收集箱、今日计划、后续计划、优先级、完成状态和顺延处理。
- **番茄专注**：支持专注 / 短休息 / 长休息、暂停继续、放弃统计、长休周期和异常退出后的状态恢复。
- **习惯打卡**：支持每日或工作日计划、连续天数、最长记录、月历视图和专注完成后自动打卡。
- **快速记录**：通过 `Ctrl + Shift + Space` 全局快捷键快速打开记录框。
- **托盘驻留与提醒**：关闭窗口后保留在系统托盘，支持专注通知和习惯提醒。
- **本地优先**：无需注册账号，离线可用；数据存储在本地 SQLite，并支持 JSON 备份导出与清空重置。
- **桌面体验**：支持浅色 / 深色 / 跟随系统主题、窗口位置记忆和 Windows 安装包打包。

## 技术栈

| 层级 | 技术 |
| --- | --- |
| 界面 | React 19、TypeScript、Vite |
| 桌面端 | Electron 45、electron-builder |
| 本地数据库 | Node.js 内置 `node:sqlite` |
| 测试 | Node.js Test Runner |
| 目标平台 | Windows 10 / 11 x64 |

## 环境要求

- Windows 10 / 11（x64）
- Node.js 22 或更高版本
- npm 10 或更高版本

> 运行测试时可能出现 `SQLite is an experimental feature` 警告，这是 Node.js 内置 SQLite 的实验性功能提示，不影响当前测试通过。

## 快速开始

```bash
# 安装依赖
npm ci

# 启动开发环境（Vite + Electron）
npm run dev
```

开发服务器固定监听 `http://127.0.0.1:5173`，Electron 会自动加载该地址。

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 启动 Vite 开发服务器和 Electron 应用 |
| `npm test` | 运行 Node.js 领域逻辑测试 |
| `npm run build` | 执行 TypeScript 类型检查并构建前端到 `dist/` |
| `npm start` | 以生产模式启动 Electron（需要先执行构建） |
| `npm run pack` | 构建免安装版 Windows 程序到 `release/` |
| `npm run dist` | 构建 NSIS 安装包到 `release/` |
| `npm run icons` | 重新生成应用图标资源 |

打包后的安装包名称类似：

```text
release/Shiyu-Setup-1.0.0.exe
```

当前项目未配置 Windows 代码签名，首次安装时 SmartScreen 可能显示未知发布者提示。

## 数据存储

默认数据目录为：

```text
%APPDATA%\Shiyu\
```

主要文件包括：

- `shiyu.db`：任务、习惯、打卡、专注记录和设置等 SQLite 数据。
- `window-state.json`：窗口大小、位置和最大化状态。

如需将数据目录指向其他位置，可设置环境变量 `SHIYU_USER_DATA`。设置页支持导出 JSON 备份和重置全部数据。

## 目录结构

```text
.
├─ build/                  # electron-builder 使用的应用图标
├─ docs/                   # 产品需求文档（PRD）
├─ electron/               # Electron 主进程、预加载脚本和本地数据服务
│  ├─ assets/              # 托盘与应用图标
│  └─ lib/                 # 数据库、业务服务和时间工具
├─ scripts/                # 开发启动与图标生成脚本
├─ src/                    # React 渲染进程
│  ├─ components/          # 通用组件
│  ├─ modals/              # 任务、习惯弹窗
│  ├─ onboarding/          # 首次启动引导
│  └─ pages/               # 今天、任务、专注、习惯和设置页
├─ tests/                  # 领域逻辑测试
└─ package.json
```

## 产品文档

完整产品需求与交互说明见：

- [时屿 PRD v0.1](docs/shiyu-prd-v0.1.html)

可直接在浏览器中打开该 HTML 文件查看。

## 许可证

当前 `package.json` 中标记为 `UNLICENSED`，默认保留所有权利。如果后续需要开源，可以再添加明确的开源许可证。

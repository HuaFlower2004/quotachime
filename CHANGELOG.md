# QuotaChime release notes

## 0.3.1

Run `node scripts/walkthrough.mjs` in a checkout to replay five local MCP calls and three unsupported-operation checks on synthetic data. [Watch and inspect the examples](https://huaflower2004.github.io/quotachime/walkthrough/). This release adds clearer installation fallback guidance, support and software terms links, and local data retention details. The server exposes the same tools as 0.3.0.

新增可离线复现的 MCP 示例、操作边界检查和带字幕的视频，补齐支持入口、使用许可、数据保留说明与独立技能安装指引。

## 0.3.0

Install the plugin from this repository in Codex or Claude Code. The package includes a dedicated skill, 2 read-only local MCP tools and a CLI fallback. [Installation guide](PLUGIN.md)

Review a specific observation on the history slider and return to the latest sample with one click. Switch color schemes, search commands with Ctrl+K or ⌘K, and copy the installation steps from the interface.

### 中文更新

新增双客户端独立插件市场、只读 MCP 工具、安装面板、深浅主题和快捷操作。新增历史采样滑杆，能回看额度读数并返回最新采样。

## 0.2.0

Track supported Codex and Claude Code windows. Set an optional low-runway warning, keep separate profiles and export local history. The online demo uses synthetic data.

Clock and provider races at reset boundaries are deduplicated. The watcher takes a per-profile writer lock, maintains a recovery snapshot and retries undelivered alerts. A new doctor command reads persisted status without a network call. The dashboard uses a local origin check and versioned preference updates.

### Start the local watcher

```sh
node cli.js --profile work watch --open
```

Only service-reported windows appear. A weekly-only account stays weekly. OS notifications can be suppressed. Keep usage history and relay files private. No background task starts when you visit the demo.

The Node.js 20+ CLI and browser app have no runtime packages. Type declarations and an [executable TypeScript example](scripts/api-example.mts) cover the public surface. CI runs unit and integration tests on Windows and Linux and checks the generated page in headless Chrome.

### 中文更新

新增多配置隔离、消耗速度预测、提前预警、故障恢复、通知重试和历史 CSV。静态演示只使用模拟数据。

[中文文档](README.zh-CN.md) · [English](README.md)

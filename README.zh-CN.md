# QuotaChime · 编程助手额度提醒

同时查看 Codex 与 Claude Code 的五小时和每周额度。按已用比例发出桌面提醒，显示剩余百分比、重置倒计时和历史变化，支持免打扰时段。只显示服务实际返回的窗口。

**[中文演示](https://huaflower2004.github.io/quotachime/?lang=zh)** · [下载](https://github.com/HuaFlower2004/quotachime/releases/latest) · [English](README.md) · [静态演示](docs/index.html?lang=zh) · [Codex 示例](examples/codex-response.json) · [Claude 示例](examples/claude-status.json)

**[安装 Codex](https://huaflower2004.github.io/quotachime/?lang=zh&install=codex)** · **[安装 Claude Code](https://huaflower2004.github.io/quotachime/?lang=zh&install=claude)** · [Plugin ZIP](https://github.com/HuaFlower2004/quotachime/releases/download/v0.3.1/quotachime-plugin-0.3.1.zip) · [隐私](PRIVACY.md) · [视频与可复现实例](https://huaflower2004.github.io/quotachime/walkthrough/)

![QuotaChime 虚构样例](docs/tour.gif)

### 添加到编程助手

每个仓库单独提供一个自建市场。需要支持插件命令的客户端、Git 和 Node.js 20+。安装前请核对来源。**仅运行所用客户端对应的两条命令。** 安装会让客户端按需启动本机只读 MCP 服务，无需额外运行 npm install。

#### Codex CLI

```sh
codex plugin marketplace add https://github.com/HuaFlower2004/quotachime.git
codex plugin add quotachime@odk-quotachime
```

#### Claude Code

```sh
claude plugin marketplace add https://github.com/HuaFlower2004/quotachime.git
claude plugin install quotachime@odk-quotachime
```

打开新会话试试以下请求。

```text
Codex   $quotachime:quota-status 检查我的 Codex 和 Claude Code 剩余额度与重置时间。
Claude  /quotachime:quota-status 检查我的 Codex 和 Claude Code 剩余额度与重置时间。
```

查看本地已保存的用量或演示两个时间窗口。插件不会自动启动后台轮询，真实通知需要运行本机监控。 可用工具为 `quota_example` · `quota_status`。

[安装、离线使用与卸载说明](PLUGIN.md) · [界面与插件更新](CHANGELOG.md)

按 `Ctrl+K` 或 `⌘K` 搜索操作。新增历史采样滑杆，能回看额度读数并返回最新采样。 可切换深浅主题。已安装的助手可能将工具参数与结果传给自身服务，请先移除敏感数据。

## 这次会话还能用多久

在“消耗速度与预警”中选一个额度窗口，对比近期消耗速度和用到重置时刻的可持续速度。单位都是每小时消耗的百分点。

1. 在“提醒设置”开启提前预警，提前量可设为 1–240 分钟。默认关闭。至少两次读数满足条件且相隔一分钟后才提醒，同一周期最多一次。
2. 只用同一周期的连续读数，取采样点两两之间消耗速度的中位数。短周期最多看一小时，日级及以上窗口最多看六小时。需要至少 4 个读数、15 分钟跨度和 1 个百分点的变化。用量下降、重置、采样中断超过 15 分钟时切断历史。
3. 区间描述近期消耗速度中间 50% 的分布。只有较慢的四分位速度也高于可持续速度时，才会触发提前预警。数据过期、缺少重置时间或测量不足时停止预测。

## 配置隔离与故障恢复

```sh
node cli.js --profile work watch --port 47328 --open
node cli.js --profile work claude
node cli.js --profile work doctor
node cli.js --profile work export > usage.csv
```

`--profile` 放在命令最前面。前两条命令分别在两个终端运行。配置名仅隔离本地数据和偏好，不会切换服务商登录账号。不同配置可以分别使用不同端口。

同一配置只允许一个监控进程写入。写入前先同步临时文件，并保留上一份有效快照。主文件损坏时自动回退。两份文件均无效时会停止启动，请保留原目录并换一个配置名。`doctor` 仅读本地状态，导出 CSV 使用 UTC 时间。

通知交给系统失败后，会分别在 5 秒和 30 秒后重试，超过五分钟的待发事件不再展示。系统接手时若进程崩溃，极少数情况下仍可能重复；系统接收成功也不能保证通知一定可见。Codex 轮询失败会逐步延长间隔。

**开发者入口**　[TypeScript 用例](scripts/api-example.mts) · [版本说明](CHANGELOG.md)。在源码目录运行 `npm test` 验证核心功能。运行 `npm ci --ignore-scripts` 安装锁定的开发工具，再用 `npm run test:types` 和 `npm run test:browser` 检查类型与离线交互。后者需要 Chrome。

[界面截图](docs/overview.png)

## Windows 快速上手

1. 确保本机有 Node.js 20 以上版本。双击 `Start-Windows.cmd`。它会启动本地监控并打开 [127.0.0.1:47327](http://127.0.0.1:47327/)。保留运行窗口，浏览器可以关闭。网页右上角可切换中文。
2. Codex 使用本机已登录的 Codex CLI。首次查询完成即可看到服务返回的额度窗口。
3. 如需 Claude Code，另开终端运行 `node cli.js claude`，或双击 `Claude-Session.cmd`。只有通过这个入口启动的会话会使用额度状态栏，全局配置保持原样。支持用量字段的订阅通常需要等到第一次模型响应后才有读数。
4. 点“测试提醒”验证系统通知权限。默认按已用 70%、85%、95%、100% 提醒。圆环展示剩余比例。可调整阈值、静音一小时或设置跨午夜免打扰。
5. 在监控窗口按 Ctrl+C 停止。退出本次 Claude 会话即可恢复平时的状态栏。程序没有设置开机启动或计划任务。

若需要从自己的工程目录启动 Claude Code，可以在 QuotaChime 目录执行 `npm install -g .`，然后切换到工程目录运行 `quotachime claude`。也可直接使用脚本的绝对路径。

## 命令行

```sh
node cli.js watch --open
node cli.js watch --interval 60 --port 47327
node cli.js watch --no-codex
node cli.js --once --json
node cli.js settings
node cli.js --demo
```

- 默认每 90 秒调用一次 [Codex 额度读取接口](https://learn.chatgpt.com/docs/app-server)，间隔可设为 30–1800 秒，手动查询间隔至少 15 秒。不会启动模型对话。若主窗口为 10,080 分钟，界面按周显示，不会把它解释为五小时额度。
- Claude Code 通过[状态栏](https://code.claude.com/docs/en/statusline)传入 `rate_limits`。监控每两秒读取本地快照。若订阅未提供该字段、未接入或会话空闲，数据可能缺失或过期。`settings` 会生成独立配置并打印路径，可用 [claude --settings](https://code.claude.com/docs/en/cli-reference) 手动加载。
- 读取失败或快照超过十分钟时会提示过期。到达重置时间后，需要新读数确认额度恢复。电脑休眠或监控中断时可能错过提醒。
- 每个周期同一阈值只提醒一次，跨过多个阈值时只提醒最高值。静音期间保留记录。Windows 使用 PowerShell 通知，macOS 使用 osascript，Linux 需要 notify-send。系统专注模式和权限会影响通知显示。

## 本地数据

独立网页 `docs/index.html` 只展示模拟数据，真实提醒需要运行监控。服务仅监听 127.0.0.1。默认数据目录 `~/.quotachime` 保存设置、每个窗口最近七天且最多 2,048 条采样、80 条提醒记录、去重状态以及 Claude 额度快照。不会保存状态栏传入的对话信息、路径或身份信息。每个账号使用单独的数据目录，切换时可在两个终端设置相同的 `QUOTACHIME_HOME` 后重启。

运行 `npm test` 进行本地协议与通知逻辑测试。修改源码后运行 `npm run build` 更新独立网页。[贡献说明](CONTRIBUTING.md) · [MIT 许可证](LICENSE)

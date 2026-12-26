# QuotaChime plugin

[Codex setup](https://huaflower2004.github.io/quotachime/?install=codex) · [Claude Code setup](https://huaflower2004.github.io/quotachime/?install=claude) · [中文安装说明](https://huaflower2004.github.io/quotachime/?lang=zh&install=codex) · [Privacy](PRIVACY.md)

The GitHub repository is its own marketplace. Adding it registers the source for this plugin. It does not install other tools in the collection. This is a self-hosted community distribution. Listings in the vendors' public directories require separate submission and review.

## Prerequisites

- Install Git, Node.js 20 or newer and a plugin-enabled client. Check `node --version` and `git --version` in your terminal. Use `codex plugin --help` or `claude plugin --help` to confirm that your client provides the commands below. Older clients may need an update.
- Use a trusted workspace and review the [server](agent/server.mjs), [tool implementations](agent/tools.mjs) and [skill](skills/quota-status/SKILL.md). No lifecycle hooks, scheduled jobs or token helpers are installed.
- A local Node process serves `quota_example` · `quota_status`. It runs over standard input and output. It also exposes a static HTML workspace and a short guide as read-only resources. The app has no runtime packages. No source compilation is needed.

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

Recent Claude Code versions also support the single command below in a chat.

```text
/plugin install quotachime --marketplace HuaFlower2004/quotachime
```

## Verify or update

Open a new session after installation. Check the command picker for `quotachime:quota-status`. Try asking “Show my last observed quota windows and point out stale readings.” The installer recognizes the skill and the server named `quotachime-tools`. The MCP process bounds incoming messages to 2 MiB and individual tool results to 192 KiB. Use the local CLI on larger inputs.

```sh
codex plugin list --marketplace odk-quotachime
claude plugin details quotachime@odk-quotachime
```

To refresh an existing source, use `codex plugin marketplace upgrade odk-quotachime` or `claude plugin marketplace update odk-quotachime`. For Claude Code, run `claude plugin update quotachime@odk-quotachime` and start a new session. Verify the installed version before use.

## Install from a downloaded marketplace

Download [quotachime-plugin-0.3.1.zip](https://github.com/HuaFlower2004/quotachime/releases/download/v0.3.1/quotachime-plugin-0.3.1.zip). Verify the release SHA-256 manifest and unzip it. Keep the two hidden marketplace directories and the complete plugins directory intact. From the folder containing the extracted directory, use either command pair below.

```sh
codex plugin marketplace add ./quotachime-plugin
codex plugin add quotachime@odk-quotachime
```

```sh
claude plugin marketplace add ./quotachime-plugin
claude plugin install quotachime@odk-quotachime
```

The extracted directory must remain available for local marketplace updates. Do not register both the Git and extracted versions with the same client at once. For a temporary Claude Code launch you can point `--plugin-dir` at `./quotachime-plugin/plugins/quotachime`.

## Remove the plugin

```sh
codex plugin remove quotachime@odk-quotachime
codex plugin marketplace remove odk-quotachime
```

```sh
claude plugin uninstall quotachime@odk-quotachime
claude plugin marketplace remove odk-quotachime
```

Removing an installation leaves files you exported on disk. The host's trust prompts and organization policies still apply. If a server is unavailable, first verify Node is on the host's PATH and restart the client. Avoid sharing credentials, logs containing prompts or account data in an issue.

## Build and audit

Edit `src/`, `skills/` and `agent/` in the repository root. Run `npm run build` followed by `npm run plugin:check` and `npm test`. `plugins/quotachime` is a generated, allowlisted copy. Never edit it directly. Use `claude plugin validate plugins/quotachime --strict --profile directory` for the directory checks exposed by Claude Code. A successful local check does not confer directory approval.

[OpenAI plugin packaging](https://developers.openai.com/plugins/build/plugins) · [Claude Code marketplaces](https://code.claude.com/docs/en/plugins/create-marketplace) · [MCP tools](https://modelcontextprotocol.io/specification/2025-11-25/server/tools)

## 中文速查

安装前确认已安装 Git、Node.js 20 以上版本及支持插件命令的客户端。上方每组命令只需选择所用客户端执行。在线方式从当前 GitHub 仓库添加独立市场。离线方式解压插件包后，在包含 `quotachime-plugin` 文件夹的目录运行本地安装命令，保留隐藏目录。重新打开会话即可选择 `quotachime:quota-status`。只使用一种市场来源。安装后客户端可启动本机只读服务，组织策略与工作区信任检查仍生效。

查看本地已保存的用量或演示两个时间窗口。插件不会自动启动后台轮询，真实通知需要运行本机监控。 这是开发者维护的独立市场，官方公共目录需平台另行审核。

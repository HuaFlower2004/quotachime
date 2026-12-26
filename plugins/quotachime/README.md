# QuotaChime for Codex and Claude Code

Read saved five-hour and weekly usage windows for Codex and Claude Code, spot old readings and compare the recent pace with the time left. The plugin can show synthetic data without signing in. Live notifications require the separate local watcher and a supported signed-in client. It only reports windows that the client supplies. A deadline alone cannot confirm a refill.

No account is needed for quota_example. Check that the response says sample. A real status query depends on a previously saved observation. Start the watcher separately if you need current usage or alerts.

The plugin provides a skill, local MCP tools and a bundled CLI. Node.js 20 or newer must be available on PATH. There is no package installation step, no background hook and no account sign-in at startup.

Try asking “Show my last observed quota windows and point out stale readings.” in an enabled session. For Claude Code, use `/quotachime:quota-status`. In Codex, select the plugin skill from the skills menu.

Inspect a [recorded walkthrough](https://huaflower2004.github.io/quotachime/walkthrough/) or open the static demo to try a synthetic example.

The tools work locally. Your host may send arguments and results to its service. Remove sensitive data before sharing inputs. [Support](https://huaflower2004.github.io/quotachime/support/) · [Software terms](https://huaflower2004.github.io/quotachime/terms/)

[Source and full documentation](https://github.com/HuaFlower2004/quotachime) · [Offline studio](docs/index.html) · [Privacy](PRIVACY.md)

```text
/plugin install quotachime --marketplace HuaFlower2004/quotachime
```

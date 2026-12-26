# QuotaChime

**Get a warning before you run out of Codex or Claude Code quota.** A local dashboard for rolling windows, reset times and independent desktop alerts. No browser cookies, token extraction or API keys.

**[Live demo](https://huaflower2004.github.io/quotachime/)** · [Download](https://github.com/HuaFlower2004/quotachime/releases/latest) · [简体中文](README.zh-CN.md) · [Standalone demo](docs/index.html) · [Codex input](examples/codex-response.json) · [Claude input](examples/claude-status.json)

**[Install for Codex](https://huaflower2004.github.io/quotachime/?lang=en&install=codex)** · **[Install for Claude Code](https://huaflower2004.github.io/quotachime/?lang=en&install=claude)** · [Plugin ZIP](https://github.com/HuaFlower2004/quotachime/releases/download/v0.3.1/quotachime-plugin-0.3.1.zip) · [Privacy](PRIVACY.md) · [Walkthrough and reproducible cases](https://huaflower2004.github.io/quotachime/walkthrough/)

![Synthetic five-hour and weekly usage in QuotaChime](docs/tour.gif)

### Use with a coding assistant

This repository is an independent marketplace for one plugin. Use a plugin-enabled client with Git and Node.js 20+ on PATH. Review the source, then run only the two commands for your client. The host may start the bundled read-only MCP process. No extra npm install is needed.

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

Start a new chat and try the matching command.

```text
Codex   $quotachime:quota-status Show my last observed quota windows and point out stale readings.
Claude  /quotachime:quota-status Show my last observed quota windows and point out stale readings.
```

Monitor a saved usage sample or check the synthetic dual-window walkthrough. The plugin never starts a poller in the background. Use the local watcher for live alerts. Available tools include `quota_example` · `quota_status`.

[Setup, offline install and removal](PLUGIN.md) · [Release notes](CHANGELOG.md)

Press `Ctrl+K` or `⌘K` for quick actions. Review a specific observation on the history slider and return to the latest sample with one click. Light and dark themes are available. The host may send tool arguments and replies to its service. Remove sensitive data first.

## Plan the rest of a session

Select a window under **Burn rate & forecast**. Compare recent usage in percentage points per hour with the rate you can sustain until the reset. The demo deliberately has one window on course to run out early.

1. Turn on advance warnings in **Alerts** and set a lead time between 1 and 240 minutes. This is opt-in. A warning needs two qualifying observations at least a minute apart and fires once per cycle.
2. Check the last observation and the rate range before acting. The estimate uses the median of pairwise slopes over the current uninterrupted cycle. It looks back at most one hour for shorter windows or six hours for day-scale windows. Four samples, fifteen minutes of coverage and at least a one-point change are required. A decrease, reset or gap over fifteen minutes cuts the history.
3. The range is the middle half of sample slopes. It describes recent variability. It should not be interpreted as a confidence interval. The warning requires even the lower quartile to exceed the sustainable rate. Forecasting is suppressed on stale readings, unavailable reset times and inadequate samples.

## Profiles, recovery and export

```sh
node cli.js --profile work watch --port 47328 --open
node cli.js --profile work claude
node cli.js --profile work doctor
node cli.js --profile work export > usage.csv
```

Use a separate terminal for each long-lived command. The profile flag comes first. A profile separates local state and alert preferences. It does not switch provider logins. Keep different accounts in different directories and use different ports for concurrent watchers.

A second writer cannot take over a running profile. The watcher flushes a temporary file, replaces the snapshot and retains the prior good state. A damaged primary file falls back to that snapshot. If both are invalid, keep the files for diagnosis and choose another profile. The diagnostic reads persisted state without contacting a provider. CSV timestamps are UTC.

Notification delivery is best effort. A failed attempt retries after 5 and 30 seconds, pending alerts expire after five minutes, and an interrupted OS handoff can produce a duplicate. A successful OS request cannot guarantee display. Codex failures use backoff up to 15 minutes or the explicitly configured interval, whichever is longer.

**For integrators** — [Typed API example](scripts/api-example.mts) · [Release notes](CHANGELOG.md). Core tests use `npm test`. In a source checkout, run `npm ci --ignore-scripts` to install pinned development tools. Run `npm run test:types` and `npm run test:browser` to check the public types and offline UI. Browser tests require Chrome.

[Still image](docs/overview.png)

## Start in two terminals

Use Node.js 20+. No dependency install is needed in a source checkout.

```sh
node cli.js watch --open
```

On Windows, double-click `Start-Windows.cmd` instead. Leave the watcher process running. Closing the browser is fine. The dashboard is at [127.0.0.1:47327](http://127.0.0.1:47327/). Use **Test alert** to confirm your operating system can display a notification.

Codex uses your existing CLI login. To connect Claude Code, launch one session in a second terminal from the directory where you want Claude to work.

```sh
# After installing QuotaChime from its local checkout with npm install -g .
quotachime claude
```

Or run `node /path/to/quotachime/cli.js claude`. Windows users can launch `Claude-Session.cmd`. This replaces the status line for **that session**. It does not edit global settings. Sessions opened in the usual way won't send reports. Wait for the first assistant response.

## What a reading means

- **Codex** calls [account/rateLimits/read](https://learn.chatgpt.com/docs/app-server) over the installed Codex CLI's stdio app server. It never starts a model turn. The default poll is 90 seconds. Only the returned Codex bucket is shown. A 10,080-minute primary window is weekly. It does not imply a 5-hour window.
- **Claude Code** sends [status-line rate limits](https://code.claude.com/docs/en/statusline) on supported plans after the first response. The relay discards everything except the usage percentages, durations, reset timestamps and local observation time. The watcher checks the relay file every two seconds. Idle sessions may stop receiving fresh readings.
- **Stale** means the last update failed or the observation is more than ten minutes old. An elapsed timer does not create an artificial 0% observation. A reset alert reports a deadline, not confirmation of restored capacity.
- Alerts fire on **percent used**. Defaults are 70, 85, 95 and 100. The rings show **percent remaining**. Only the highest newly crossed threshold fires per window. Mute for one hour or set quiet hours, including across midnight. Muted events remain in the log. Missing an alert while the computer sleeps is possible.

## Other commands

```sh
node cli.js --once --json
node cli.js watch --interval 60 --port 47327
node cli.js watch --no-codex
node cli.js --demo
node cli.js --codex-file examples/codex-response.json
node cli.js settings
```

`settings` prints the path of an isolated [Claude session settings file](https://code.claude.com/docs/en/cli-reference). Use `claude --settings PATH` for the same integration. `--interval` accepts 30–1800 seconds. Manual refresh has a 15-second cooldown. On the static HTML page, all data is simulated and no notifications are sent.

## Operations and privacy

The watcher binds only to 127.0.0.1 and requires same-origin dashboard requests. Use one watcher and one account per data directory. `~/.quotachime` stores preferences, at most seven days or 2,048 samples per window, 80 recent alerts, deduplication state and the Claude relay. Set `QUOTACHIME_HOME` in both terminals to isolate profiles. Restart after changing accounts. Use a fresh directory if history should stay separate.

Windows uses PowerShell toast notifications, macOS uses osascript, and Linux needs notify-send. OS permissions and focus modes still apply. Console and dashboard history remain available if a notification cannot be displayed. No login item or scheduled task is installed. Press Ctrl+C to stop the watcher. Quit the bridged Claude session to restore normal status-line behavior.

Run `npm test` for the offline protocol, clock, and loopback tests. `npm run build` regenerates the standalone demo. [Contributing](CONTRIBUTING.md) · [MIT](LICENSE)

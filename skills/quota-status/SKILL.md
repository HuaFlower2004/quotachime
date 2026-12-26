---
name: quota-status
description: Check Codex or Claude Code subscription usage, remaining five-hour and weekly quota, or forecasted exhaustion. 额度、重置时间、剩余用量。
---

# QuotaChime

Read the most recent local quota snapshot with `quota_status` when the user asks about remaining quota or reset time. Use `quota_example` only for an explicitly labeled simulation. Never infer a five-hour allowance from weekly data, context length or token counts.

Report each provider's returned windows, observation age and local reset time. Distinguish the usage percentage from the remaining percentage. An elapsed deadline needs a fresh reading. Label any extrapolation as an estimate.

If a fresh reading is requested, explain that `node "<root>/cli.js" --once --json` calls the user's signed-in Codex CLI and reads the latest Claude relay. Run it only in that context. For live notifications, show `node "<root>/cli.js" watch --open`. A separate `node "<root>/cli.js" claude` session supplies supported Claude status-line readings. Do not replace global status lines, inspect auth files or start a persistent process unless requested.

The plugin root `<root>` is two directories above this SKILL.md. Resolve it from the installed skill path. The bundled CLI needs Node.js 20+. Use ordinary user-approved local commands when MCP is unavailable.

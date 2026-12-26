#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { fromCodex, demoState, ingest, label, statusOf, newState } from './src/core.js';
import { importClaude, readCodex, relay, setting, findTool, dataDir } from './src/sources.js';
import { storeFor } from './src/storage.js';
import { forecast, historyCSV } from './src/core.js';
import { watch } from './src/watch.js';
import { openDashboard } from './src/notify.js';

const usage = `QuotaChime · local usage-window alerts
  quotachime watch --open             dashboard plus desktop notifications
  quotachime watch --no-codex         Claude bridge only
  quotachime claude [args...]         launch a single Claude Code session with the quota status line
  quotachime settings                 write a session settings file, print its path
  quotachime relay                    accept one Claude status-line JSON on stdin
  quotachime --once --json            query Codex and read the latest Claude snapshot
  quotachime doctor                   show last stored source health (no network)
  quotachime export                   write local history as CSV to stdout
  quotachime --profile work watch     isolate state, preferences and Claude relay
  quotachime --demo                   print synthetic data with no provider calls
  quotachime --codex-file input.json  inspect an exported RPC result offline

  --port 47327   --interval 90 (seconds, 30..1800)
Set QUOTACHIME_HOME to change the per-user data directory. Ctrl+C stops the watcher.`;
const cli = fileURLToPath(import.meta.url);
function format(rows) {
  return rows
    .map((w) => label(w.minutes) + ' ' + Number((100 - w.used).toFixed(1)) + '% left')
    .join(' · ');
}
async function main() {
  const argv = process.argv.slice(2);
  let dir = dataDir(),
    profile = 'default';
  if (argv[0] === '--profile') {
    argv.shift();
    profile = argv.shift();
    if (!profile || !/^[A-Za-z0-9_-]{1,40}$/.test(profile)) throw Error('Invalid profile name.');
    if (profile !== 'default') dir = join(dir, 'profiles', profile);
  } else if (argv[0] === '--profile-dir') {
    if (argv.length !== 3 || argv[2] !== 'relay') throw Error('Internal bridge option.');
    dir = resolve(argv[1]);
    argv.splice(0, 2);
  }
  if (argv[0] === 'claude') {
    const [bin, ...args] = findTool('claude');
    const proc = spawn(bin, [...args, '--settings', setting(cli, dir), ...argv.slice(1)], {
      stdio: 'inherit',
    });
    proc.on('error', () => {
      console.error('Could not start Claude Code.');
      process.exitCode = 1;
    });
    proc.on('exit', (code) => {
      process.exitCode = code ?? 1;
    });
    return;
  }
  const options = {};
  for (const k of ['demo', 'json', 'once', 'open', 'help', 'no-codex'])
    options[k] = { type: 'boolean' };
  for (const k of ['interval', 'port', 'codex-file']) options[k] = { type: 'string' };
  const { values: v, positionals: args } = parseArgs({
    args: argv,
    options,
    allowPositionals: true,
  });
  if (v.help || process.argv.length === 2) return console.log(usage);
  if (args.length > 1) throw Error('Use one command.');
  if (args[0] === 'settings') return console.log(setting(cli, dir));
  if (['doctor', 'export'].includes(args[0])) {
    const { state, recovered } = storeFor(dir);
    if (args[0] === 'export') return process.stdout.write(historyCSV(state));
    const windows = Object.values(state.windows).map((w) => ({
      ...w,
      status: statusOf(state, w),
      forecast: forecast(state, w),
    }));
    return console.log(
      JSON.stringify(
        {
          profile,
          recovered,
          health: state.health,
          windows,
          pending: state.events.filter((e) => e.delivery === 'pending').length,
          failed: state.events.filter((e) => e.delivery === 'failed').length,
        },
        null,
        2,
      ),
    );
  }
  if (args[0] === 'relay') {
    const rows = relay(readFileSync(0, 'utf8'), dir);
    return console.log(
      rows.length ? 'Claude · ' + format(rows) : 'Claude · waiting for quota data',
    );
  }
  if (args[0] === 'watch') {
    const port = Number(v.port ?? 47327),
      interval = Number(v.interval ?? 90);
    if (
      !Number.isInteger(port) ||
      port < 1024 ||
      port > 65535 ||
      !Number.isInteger(interval) ||
      interval < 30 ||
      interval > 1800
    )
      throw Error('Invalid port or interval.');
    const watcher = await watch({ port, interval, codex: !v['no-codex'], dir, profile });
    console.log('QuotaChime · http://127.0.0.1:' + port + '/ · Ctrl+C to stop');
    if (v.open) openDashboard(port);
    for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => watcher.close());
    return;
  }
  if (args.length || (!v.once && !v.demo && !v['codex-file']))
    throw Error('Use --help to see available commands.');
  let state = newState();
  if (v.demo) state = demoState();
  else if (v['codex-file']) {
    const input = JSON.parse(readFileSync(v['codex-file'], 'utf8'));
    ingest(state, 'codex', fromCodex(input.result ?? input));
  } else {
    if (!v['no-codex']) {
      try {
        ingest(state, 'codex', await readCodex());
      } catch (e) {
        ingest(state, 'codex', [], undefined, e.message);
      }
    }
    const c = importClaude(dir);
    if (c) ingest(state, 'claude', c.rows, c.at);
  }
  const windows = Object.values(state.windows).map((w) => ({ ...w, status: statusOf(state, w) }));
  if (v.json)
    return console.log(JSON.stringify({ demo: !!v.demo, windows, health: state.health }, null, 2));
  if (v.demo) console.log('SYNTHETIC DEMO');
  for (const name of ['codex', 'claude']) {
    const rows = windows.filter((w) => w.provider === name);
    if (!rows.length) console.log(name, '·', state.health[name]?.error || 'waiting for a sample');
    for (const w of rows)
      console.log(
        name,
        format([w]),
        w.status,
        w.reset ? new Date(w.reset * 1000).toLocaleString() : 'reset unknown',
      );
  }
}
main().catch((e) => {
  console.error('quotachime:', e instanceof SyntaxError ? 'Invalid JSON.' : e.message);
  process.exitCode = 1;
});

import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { dirname, delimiter, join, isAbsolute, resolve } from 'node:path';
import {
  readFileSync,
  writeFileSync,
  renameSync,
  mkdirSync,
  existsSync,
  openSync,
  fsyncSync,
  closeSync,
  unlinkSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { fromCodex, fromClaude, nowSec } from './core.js';

export const dataDir = () => resolve(process.env.QUOTACHIME_HOME || join(homedir(), '.quotachime'));
export function save(file, body) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + '.' + randomUUID() + '.tmp';
  const handle = openSync(tmp, 'wx', 0o600);
  try {
    try {
      writeFileSync(handle, JSON.stringify(body));
      fsyncSync(handle);
    } finally {
      closeSync(handle);
    }
    renameSync(tmp, file);
  } catch (error) {
    try {
      unlinkSync(tmp);
    } catch {}
    throw error;
  }
}
export function read(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw Error('Cannot read ' + file);
  }
}

// Only the documented limit windows leave this process. Never write the stdin payload.
export function relay(raw, dir = dataDir(), at = nowSec()) {
  if (raw.length > 2_000_000) throw Error('Status payload too large.');
  const rows = fromClaude(JSON.parse(raw), at);
  if (rows.length) save(join(dir, 'claude.json'), { at, rows });
  return rows;
}
export function importClaude(dir = dataDir(), now = nowSec()) {
  const source = read(join(dir, 'claude.json'));
  if (
    !source ||
    !Number.isSafeInteger(source.at) ||
    source.at > now + 60 ||
    !Array.isArray(source.rows)
  )
    return null;
  return {
    at: source.at,
    rows: source.rows.filter((r) => r?.provider === 'claude' && [300, 10080].includes(r.minutes)),
  };
}
export function setting(cli, dir = dataDir()) {
  // Claude runs status-line commands in a shell. Quote paths, never concatenate user arguments.
  function quote(value) {
    const path = process.platform === 'win32' ? value.replaceAll('\\', '/') : value;
    if (/[\r\n\0]/.test(path)) throw Error('Unsupported launcher path.');
    return "'" + path.replaceAll("'", "'\\''") + "'";
  }
  const command =
    quote(process.execPath) +
    ' ' +
    quote(resolve(cli)) +
    ' --profile-dir ' +
    quote(resolve(dir)) +
    ' relay';
  const file = join(dir, 'claude-session.json');
  save(file, { statusLine: { type: 'command', command, padding: 0 } });
  return file;
}

export function findTool(name) {
  if (process.platform !== 'win32') return [name];
  for (const dir of (process.env.PATH || '').split(delimiter)) {
    if (!isAbsolute(dir)) continue;
    const binary = join(dir, name + '.exe');
    if (existsSync(binary)) return [binary];
    const pkg =
      name === 'codex' ? '@openai/codex/bin/codex.js' : '@anthropic-ai/claude-code/cli.js';
    const script = join(dir, 'node_modules', pkg);
    if (existsSync(script)) return [process.execPath, script];
  }
  throw Error('not-installed');
}

// One read-only Codex RPC. No thread/start, prompt, model invocation or auth-file access.
export async function readCodex({ command = findTool('codex'), timeout = 20000 } = {}) {
  const [bin, ...args] = command;
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, [...args, 'app-server', '--stdio'], {
      cwd: homedir(),
      stdio: ['pipe', 'pipe', 'ignore'],
      windowsHide: true,
    });
    const lines = createInterface({ input: proc.stdout, crlfDelay: Infinity });
    let done = false,
      ready = false;
    const timer = setTimeout(() => finish('timeout'), timeout);
    function finish(error, result) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      lines.close();
      proc.stdin.end();
      const stop = setTimeout(() => {
        if (proc.exitCode === null) proc.kill();
      }, 2000);
      stop.unref();
      proc.once('exit', () => clearTimeout(stop));
      if (error) reject(Error(error));
      else resolve(fromCodex(result));
    }
    proc.on('error', () => finish('not-installed'));
    proc.on('close', () => finish('disconnected'));
    proc.stdin.on('error', () => finish('disconnected'));
    function send(body) {
      proc.stdin.write(JSON.stringify(body) + '\n');
    }
    lines.on('line', (line) => {
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        return;
      }
      if (msg.id === 1 && !ready) {
        if (msg.error) return finish('initialization');
        ready = true;
        send({ method: 'initialized' });
        send({ id: 2, method: 'account/rateLimits/read' });
      } else if (msg.id === 2 && ready) {
        if (msg.error) return finish('account');
        finish(null, msg.result);
      }
    });
    send({
      id: 1,
      method: 'initialize',
      params: {
        clientInfo: { name: 'quotachime', title: 'QuotaChime', version: '0.3.0' },
        capabilities: null,
      },
    });
  });
}

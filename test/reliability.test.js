import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { setImmediate as defer } from 'node:timers/promises';
import {
  forecast,
  ingest,
  pulse,
  preferences,
  newState,
  historyCSV,
  fromClaude,
  fromCodex,
} from '../src/core.js';
import { acquire, validateState, outbox, storeFor } from '../src/storage.js';
import { watch } from '../src/watch.js';

const start = 1800000000;
function add(s, i, used = 45 + i * 5, reset = start + 7200) {
  const at = start + 300 * i;
  ingest(
    s,
    'claude',
    fromClaude({ rate_limits: { five_hour: { used_percentage: used, resets_at: reset } } }, at),
    at,
  );
}
function sample(n = 9) {
  const s = newState();
  for (let i = 0; i < n; i++) add(s, i);
  return s;
}
function dir(t) {
  const file = mkdtempSync(join(tmpdir(), 'quota-cycle-'));
  t.after(() => rmSync(file, { force: true, recursive: true }));
  return file;
}
const current = (s, now) => forecast(s, s.windows['claude-300'], now);

test('a fresh provider sample at the deadline does not swallow a reset timer', () => {
  for (const timerFirst of [true, false]) {
    const s = newState(),
      events = [];
    add(s, 0, 20, start + 300);
    pulse(s, start);
    if (timerFirst) events.push(...pulse(s, start + 300));
    add(s, 1, 3, start + 18300);
    events.push(...pulse(s, start + 300), ...pulse(s, start + 301));
    assert.equal(events.length, 1);
    assert.equal(events[0].kind, 'reset');
    assert.equal(!!events[0].confirmed, !timerFirst);
  }
});

test('slope uses the current uninterrupted reset period and quantifies rate and runway', () => {
  const s = sample(),
    t = start + 2400;
  const f = current(s, t);
  assert.equal(f.rate, 60);
  assert.equal(f.minutes, 15);
  assert.equal(f.risk, true);
  assert.ok(f.low > f.allowance);
  assert.equal(current(s, t + 601).reason, 'stale');
  add(s, 9, 3, start + 12000);
  assert.equal(current(s, t + 300).reason, 'warming');
  add(s, 15, 21, start + 12000);
  assert.equal(current(s, start + 4500).reason, 'warming');
});
test('missing windows, flat series, stale data and large jumps never generate synthetic measurements', () => {
  const s = newState();
  for (let i = 0; i < 100; i++) {
    add(s, i, 4, start + 50000);
  }
  assert.equal(current(s, start + 29700).reason, 'flat');
  add(s, 100, 6, null);
  assert.equal(current(s, start + 30000).reason, 'no-reset');
  ingest(
    s,
    'claude',
    fromClaude({ rate_limits: { seven_day: { used_percentage: 1 } } }),
    start + 30001,
  );
  assert.equal(s.windows['claude-300'], undefined);
  assert.ok(historyCSV(s, start + 30001).includes('claude,300'));
});
test('early warning needs two independent qualifying readings and fires once per period', () => {
  const s = sample(7);
  s.settings = preferences(s.settings, { levels: [100], forecastMinutes: 40 });
  const t = start + 1800;
  assert.equal(pulse(s, t).length, 0);
  assert.equal(pulse(s, t + 90).length, 0);
  add(s, 7);
  assert.equal(pulse(s, t + 300)[0].kind, 'pace');
  add(s, 8);
  assert.equal(pulse(s, t + 600).length, 0);
  assert.throws(() => preferences(s.settings, { forecastMinutes: 250 }));
});
test('one profile gets one writer, released cleanly and after failed binds', async (t) => {
  const path = dir(t);
  const lock = acquire(path);
  assert.throws(() => acquire(path), /watcher/);
  lock();
  lock();
  const other = dir(t);
  const w = await watch({ port: 0, dir: path, codex: false });
  try {
    await assert.rejects(watch({ port: w.port, dir: other, codex: false }), /EADDRINUSE/);
    acquire(other)();
  } finally {
    await w.close();
  }
  assert.ok(!existsSync(join(path, 'watch.pid')));
});
test('bad state falls back to a known good checkpoint without trusting unvalidated data', (t) => {
  const path = dir(t),
    store = storeFor(path);
  add(store.state, 0);
  store.flush();
  add(store.state, 1);
  store.flush();
  writeFileSync(join(path, 'state.json'), '{incomplete');
  const restored = storeFor(path);
  assert.equal(restored.recovered, true);
  assert.equal(restored.state.windows['claude-300'].used, 45);
  restored.state.history['claude-300'][0].used = 'garbage';
  assert.throws(() => validateState(restored.state));
  writeFileSync(join(path, 'last-good.json'), 'null');
  assert.throws(() => storeFor(path), /No valid/);
});
test('disk and notifier failures retry in bounded order without losing a transition', async () => {
  const state = sample();
  let now = start + 2400,
    broken = true,
    tries = 0;
  const store = {
    state,
    flush() {
      if (broken) throw Error('ENOSPC');
    },
  };
  const queue = outbox(
    store,
    async () => {
      tries++;
      return tries === 3;
    },
    () => now,
  );
  const list = pulse(state, now);
  assert.equal(queue.commit(list, true), false);
  assert.equal(tries, 0);
  broken = false;
  queue.commit([], false);
  await defer();
  assert.equal(tries, 1);
  now += 4;
  queue.commit([], false);
  await defer();
  assert.equal(tries, 1);
  now += 1;
  queue.commit([], false);
  await defer();
  assert.equal(tries, 2);
  now += 30;
  queue.commit([], false);
  await defer();
  assert.equal(tries, 3);
  assert.equal(state.events[0].delivery, 'requested');
  queue.stop();
});
test('a stale pending alert expires rather than appearing after hours of sleep', async () => {
  const state = sample(),
    list = pulse(state, start + 2400);
  let tries = 0;
  const q = outbox(
    { state, flush() {} },
    () => {
      tries++;
      return true;
    },
    () => start + 2900,
  );
  q.commit(list, true);
  await defer();
  assert.equal(tries, 0);
  assert.equal(list[0].delivery, 'expired');
  q.stop();
});
test('profile-scoped settings, doctor and CSV do not need remote access', (t) => {
  const root = dir(t);
  const run = (...args) =>
    execFileSync(process.execPath, ['cli.js', '--profile', 'work', ...args], {
      encoding: 'utf8',
      env: { ...process.env, QUOTACHIME_HOME: root },
    });
  const cfg = JSON.parse(readFileSync(run('settings').trim(), 'utf8'));
  assert.match(cfg.statusLine.command, /profiles.*work/);
  assert.equal(JSON.parse(run('doctor')).profile, 'work');
  assert.match(run('export'), /^provider,window_minutes/);
  assert.equal(existsSync(join(root, 'claude-session.json')), false);
});
test('same-second samples are coalesced and identities never merge between providers', () => {
  const state = sample(3);
  add(state, 2, 75);
  assert.equal(state.history['claude-300'].length, 3);
  ingest(
    state,
    'codex',
    fromCodex({ rateLimits: { primary: { windowDurationMins: 300, usedPercent: 10 } } }),
    start,
  );
  assert.equal(Object.keys(state.windows).length, 2);
});
test('stale preference revisions cannot overwrite another browser tab', async (t) => {
  const w = await watch({ port: 0, dir: dir(t), codex: false });
  const origin = 'http://127.0.0.1:' + w.port;
  const headers = { 'X-QuotaChime': 'dashboard', origin };
  const post = () =>
    fetch(origin + '/api/preferences', {
      method: 'POST',
      headers,
      body: JSON.stringify({ revision: 0, levels: [88] }),
    });
  try {
    assert.equal((await post()).status, 200);
    assert.equal((await post()).status, 409);
    const csv = await fetch(origin + '/api/history', { headers });
    assert.match(await csv.text(), /observed_utc/);
  } finally {
    await w.close();
  }
});

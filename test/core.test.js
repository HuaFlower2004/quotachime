import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fromClaude,
  fromCodex,
  newState,
  ingest,
  statusOf,
  pulse,
  quiet,
  preferences,
  examples,
  demoState,
} from '../src/core.js';

const start = 1750000000;
function put(s, used, at = start, reset = start + 5000) {
  const rows = fromClaude(
    { rate_limits: { five_hour: { used_percentage: used, resets_at: reset } } },
    at,
  );
  ingest(s, 'claude', rows, at);
}
test('weekly-only accounts never masquerade as five-hour data', () => {
  const weekly = { primary: { usedPercent: 17, windowDurationMins: 10080, resetsAt: start + 900 } };
  const rows = fromCodex({
    rateLimits: examples['codex-response.json'].rateLimits,
    rateLimitsByLimitId: { codex: weekly },
  });
  assert.deepEqual(
    rows.map((w) => w.id),
    ['codex-10080'],
  );
  assert.deepEqual(fromCodex({ rateLimits: { ...weekly, limitId: 'other' } }), []);
});
test('absent, malformed and null usage values remain unavailable', () => {
  assert.deepEqual(fromClaude({ context_window: { used_percentage: 50 } }), []);
  for (const x of [null, -1, 101, '12', NaN])
    assert.deepEqual(fromClaude({ rate_limits: { five_hour: { used_percentage: x } } }), []);
  assert.equal(fromClaude({ rate_limits: { five_hour: { used_percentage: 0 } } })[0].used, 0);
});
test('catch the highest newly crossed threshold once including after a restart', () => {
  let state = newState();
  put(state, 69);
  assert.equal(pulse(state, start).length, 0);
  put(state, 86, start + 15);
  assert.deepEqual(
    pulse(state, start + 15).map((e) => e.level),
    [85],
  );
  state = JSON.parse(JSON.stringify(state));
  put(state, 84, start + 25);
  assert.equal(pulse(state, start + 25).length, 0);
  put(state, 87, start + 26, start + 5010);
  assert.equal(pulse(state, start + 26).length, 0);
  put(state, 99, start + 27);
  assert.equal(pulse(state, start + 27)[0].level, 95);
});
test('deadlines fire once and preserve observed usage', () => {
  const s = newState();
  put(s, 71, start, start + 100);
  const w = s.windows['claude-300'];
  pulse(s, start);
  assert.equal(pulse(s, start + 100)[0].kind, 'reset');
  assert.equal(pulse(s, start + 101).length, 0);
  assert.equal(statusOf(s, w, start + 101), 'elapsed');
  assert.equal(w.used, 71);
  put(s, 72, start + 102, start + 18100);
  assert.equal(pulse(s, start + 102)[0].level, 70);
});
test('stale and out-of-order data do not fire threshold alerts', () => {
  const s = newState();
  put(s, 97);
  put(s, 10, start - 1);
  assert.equal(s.windows['claude-300'].used, 97);
  assert.equal(pulse(s, start + 601).length, 0);
  ingest(s, 'claude', [], start + 602, 'disconnected');
  assert.equal(statusOf(s, s.windows['claude-300'], start + 602), 'stale');
});
test('quiet hours span midnight, muted events remain visible', () => {
  const s = newState();
  s.settings = preferences(s.settings, { levels: [85, 80, 80], quietStart: 22, quietEnd: 7 });
  assert.deepEqual(s.settings.levels, [80, 85]);
  for (const h of [23, 0, 6, 8, 20])
    assert.equal(
      quiet(s.settings, new Date(2026, 5, 12, h).getTime() / 1000),
      [23, 0, 6].includes(h),
    );
  assert.throws(() => preferences(s.settings, { levels: [120] }));
  assert.throws(() => preferences(s.settings, { quietEnd: null }));
  s.settings.muteUntil = start + 60;
  put(s, 89);
  assert.equal(pulse(s, start)[0].muted, true);
  assert.equal(pulse(s, start + 61).length, 0);
});
test('independent usage windows have distinct histories', () => {
  const s = demoState(start);
  assert.equal(Object.keys(s.windows).length, 4);
  assert.equal(s.history['codex-300'].length, 36);
  assert.equal(s.events.length, 1);
});

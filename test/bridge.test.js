import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { relay, importClaude, readCodex, setting } from '../src/sources.js';
import { fromCodex, examples, nowSec } from '../src/core.js';
import { watch } from '../src/watch.js';

function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'quotachime test '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test('the bridge writes only limit windows to an isolated data directory', (t) => {
  const dir = temp(t);
  const input = {
    ...examples['claude-status.json'],
    session_id: 'PRIVATE',
    transcript_path: 'PRIVATE',
  };
  relay(JSON.stringify(input), dir, 123);
  const data = importClaude(dir, 130);
  assert.equal(data.rows[0].used, 41.5);
  assert.doesNotMatch(
    readFileSync(join(dir, 'claude.json'), 'utf8'),
    /PRIVATE|session_id|transcript/,
  );
  assert.equal(importClaude(dir, 0), null);
  const conf = JSON.parse(readFileSync(setting(join(dir, 'test cli.js'), dir)));
  assert.deepEqual(Object.keys(conf), ['statusLine']);
  assert.match(conf.statusLine.command, /relay$/);
});
test('Codex RPC sends only initialize, initialized, and account/rateLimits/read', async (t) => {
  const dir = temp(t),
    fake = join(dir, 'fake.cjs');
  writeFileSync(
    fake,
    `const lines=require('node:readline').createInterface({input:process.stdin});let ready=false;
 lines.on('line',l=>{const m=JSON.parse(l);
 if(m.method==='initialize')console.log(JSON.stringify({id:m.id,result:{}}));
 else if(m.method==='initialized')ready=true;
 else if(m.method==='account/rateLimits/read'&&ready)console.log(JSON.stringify({id:m.id,result:${JSON.stringify(examples['codex-response.json'])}}));
 else process.exit(1);
 });`,
  );
  const result = await readCodex({ command: [process.execPath, fake] });
  assert.deepEqual(
    result.map((x) => x.minutes),
    [300, 10080],
  );
});
test('dashboard enforces origin, mask data and deduplicate delivered events across restarts', async (t) => {
  const dir = temp(t),
    delivered = [];
  const reader = async () =>
    fromCodex({
      rateLimits: {
        primary: { usedPercent: 98, windowDurationMins: 300, resetsAt: nowSec() + 2000 },
      },
    });
  const opts = {
    dir,
    port: 0,
    reader,
    deliver: async (msg) => {
      delivered.push(msg);
      return true;
    },
  };
  const app = await watch(opts);
  try {
    const url = 'http://127.0.0.1:' + app.port,
      headers = { 'X-QuotaChime': 'dashboard' };
    assert.match(await (await fetch(url)).text(), /name="quotachime"/);
    assert.equal((await fetch(url + '/api/state')).status, 403);
    const state = await (await fetch(url + '/api/state', { headers })).json();
    assert.equal(state.windows['codex-300'].used, 98);
    assert.equal(delivered.length, 1);
    const post = (origin, settings) =>
      fetch(url + '/api/preferences', {
        method: 'POST',
        headers: { ...headers, origin },
        body: JSON.stringify(settings),
      });
    assert.equal((await post('https://example.org', { levels: [50] })).status, 403);
    assert.equal((await post(url, { levels: [300] })).status, 400);
    assert.equal((await post(url, { levels: [95] })).status, 200);
  } finally {
    await app.close();
  }
  const again = await watch(opts);
  try {
    const headers = { 'X-QuotaChime': 'dashboard' };
    await fetch('http://127.0.0.1:' + again.port + '/api/state', { headers });
    assert.equal(delivered.length, 1);
  } finally {
    await again.close();
  }
});

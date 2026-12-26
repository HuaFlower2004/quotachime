import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { ingest, nowSec, pulse, preferences, describe, historyCSV, quiet } from './core.js';
import { dataDir, readCodex, importClaude } from './sources.js';
import { notify } from './notify.js';
import { acquire, storeFor, outbox } from './storage.js';

export async function watch({
  port = 47327,
  dir = dataDir(),
  interval = 90,
  codex = true,
  reader = readCodex,
  deliver = notify,
  profile = 'default',
} = {}) {
  const unlock = acquire(dir);
  try {
    const store = storeFor(dir);
    const { state } = store;
    const boot = nowSec();
    let busy = false,
      last = 0,
      closed = false,
      attempts = 0,
      nextPoll = 0,
      lastTest = 0;
    let settingsRevision = 0;
    const page = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8').replace(
      '<!-- local-server -->',
      '<meta name="quotachime" content="local">',
    );
    const queue = outbox(store, async (event) => {
      if (
        !state.settings.desktop ||
        quiet(state.settings, nowSec()) ||
        state.health[event.provider]?.error === 'disabled'
      ) {
        event.muted = true;
        return true;
      }
      return deliver(describe(event, state.settings.lang === 'zh'));
    });
    function commit(dirty = false) {
      const due = pulse(state);
      for (const event of due)
        console.log(new Date().toLocaleTimeString(), describe(event, state.settings.lang === 'zh'));
      return queue.commit(due, dirty);
    }
    function tick() {
      if (closed) return;
      let dirty = false;
      try {
        const local = importClaude(dir);
        const prior = state.health.claude;
        if (
          local &&
          (!prior ||
            local.at > prior.at ||
            (local.at === prior.at &&
              local.rows.some(
                (w) =>
                  state.windows[w.id]?.used !== w.used || state.windows[w.id]?.reset !== w.reset,
              )))
        ) {
          ingest(state, 'claude', local.rows, local.at);
          dirty = true;
        }
      } catch {
        if (state.health.claude?.error !== 'bridge') {
          ingest(state, 'claude', [], nowSec(), 'bridge');
          dirty = true;
        }
      }
      commit(dirty);
    }
    async function refresh(force = false) {
      if (!codex || closed || busy || nowSec() < (force ? last + 15 : nextPoll)) return false;
      busy = true;
      last = nowSec();
      let rows = [],
        error = null;
      try {
        rows = await reader();
      } catch (e) {
        error = ['account', 'timeout', 'not-installed', 'disconnected', 'initialization'].includes(
          e.message,
        )
          ? e.message
          : 'account';
      }
      busy = false;
      if (!closed) {
        ingest(state, 'codex', rows, nowSec(), error);
        attempts = error ? attempts + 1 : 0;
        nextPoll =
          nowSec() + Math.max(interval, Math.min(900, interval * 2 ** Math.min(attempts, 4)));
        commit(true);
      }
      return true;
    }
    const server = createServer(async (req, res) => {
      const address = server.address();
      if (!address) {
        res.destroy();
        return;
      }
      const origin = 'http://127.0.0.1:' + address.port;
      const respond = (code, value, html = false) => {
        res.writeHead(code, {
          'Content-Type': html ? 'text/html; charset=utf-8' : 'application/json',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
          'Referrer-Policy': 'no-referrer',
          'Cross-Origin-Resource-Policy': 'same-origin',
        });
        res.end(html ? value : JSON.stringify(value));
      };
      if (
        'http://' + req.headers.host !== origin ||
        (req.headers.origin && req.headers.origin !== origin)
      )
        return respond(403, { error: 'Origin' });
      const route = req.url.split('?')[0];
      if (req.method === 'GET' && route === '/') return respond(200, page, true);
      if (req.headers['x-quotachime'] !== 'dashboard')
        return respond(403, { error: 'Dashboard required' });
      if (req.method === 'GET' && route === '/api/history') {
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Disposition': 'attachment; filename=usage.csv',
          'X-Content-Type-Options': 'nosniff',
        });
        return res.end(historyCSV(state));
      }
      if (req.method === 'GET' && route === '/api/state')
        return respond(200, {
          ...state,
          history: Object.fromEntries(
            Object.entries(state.history).map(([k, v]) => [k, v.slice(-300)]),
          ),
          busy,
          interval,
          codex,
          profile,
          boot,
          settingsRevision,
          nextPoll,
          failures: attempts,
          storageError: queue.error,
          recovered: store.recovered,
        });
      if (req.method !== 'POST' || req.headers.origin !== origin)
        return respond(405, { error: 'POST from dashboard required' });
      try {
        if (route === '/api/preferences') {
          let raw = '';
          for await (const buf of req) {
            raw += buf;
            if (raw.length > 2048) return respond(413, { error: 'Too large' });
          }
          const input = JSON.parse(raw);
          if (input.revision !== undefined && input.revision !== settingsRevision)
            return respond(409, { error: 'Settings changed in another tab.' });
          const settings = preferences(state.settings, input);
          const prior = state.settings;
          state.settings = settings;
          if (!queue.commit([], true)) {
            state.settings = prior;
            return respond(503, { error: 'Storage unavailable.' });
          }
          settingsRevision++;
          commit();
          return respond(200, { ...settings, revision: settingsRevision });
        }
        if (route === '/api/refresh') {
          tick();
          return respond(200, { started: await refresh(true) });
        }
        if (route === '/api/test') {
          if (nowSec() - lastTest < 5) return respond(429, { error: 'Wait before testing again.' });
          lastTest = nowSec();
          return respond(200, {
            sent: await deliver(
              state.settings.lang === 'zh' ? '桌面提醒测试' : 'Test notification',
            ),
          });
        }
        return respond(404, { error: 'Unknown endpoint' });
      } catch {
        return respond(400, { error: 'Check the settings or local data directory.' });
      }
    });
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', resolve);
    });
    if (!codex) ingest(state, 'codex', [], nowSec(), 'disabled');
    function loop() {
      tick();
      refresh().catch(() => console.error('Cannot save usage data.'));
    }
    process.once('exit', unlock);
    loop();
    const timer = setInterval(loop, 2000);
    return {
      port: server.address().port,
      close: async () => {
        if (closed) return;
        closed = true;
        clearInterval(timer);
        queue.stop();
        await new Promise((resolve) => {
          server.close(resolve);
          server.closeAllConnections();
        });
        process.removeListener('exit', unlock);
        unlock();
      },
    };
  } catch (error) {
    unlock();
    throw error;
  }
}

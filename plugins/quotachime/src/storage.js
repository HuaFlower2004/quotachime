import { mkdirSync, readFileSync, writeFileSync, unlinkSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { newState, preferences, providers, nowSec } from './core.js';
import { save } from './sources.js';

function validNumber(n, min = 0, max = 1e11) {
  return Number.isFinite(n) && n >= min && n <= max;
}
function validPoint(w) {
  return (
    w &&
    validNumber(w.at) &&
    Number.isSafeInteger(w.at) &&
    validNumber(w.used, 0, 100) &&
    (w.reset === null || (validNumber(w.reset, 1) && Number.isSafeInteger(w.reset)))
  );
}
function demand(ok) {
  if (!ok) throw Error('Invalid state.');
}
function validId(id) {
  return /^(codex|claude)-[1-9]\d{0,5}$/.test(id);
}
export function validateState(s) {
  demand(s?.version === 1);
  for (const name of ['settings', 'windows', 'health', 'sent', 'history'])
    demand(s[name] && typeof s[name] === 'object' && !Array.isArray(s[name]));
  s.settings = preferences(newState().settings, s.settings);
  for (const [key, w] of Object.entries(s.windows)) {
    demand(
      validId(key) &&
        validPoint(w) &&
        key === w.id &&
        Number.isSafeInteger(w.minutes) &&
        key === w.provider + '-' + w.minutes,
    );
    demand(Array.isArray(s.history[key]));
  }
  for (const [key, list] of Object.entries(s.history)) {
    demand(validId(key) && Array.isArray(list) && list.length <= 2048 && list.every(validPoint));
    demand(list.every((p, i) => !i || p.at >= list[i - 1].at));
  }
  for (const [key, value] of Object.entries(s.health)) {
    demand(
      providers.includes(key) &&
        validNumber(value?.at) &&
        Array.isArray(value.ids) &&
        value.ids.every(validId),
    );
  }
  for (const [key, sent] of Object.entries(s.sent))
    demand(validId(key) && validNumber(sent?.level, 0, 100) && validNumber(sent.used, 0, 100));
  demand(Array.isArray(s.events) && s.events.length <= 80);
  for (const e of s.events) {
    demand(
      providers.includes(e?.provider) &&
        validNumber(e.minutes, 1, 527040) &&
        validNumber(e.at) &&
        validNumber(e.used, 0, 100),
    );
    demand(['reset', 'threshold', 'pace'].includes(e.kind));
    if (e.kind === 'pace') demand(validNumber(e.estimate, 0, 240));
    if (e.delivery)
      demand(['requested', 'pending', 'failed', 'expired', 'suppressed'].includes(e.delivery));
  }
  return s;
}

// Only the watcher needs the lock. Status-line writers use their own atomic mailbox.
export function acquire(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const lock = join(dir, 'watch.pid'),
    token = randomUUID();
  const tryClaim = () =>
    writeFileSync(lock, JSON.stringify({ token, pid: process.pid }), { flag: 'wx', mode: 0o600 });
  try {
    tryClaim();
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const busy = Error(
      'A watcher already owns this profile. Close it or choose another --profile.',
    );
    const recover = lock + '.recover';
    try {
      writeFileSync(recover, token, { flag: 'wx', mode: 0o600 });
    } catch {
      throw busy;
    }
    try {
      let other;
      try {
        other = JSON.parse(readFileSync(lock, 'utf8'));
      } catch {
        throw busy;
      }
      if (!Number.isInteger(other.pid) || other.pid <= 0) throw busy;
      try {
        process.kill(other.pid, 0);
        throw busy;
      } catch (e) {
        if (e.code !== 'ESRCH') throw busy;
      }
      unlinkSync(lock);
      tryClaim();
    } finally {
      unlinkSync(recover);
    }
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    try {
      if (JSON.parse(readFileSync(lock, 'utf8')).token === token) unlinkSync(lock);
    } catch {}
  };
}
function readState(file) {
  if (statSync(file).size > 8_000_000) throw Error('State exceeds limit.');
  return validateState(JSON.parse(readFileSync(file, 'utf8')));
}
export function storeFor(dir, writer = save) {
  const path = join(dir, 'state.json'),
    backup = join(dir, 'last-good.json');
  let recovered = false,
    previous = null;
  let state = newState();
  if (Intl.DateTimeFormat().resolvedOptions().locale.startsWith('zh')) state.settings.lang = 'zh';
  if (existsSync(path) || existsSync(backup)) {
    try {
      state = readState(path);
    } catch {
      try {
        state = readState(backup);
        recovered = true;
      } catch {
        throw Error('No valid quota snapshot. Preserve the profile and choose a new --profile.');
      }
    }
    previous = structuredClone(state);
  }
  return {
    state,
    recovered,
    flush() {
      // If the prior persisted value was good, it survives even a failed main-file replacement.
      if (previous) writer(backup, previous);
      writer(path, state);
      previous = structuredClone(state);
    },
  };
}

// At-least-once notification attempts. An OS acknowledgement is not proof of display.
export function outbox(store, deliver, clock = nowSec) {
  const { state } = store;
  let changed = false,
    running = false,
    closed = false,
    lastError = null;
  function flush() {
    if (!changed) return true;
    try {
      store.flush();
      changed = false;
      lastError = null;
      return true;
    } catch {
      lastError = 'storage';
      return false;
    }
  }
  async function drain() {
    if (closed || running || !flush()) return;
    running = true;
    try {
      for (const event of [...state.events].reverse()) {
        if (closed || event.delivery !== 'pending' || clock() < event.nextAttempt) continue;
        if (clock() - event.at > 300) {
          event.delivery = 'expired';
          changed = true;
          continue;
        }
        let ok = false;
        try {
          ok = !!(await deliver(event));
        } catch {}
        event.attempts++;
        if (event.muted) event.delivery = 'suppressed';
        else if (ok) event.delivery = 'requested';
        else if (event.attempts >= 3) event.delivery = 'failed';
        else event.nextAttempt = clock() + [0, 5, 30][event.attempts];
        changed = true;
        if (closed || !flush()) return;
      }
      if (!closed) flush();
    } finally {
      running = false;
    }
  }
  return {
    get error() {
      return lastError;
    },
    commit(events, dirty) {
      for (const e of events)
        if (!e.muted) Object.assign(e, { delivery: 'pending', attempts: 0, nextAttempt: e.at });
      changed ||= dirty || !!events.length;
      if (flush()) void drain();
      return !lastError;
    },
    stop() {
      closed = true;
      flush();
    },
  };
}

// All wall-clock values, including upstream reset times, are Unix seconds.
export const nowSec = () => Math.floor(Date.now() / 1000);
export const defaults = {
  levels: [70, 85, 95, 100],
  desktop: true,
  resets: true,
  forecastMinutes: 0,
  muteUntil: 0,
  quietStart: null,
  quietEnd: null,
  lang: 'en',
};
export const providers = ['codex', 'claude'];
export function newState() {
  return {
    version: 1,
    settings: { ...defaults },
    windows: {},
    health: {},
    history: {},
    events: [],
    sent: {},
  };
}
export function preferences(prev, input) {
  const { levels, desktop, resets, muteUntil, quietStart, quietEnd, lang } = { ...prev, ...input };
  const forecastMinutes = input.forecastMinutes ?? prev.forecastMinutes ?? 0;
  if (!Number.isInteger(forecastMinutes) || forecastMinutes < 0 || forecastMinutes > 240)
    throw Error('Prediction lead must be between 0 and 240 minutes.');
  if (
    !Array.isArray(levels) ||
    !levels.length ||
    levels.length > 8 ||
    !levels.every((x) => Number.isInteger(x) && x >= 1 && x <= 100)
  )
    throw Error('Choose 1–8 percentages between 1 and 100.');
  if (
    ![desktop, resets].every((v) => typeof v === 'boolean') ||
    !Number.isSafeInteger(muteUntil) ||
    muteUntil < 0 ||
    !['zh', 'en'].includes(lang)
  )
    throw Error('Invalid preferences.');
  if (
    !(quietStart == null && quietEnd == null) &&
    ![quietStart, quietEnd].every((v) => Number.isInteger(v) && v >= 0 && v <= 23)
  )
    throw Error('Set both quiet hours in 0–23.');
  return {
    levels: [...new Set(levels)].sort((a, b) => a - b),
    desktop,
    resets,
    muteUntil,
    quietStart,
    quietEnd,
    lang,
    forecastMinutes,
  };
}

function windowValue(provider, minutes, used, reset, at) {
  if (
    !Number.isInteger(minutes) ||
    minutes < 1 ||
    minutes > 527040 ||
    !Number.isFinite(used) ||
    used < 0 ||
    used > 100
  )
    return null;
  return {
    id: provider + '-' + minutes,
    provider,
    minutes,
    used,
    reset: Number.isSafeInteger(reset) && reset > 0 && reset < 1e11 ? reset : null,
    at,
  };
}
export function fromCodex(result, at = nowSec()) {
  const snapshot = result?.rateLimitsByLimitId?.codex ?? result?.rateLimits;
  if (!snapshot || (snapshot.limitId && snapshot.limitId !== 'codex')) return [];
  return [snapshot.primary, snapshot.secondary]
    .filter(Boolean)
    .map((w) => windowValue('codex', w.windowDurationMins, w.usedPercent, w.resetsAt, at))
    .filter(Boolean);
}
export function fromClaude(status, at = nowSec()) {
  return [
    ['five_hour', 300],
    ['seven_day', 10080],
  ]
    .map(([key, minutes]) => {
      const w = status?.rate_limits?.[key];
      return windowValue('claude', minutes, w?.used_percentage, w?.resets_at, at);
    })
    .filter(Boolean);
}
export function ingest(state, provider, rows, at = nowSec(), error = null) {
  if (!providers.includes(provider) || !Number.isSafeInteger(at) || at < 0)
    throw Error('Invalid source.');
  const prev = state.health[provider];
  if (prev && prev.at > at) return;
  const ids = [];
  for (const raw of rows) {
    const w = windowValue(provider, raw.minutes, raw.used, raw.reset, at);
    if (!w || ids.includes(w.id)) continue;
    ids.push(w.id);
    const old = state.windows[w.id];
    const series = (state.history[w.id] ??= []);
    if (series.at(-1)?.at === at) series[series.length - 1] = { at, used: w.used, reset: w.reset };
    else if (
      !old ||
      w.reset !== old.reset ||
      w.used !== old.used ||
      at - (series.at(-1)?.at ?? 0) >= 300
    )
      series.push({ at, used: w.used, reset: w.reset });
    state.history[w.id] = series.filter((pt) => at - pt.at < 7 * 86400).slice(-2048);
    state.windows[w.id] = w;
  }
  // A successful full snapshot can remove a rolling window. Retain its history only.
  if (ids.length && !error) {
    for (const w of Object.values(state.windows))
      if (w.provider === provider && !ids.includes(w.id)) {
        delete state.windows[w.id];
      }
  }
  state.health[provider] = { at, ids, error: error || (ids.length ? null : 'unavailable') };
}
export function statusOf(state, w, now = nowSec()) {
  if (!w) return 'waiting';
  if (w.reset && now >= w.reset) return 'elapsed';
  const h = state.health[w.provider];
  if (!h?.ids.includes(w.id) || h.error || now - w.at > 600 || w.at - now > 60) return 'stale';
  return 'live';
}
export function quiet(settings, now) {
  if (now < settings.muteUntil) return true;
  const { quietStart: a, quietEnd: b } = settings,
    hour = new Date(now * 1000).getHours();
  if (a === null || b === null || a === b) return false;
  return a < b ? hour >= a && hour < b : hour >= a || hour < b;
}
export function label(minutes, zh = false) {
  if (minutes % 1440 === 0) return minutes / 1440 + (zh ? ' 天' : 'd');
  if (minutes % 60 === 0) return minutes / 60 + (zh ? ' 小时' : 'h');
  return minutes + (zh ? ' 分钟' : 'm');
}
export function describe(event, zh = false) {
  const name = event.provider === 'claude' ? 'Claude Code' : 'Codex';
  const title = name + ' · ' + label(event.minutes, zh);
  if (event.kind === 'pace')
    return (
      title +
      (zh ? ' 按近期速度约 ' : ' may run out in ~') +
      event.estimate +
      (zh ? ' 分钟后用尽' : ' min at the current pace')
    );
  if (event.kind === 'reset' && event.confirmed)
    return (
      title +
      (zh ? ' 已收到新周期读数，当前使用 ' : ' new window observed, ') +
      Number(event.used.toFixed(1)) +
      (zh ? '%' : '% used')
    );
  if (event.kind === 'reset')
    return (
      title + (zh ? ' 已到预计重置时间，等待新读数' : ' reset time reached. Awaiting fresh data.')
    );
  return (
    title +
    (zh ? ' 已使用 ' : ' used ') +
    Number(event.used.toFixed(1)) +
    '%' +
    (zh ? '，剩余 ' : ' · ') +
    Number((100 - event.used).toFixed(1)) +
    '%' +
    (zh ? '' : ' left')
  );
}

// Returns newly due events. Persist state before delivery to deduplicate restarts.
// A reset deadline is not evidence of a fresh 0% sample.
export function pulse(state, now = nowSec()) {
  const fired = [];
  const { levels, resets } = state.settings;
  for (const w of Object.values(state.windows)) {
    if (state.health[w.provider]?.error === 'disabled') continue;
    const status = statusOf(state, w, now);
    const previous = state.sent[w.id];
    const changed =
      !previous ||
      (w.reset !== null && (!previous.reset || Math.abs(previous.reset - w.reset) > 90)) ||
      (w.reset === null && previous.used - w.used > 20);
    // Either the timer or a new data point can arrive first at the reset boundary.
    if (
      changed &&
      resets &&
      previous?.reset &&
      !previous.resetSent &&
      previous.reset <= now &&
      now - previous.reset <= 120 &&
      w.at >= previous.reset &&
      w.reset > now &&
      status === 'live'
    ) {
      const event = {
        provider: w.provider,
        minutes: w.minutes,
        at: now,
        kind: 'reset',
        confirmed: true,
        level: 0,
        used: w.used,
        muted: quiet(state.settings, now) || !state.settings.desktop,
      };
      fired.push(event);
      state.events.unshift(event);
    }
    if (changed) state.sent[w.id] = { reset: w.reset, level: 0, resetSent: false, used: w.used };
    const sent = state.sent[w.id];
    sent.used = w.used;
    const level = levels.filter((v) => w.used >= v).at(-1);
    let kind = null;
    if (status === 'live' && level > sent.level) {
      sent.level = level;
      kind = 'threshold';
    } else if (
      status === 'live' &&
      state.settings.forecastMinutes &&
      !sent.paceSent &&
      sent.evaluatedAt !== w.at
    ) {
      sent.evaluatedAt = w.at;
      const prediction = forecast(state, w, now);
      if (prediction.risk && prediction.minutes <= state.settings.forecastMinutes && w.used < 100) {
        if (sent.paceSince == null) sent.paceSince = w.at;
        else if (w.at - sent.paceSince >= 60) {
          sent.paceSent = true;
          sent.estimate = prediction.minutes;
          kind = 'pace';
        }
      } else sent.paceSince = null;
    } else if (status === 'elapsed' && !sent.resetSent) {
      sent.resetSent = true;
      if (resets && now - w.reset <= 120) kind = 'reset';
    }
    if (kind) {
      const event = {
        provider: w.provider,
        minutes: w.minutes,
        at: now,
        kind,
        ...(kind === 'pace' ? { estimate: sent.estimate } : {}),
        level: level ?? 0,
        used: w.used,
        muted: quiet(state.settings, now) || !state.settings.desktop,
      };
      fired.push(event);
      state.events.unshift(event);
    }
  }
  state.events.length = Math.min(80, state.events.length);
  return fired;
}

// Slopes use percentage points per hour. Never infer a missing provider window.
export function forecast(state, w, now = nowSec()) {
  if (!w || statusOf(state, w, now) !== 'live') return { reason: 'stale' };
  if (!w.reset) return { reason: 'no-reset' };
  if (w.used >= 100) return { reason: 'exhausted' };
  const points = [{ at: w.at, used: w.used, reset: w.reset }];
  const span = w.minutes >= 1440 ? 21600 : 3600;
  for (const p of (state.history[w.id] ?? []).slice().reverse()) {
    const next = points.at(-1);
    if (p.at >= next.at) continue;
    if (
      w.at - p.at > span ||
      p.reset == null ||
      Math.abs(p.reset - w.reset) > 90 ||
      next.at - p.at > 900 ||
      p.used > next.used
    )
      break;
    // Time bucket the series so a burst of writes cannot dominate a fit.
    if (next.at - p.at >= span / 90) points.push(p);
  }
  const duration = w.at - points.at(-1).at;
  const allowance = ((100 - w.used) * 3600) / (w.reset - now);
  const base = { samples: points.length, span: duration, allowance };
  if (points.length < 4 || duration < 900) return { ...base, reason: 'warming' };
  if (w.used - points.at(-1).used < 1) return { ...base, reason: 'flat' };
  const slopes = [];
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++) {
      const seconds = points[i].at - points[j].at;
      if (seconds >= Math.max(120, duration / 6))
        slopes.push((3600 * (points[i].used - points[j].used)) / seconds);
    }
  slopes.sort((a, b) => a - b);
  const q = (f) => slopes[Math.floor(f * (slopes.length - 1))];
  const rate = q(0.5),
    low = q(0.25),
    high = q(0.75);
  if (!rate || !Number.isFinite(rate)) return { ...base, reason: 'flat' };
  const eta = w.at + Math.ceil(((100 - w.used) * 3600) / rate);
  // Wait for another sample instead of reporting a deadline already in the past.
  if (eta <= now) return { ...base, reason: 'stale' };
  const minutes = Math.ceil((eta - now) / 60);
  return {
    ...base,
    reason: 'ready',
    rate,
    low,
    high,
    eta,
    minutes,
    risk: low > allowance && eta < w.reset,
  };
}

export function historyCSV(state, now = nowSec()) {
  const out = ['provider,window_minutes,observed_utc,used_percent,reset_utc'];
  for (const [key, series] of Object.entries(state.history)) {
    if (!/^(codex|claude)-\d+$/.test(key)) continue;
    const [provider, minutes] = key.split('-');
    for (const p of series) {
      if (!Number.isFinite(p.used) || p.at < now - 604800 || p.at > now + 60) continue;
      out.push(
        [
          provider,
          minutes,
          new Date(p.at * 1000).toISOString(),
          p.used,
          p.reset ? new Date(p.reset * 1000).toISOString() : '',
        ].join(','),
      );
    }
  }
  return out.join('\r\n') + '\r\n';
}

export const examples = {
  'claude-status.json': {
    rate_limits: {
      five_hour: { used_percentage: 41.5, resets_at: 1900000000 },
      seven_day: { used_percentage: 39, resets_at: 1900500000 },
    },
  },
  'codex-response.json': {
    rateLimits: {
      limitId: 'codex',
      primary: { windowDurationMins: 300, usedPercent: 82, resetsAt: 1900000000 },
      secondary: { windowDurationMins: 10080, usedPercent: 51, resetsAt: 1900500000 },
    },
  },
};
export function demoState(now = nowSec()) {
  const state = newState();
  for (let i = 0; i < 36; i++) {
    const at = now - (35 - i) * 240;
    ingest(
      state,
      'codex',
      fromCodex(
        {
          rateLimits: {
            primary: {
              windowDurationMins: 300,
              usedPercent: 10 + 2 * i + Math.floor(i / 15),
              resetsAt: now + 5275,
            },
            secondary: {
              windowDurationMins: 10080,
              usedPercent: 46 + Math.floor(i / 7),
              resetsAt: now + 243680,
            },
          },
        },
        at,
      ),
      at,
    );
    ingest(
      state,
      'claude',
      fromClaude(
        {
          rate_limits: {
            five_hour: {
              used_percentage: 12 + Math.floor(i * 0.79) + 2 * Math.floor(i / 19),
              resets_at: now + 10185,
            },
            seven_day: { used_percentage: 32 + Math.floor(i / 5), resets_at: now + 342060 },
          },
        },
        at,
      ),
      at,
    );
    pulse(state, at);
  }
  return state;
}

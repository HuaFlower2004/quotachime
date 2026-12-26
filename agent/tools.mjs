import { tool, str } from './schema.mjs';
import { demoState, forecast, statusOf, nowSec } from '../src/core.js';
import { storeFor } from '../src/storage.js';
import { dataDir } from '../src/sources.js';
import { join } from 'node:path';
function snapshot(state, sample = false, recovered = false) {
  const now = nowSec();
  return {
    sample,
    recovered,
    asOf: now,
    windows: Object.values(state.windows).map((w) => ({
      provider: w.provider,
      windowMinutes: w.minutes,
      status: statusOf(state, w, now),
      lastUsedPercent: w.used,
      lastRemainingPercent: Number((100 - w.used).toFixed(2)),
      observedAt: w.at,
      resetAt: w.reset,
      estimate: forecast(state, w, now),
    })),
    alerts: { thresholds: state.settings.levels, mutedUntil: state.settings.muteUntil },
    waiting: ['codex', 'claude'].filter(
      (p) => !Object.values(state.windows).some((w) => w.provider === p),
    ),
  };
}
export const tools = [
  tool(
    'quota_status',
    'Read saved QuotaChime usage windows without contacting providers. No credentials, chat data or live polling.',
    { profile: str('Local QuotaChime profile. Omit for default.', 40) },
    [],
    ({ profile = 'default' }) => {
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(profile)) throw Error();
      const root = dataDir(),
        { state, recovered } = storeFor(
          profile === 'default' ? root : join(root, 'profiles', profile),
        );
      return snapshot(state, false, recovered);
    },
    'Check the profile name and local watcher state.',
  ),
  tool(
    'quota_example',
    'Show synthetic five-hour and weekly windows for a walkthrough. This is never an account reading.',
    {},
    [],
    () => snapshot(demoState(), true),
  ),
];

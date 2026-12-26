const $ = (id) => document.getElementById(id);
const live = !!document.querySelector('meta[name="quotachime"]');
let zh = (new URLSearchParams(location.search).get('lang') || navigator.language).startsWith('zh');
let data = live ? newState() : demoState(),
  failed = false,
  noticeTimer,
  editRevision;
const tr = (en, cn) => (zh ? cn : en);
function text(el, value) {
  el.textContent = value;
}
function notice(value) {
  clearTimeout(noticeTimer);
  $('notice').hidden = false;
  text($('notice'), value);
  noticeTimer = setTimeout(() => ($('notice').hidden = true), 6500);
}
const timeLabel = (t) =>
  new Date(t * 1000).toLocaleString(zh ? 'zh-CN' : 'en-GB', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
function percent(n) {
  return Number(n.toFixed(1)) + '%';
}
function countdown(at) {
  if (!at) return '—';
  const diff = Math.max(0, at - nowSec()),
    d = Math.floor(diff / 86400);
  const clock = [Math.floor(diff / 3600) % 24, Math.floor(diff / 60) % 60, diff % 60]
    .map((x) => ('0' + x).slice(-2))
    .join(':');
  return d ? d + tr('d ', ' 天 ') + clock : clock;
}
function statusName(status) {
  return {
    live: tr('Current', '有效'),
    waiting: tr('Waiting', '等待数据'),
    elapsed: tr('Reset due', '等待新读数'),
    stale: tr('Stale', '读数过期'),
  }[status];
}
let inspectAt = null;
function chart(w) {
  const series = data.history[w.id].filter((p) => p.reset === w.reset);
  if (series.length < 2)
    return '<p class="sub">' + tr('Collecting history…', '正在积累历史记录…') + '</p>';
  const first = series[0].at;
  const line = series
    .map(
      (v) =>
        (((v.at - first) / Math.max(1, series.at(-1).at - first)) * 260).toFixed(1) +
        ',' +
        (50 - v.used * 0.47).toFixed(1),
    )
    .join(' ');
  const selected =
    $('focus').value === w.id && inspectAt != null
      ? series.find((p) => p.at === inspectAt)
      : series.at(-1);
  const cx = selected ? ((selected.at - first) / Math.max(1, series.at(-1).at - first)) * 260 : 0;
  const cy = selected ? 50 - selected.used * 0.47 : 0;
  return `<svg class="spark" viewBox="-4 -4 268 62" preserveAspectRatio="none" aria-label="Usage in this window"><path stroke="#304050" d="M0 6H260M0 26H260 M0 51H260" stroke-dasharray="3 4"/><polygon points="0,53 ${line} 260,53" fill="var(--tone)" opacity=".11"/><polyline points="${line}" fill="none" stroke="var(--tone)" stroke-width="2.4"/>
  ${selected ? `<line x1="${cx}" y1="0" x2="${cx}" y2="54" stroke="var(--tone)" stroke-dasharray="2 3" opacity=".55"/><circle cx="${cx}" cy="${cy}" r="4" fill="var(--tone)" stroke="var(--card)" stroke-width="1.3"/>` : ''}</svg>`;
}
function renderCard(provider) {
  const all = Object.values(data.windows)
    .filter((w) => w.provider === provider)
    .sort((a, b) => a.minutes - b.minutes);
  const main = all.find((w) => w.minutes === 300);
  const health = data.health[provider];
  const status = statusOf(data, main || all[0]);
  const name = provider === 'codex' ? 'Codex' : 'Claude Code';
  const header = `<div class="provider"><span class="badge">${provider === 'codex' ? '&gt;_' : '✳'}</span><h2>${name}</h2><span class="status ${status}">${live ? statusName(status) : tr('Sample', '样例')} · ${all.length ? timeLabel(all[0].at) : '—'}</span></div>`;
  let detail = '';
  if (main) {
    const remaining = 100 - main.used;
    const past = status === 'elapsed';
    detail = `<div class="stats"><div class="dial"><svg viewBox="0 0 150 150"><circle cx="75" cy="75" r="66" fill="none" stroke="#253342" stroke-width="10"/><circle cx="75" cy="75" r="66" fill="none" stroke="var(--tone)" stroke-width="10" pathLength="100" stroke-dasharray="${past ? 0 : remaining} 100" stroke-linecap="round"/></svg>
     <div><strong>${past ? '—' : percent(remaining)}</strong><small>${tr('5h quota left', '5 小时剩余')}</small></div></div>
     <div class="right"><div class="cap">${tr('Reset in', '距离重置')}</div><div class="clock">${countdown(main.reset)}</div>
     <div class="sub">${past ? statusName(status) : main.reset ? timeLabel(main.reset) : tr('Unknown reset', '未知重置时间')}</div>${chart(main)}</div></div>`;
  } else {
    let msg = all.length
      ? tr('No 5-hour window reported by the provider.', '服务未返回 5 小时额度。')
      : provider === 'claude'
        ? tr(
            'Run a bridged Claude session and wait for its first usage report.',
            '启动已接入的 Claude 会话，等待首个额度读数。',
          )
        : tr('Waiting for the Codex CLI.', '等待 Codex CLI 读数。');
    const errors = {
      account: tr('Sign in to Codex and check account access.', '请登录 Codex 并检查账户权限。'),
      disabled: tr('Codex polling is disabled.', 'Codex 轮询已关闭。'),
      'not-installed': tr('Codex CLI was not found.', '未找到 Codex CLI。'),
      unavailable: tr('No quota windows were returned.', '服务未返回可用额度。'),
      timeout: tr('Codex query timed out. Retrying.', '查询超时，稍后自动重试。'),
      disconnected: tr('Codex disconnected. Retrying.', 'Codex 连接中断，将自动重试。'),
      bridge: tr('Check the local Claude snapshot.', '请检查 Claude 本地快照。'),
    };
    detail = `<div class="nodata">${errors[health?.error] || msg}<button class="guide">${tr('Connection guide', '接入说明')} ↗</button></div>`;
  }
  const more = all
    .filter((w) => w !== main)
    .map((w) => {
      const phase = statusOf(data, w);
      return `<div class="week"><div class="weekly">${label(w.minutes, zh)} · ${tr('remaining', '剩余')}<b>${phase === 'elapsed' ? '—' : percent(100 - w.used)}</b></div>
   <div class="bar"><i style="width:${phase === 'elapsed' ? 0 : 100 - w.used}%"></i></div>
   <div class="timing"><span>${phase === 'live' ? tr('Reset ', '重置于 ') + (w.reset ? timeLabel(w.reset) : '—') : statusName(phase)}</span><span>${countdown(w.reset)}</span></div></div>`;
    })
    .join('');
  return `<article class="${provider}">${header}${detail}${more}</article>`;
}
function draw() {
  drawProjection();
  text(
    $('connection'),
    live
      ? failed
        ? tr('Disconnected', '已断开')
        : tr('Local', '本机')
      : tr('Demo data', '模拟数据'),
  );
  $('connection').classList.toggle('online', live && !failed);
  text(
    $('subtitle'),
    live
      ? failed
        ? tr('Watcher offline. Showing last known data.', '监控已断开，以下为上次读数。')
        : tr(
            'Codex every ' + data.interval + 's · Claude via status line',
            'Codex 每 ' + data.interval + ' 秒轮询 · Claude 通过状态栏更新',
          )
      : tr(
          'Explore with sample data. Connect for real notifications.',
          '这里使用虚构样例。接入本机后可接收真实提醒。',
        ),
  );
  text(
    $('snooze'),
    data.settings.muteUntil > nowSec()
      ? tr('Unmute', '取消静音')
      : tr('Mute 1 hour', '静音 1 小时'),
  );
  text(
    $('refresh'),
    live
      ? data.busy
        ? tr('Checking…', '查询中…')
        : tr('Refresh', '刷新')
      : tr('Connect live', '接入实时数据'),
  );
  $('refresh').disabled = !!data.busy;
  $('providers').innerHTML = providers.map(renderCard).join('');
  for (const b of document.querySelectorAll('.guide')) b.onclick = () => $('help').showModal();
  $('events').replaceChildren();
  for (const event of data.events) {
    const row = document.createElement('div');
    row.className = 'event';
    const dot = document.createElement('i');
    dot.className = event.provider;
    const time = document.createElement('time');
    time.textContent = timeLabel(event.at);
    const note = document.createElement('small');
    text(
      note,
      !live
        ? tr('Sample', '模拟')
        : event.muted
          ? tr('Muted', '已静音')
          : event.delivery === 'pending'
            ? tr('Queued', '队列中')
            : event.delivery === 'expired'
              ? tr('Expired', '已过期')
              : event.delivery === 'failed'
                ? tr('OS notification failed', '通知失败')
                : event.delivery === 'requested'
                  ? tr('Sent to OS', '已交系统处理')
                  : tr('Recorded', '已记录'),
    );
    row.append(dot, time, document.createTextNode(describe(event, zh)), note);
    $('events').append(row);
  }
  if (!data.events.length)
    $('events').innerHTML = '<div class="event">' + tr('No alerts yet.', '暂无提醒。') + '</div>';
  text(
    $('foot'),
    tr('Thresholds on usage: ', '按已用额度提醒 · ') +
      data.settings.levels.join('% / ') +
      '% · ' +
      tr('Readings older than 10 minutes are stale.', '超过 10 分钟的读数标记为过期。'),
  );
}
async function api(route, payload) {
  const response = await fetch('/api/' + route, {
    method: payload ? 'POST' : 'GET',
    headers: { 'X-QuotaChime': 'dashboard', 'Content-Type': 'application/json' },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  if (response.status === 409) throw Error('conflict');
  if (!response.ok) throw Error('Request failed');
  return response.json();
}
async function update() {
  if (live) {
    try {
      data = await api('state');
      failed = false;
    } catch {
      failed = true;
    }
  }
  draw();
}
async function savePrefs(change, revision = data.settingsRevision) {
  const value = preferences(data.settings, change);
  if (live) data.settingsRevision = (await api('preferences', { ...value, revision })).revision;
  data.settings = value;
  draw();
}
function translate() {
  document.documentElement.lang = zh ? 'zh-CN' : 'en';
  for (const el of document.querySelectorAll('[data-zh]')) {
    el.dataset.en ??= el.textContent;
    text(el, tr(el.dataset.en, el.dataset.zh));
  }
  text($('lang'), tr('中文', 'EN'));
  draw();
}
$('lang').onclick = async () => {
  zh = !zh;
  translate();
  try {
    await savePrefs({ lang: zh ? 'zh' : 'en' });
  } catch {
    notice(tr('Settings unavailable.', '暂时无法保存。'));
  }
};
$('settings').onclick = () => {
  const s = data.settings;
  editRevision = data.settingsRevision;
  $('predict').checked = !!s.forecastMinutes;
  $('lead').value = s.forecastMinutes || 30;
  $('lead').disabled = !s.forecastMinutes;
  $('levels').value = s.levels.join(', ');
  $('desktop').checked = s.desktop;
  $('resets').checked = s.resets;
  $('quiet').checked = s.quietStart !== null;
  $('hours').hidden = !$('quiet').checked;
  $('from').value = s.quietStart ?? 22;
  $('to').value = s.quietEnd ?? 8;
  text($('problem'), '');
  $('prefs').showModal();
};
for (const id of ['from', 'to'])
  for (let n = 0; n < 24; n++) $(id).add(new Option(('0' + n).slice(-2) + ':00', n));
$('quiet').onchange = () => {
  $('hours').hidden = !$('quiet').checked;
};
$('save').onclick = async () => {
  try {
    await savePrefs(
      {
        forecastMinutes: $('predict').checked ? Number($('lead').value) || -1 : 0,
        levels: $('levels')
          .value.trim()
          .split(/[\s,，]+/)
          .map(Number),
        desktop: $('desktop').checked,
        resets: $('resets').checked,
        lang: zh ? 'zh' : 'en',
        quietStart: $('quiet').checked ? +$('from').value : null,
        quietEnd: $('quiet').checked ? +$('to').value : null,
      },
      editRevision,
    );
    $('prefs').close();
    notice(
      live
        ? tr('Settings saved.', '设置已保存。')
        : tr('Updated for this demo only.', '仅本次演示生效。'),
    );
  } catch (error) {
    text(
      $('problem'),
      error.message === 'conflict'
        ? tr(
            'Another tab changed your settings. Reopen this panel.',
            '其他标签页已更改设置，请重新打开设置面板。',
          )
        : tr(
            'Check thresholds (1–100), prediction lead (1–240) and watcher.',
            '请检查阈值、提前量（1–240 分钟）和监控进程。',
          ),
    );
  }
};
$('test').onclick = async () => {
  if (!live)
    return notice(
      tr('Demo · No operating system notification is sent.', '演示模式不会发送系统通知。'),
    );
  try {
    const { sent } = await api('test', {});
    notice(
      sent
        ? tr(
            'Requested. Check system notification permissions if nothing appears.',
            '已请求系统通知。如未显示，请检查系统通知权限。',
          )
        : tr('System notification unavailable.', '系统通知不可用。'),
    );
  } catch {
    notice(tr('Watcher offline.', '监控进程已断开。'));
  }
};
$('connect').onclick = () => $('help').showModal();
$('refresh').onclick = async () => {
  if (!live) return $('help').showModal();
  try {
    const response = await api('refresh', {});
    if (!response.started)
      notice(
        tr(
          'Please wait at least 15 seconds between Codex refreshes.',
          '手动刷新间隔至少为 15 秒。',
        ),
      );
    await update();
  } catch {
    notice(tr('Check the watcher.', '请检查本地监控进程。'));
  }
};
$('snooze').onclick = () =>
  savePrefs({ muteUntil: data.settings.muteUntil > nowSec() ? 0 : nowSec() + 3600 }).catch(() =>
    notice(tr('Could not save.', '保存失败。')),
  );
$('predict').onchange = () => {
  $('lead').disabled = !$('predict').checked;
};
$('focus').onchange = () => {
  inspectAt = null;
  draw();
};
$('historyPos').oninput = () => {
  inspectAt = data.history[$('focus').value]?.[+$('historyPos').value]?.at ?? null;
  draw();
};
$('latestReading').onclick = () => {
  inspectAt = null;
  draw();
};
$('exportHistory').onclick = async () => {
  try {
    const response = live
      ? await fetch('/api/history', { headers: { 'X-QuotaChime': 'dashboard' } })
      : null;
    if (live && !response.ok) throw Error();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      live ? await response.blob() : new Blob([historyCSV(data)], { type: 'text/csv' }),
    );
    a.download = live ? 'usage.csv' : 'synthetic-usage.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  } catch {
    notice(tr('Export unavailable.', '无法导出。'));
  }
};
function drawProjection() {
  const focus = $('focus'),
    list = Object.values(data.windows);
  const ids = JSON.stringify([zh, ...list.map((w) => w.id)]);
  if (focus.dataset.ids !== ids) {
    const old = focus.value;
    focus.replaceChildren(
      ...list.map(
        (w) =>
          new Option(
            (w.provider === 'codex' ? 'Codex' : 'Claude') + ' · ' + label(w.minutes, zh),
            w.id,
          ),
      ),
    );
    if (list.some((w) => w.id === old)) focus.value = old;
    focus.dataset.ids = ids;
  }
  $('storage').hidden = !(data.storageError || data.recovered);
  text(
    $('storage'),
    data.storageError
      ? tr(
          'Storage unavailable. Pending alerts will retry after a successful write.',
          '写入失败，恢复后会重试待发送的提醒。',
        )
      : tr('Recovered from the last valid snapshot.', '已从上次有效的快照恢复。'),
  );
  const panel = $('projection');
  panel.replaceChildren();
  const w = data.windows[focus.value];
  const points = data.history[focus.value] ?? [];
  $('sampleTrack').hidden = points.length < 2;
  if (points.length) {
    const ix = inspectAt === null ? -1 : points.findIndex((p) => p.at === inspectAt);
    if (ix < 0) inspectAt = null;
    const index = ix < 0 ? points.length - 1 : ix,
      pt = points[index];
    $('historyPos').max = points.length - 1;
    $('historyPos').value = index;
    $('historyValue').textContent =
      timeLabel(pt.at) + ' · ' + percent(pt.used) + tr(' used', ' 已用');
    $('historyPos').setAttribute('aria-valuetext', $('historyValue').textContent);
    $('latestReading').disabled = inspectAt === null;
  }
  focus.hidden = !list.length;
  const f = failed ? { reason: 'stale' } : forecast(data, w);
  const reasons = {
    warming: tr(
      'At least four readings over 15 minutes are needed.',
      '需要至少 4 个样本，覆盖 15 分钟。',
    ),
    flat: tr('Insufficient change to estimate a rate.', '近期用量变化不足，暂不预测。'),
    stale: tr('Waiting for a fresh, active window.', '等待有效窗口的新读数。'),
    'no-reset': tr('Provider did not specify a reset.', '缺少服务端重置时间。'),
    exhausted: tr('Window exhausted. Awaiting reset.', '本周期额度已用尽。'),
  };
  if (f.reason === 'ready') {
    const metrics = document.createElement('div');
    metrics.className = 'metrics';
    const stat = (title, val) => {
      const cell = document.createElement('div'),
        b = document.createElement('strong');
      b.textContent = val;
      cell.append(title, b);
      metrics.append(cell);
    };
    stat(tr('Recent rate', '近期消耗'), f.rate.toFixed(2) + tr(' pp/h', ' 百分点/时'));
    stat(tr('Rate until reset', '可持续速度'), f.allowance.toFixed(2) + tr(' pp/h', ' 百分点/时'));
    stat(
      tr('Estimated runway', '预计可用时长'),
      f.eta < w.reset ? '~' + f.minutes + tr(' min', ' 分钟') : tr('Through reset', '可用至重置'),
    );
    stat(tr('Sample range', '采样跨度'), Math.floor(f.span / 60) + tr(' min', ' 分钟'));
    panel.append(metrics);
    const line = document.createElement('p');
    line.className = f.risk ? 'risk' : '';
    line.textContent =
      (f.risk ? tr('Likely to run out early. ', '按当前速度可能提前用尽。') : '') +
      tr(
        'Estimate from recent samples, not a provider reading. Middle 50% of slopes: ',
        '按近期样本估算。中间 50% 的消耗速度为 ',
      ) +
      f.low.toFixed(1) +
      '–' +
      f.high.toFixed(1) +
      tr(' pp/h.', ' 百分点/时。');
    panel.append(line);
  } else text(panel, reasons[f.reason]);
  text(
    $('diagnose'),
    !live
      ? tr('Synthetic readings · CSV contains sample data', '虚构读数 · CSV 导出仅含示例数据')
      : tr('Profile ', '配置 ') +
          (data.profile || 'default') +
          ' · ' +
          (data.codex
            ? tr('Next Codex check in ', '下次查询 ') + countdown(data.nextPoll)
            : tr('Codex disabled', 'Codex 已停用')) +
          (data.failures ? ' · ' + tr('Failures ', '连续失败 ') + data.failures : ''),
  );
}
if (live) {
  await update();
  if (!failed)
    zh = (new URLSearchParams(location.search).get('lang') || data.settings.lang) === 'zh';
}
translate();
setInterval(update, 2000);

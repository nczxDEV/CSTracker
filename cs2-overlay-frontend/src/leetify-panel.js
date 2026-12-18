// One request for the linked Steam identity. Nothing is written to match history.
(() => {
  const by = id => document.getElementById(id);
  const hq = by('hq-leetify'), account = by('my-leetify-stats-root');
  const section = by('my-leetify-stats-section');
  const escape = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const number = (v, unit = '', digits = 1) => Number.isFinite(v) ? Number(v.toFixed(digits)) + unit : '—';
  const signed = v => (v > 0 ? '+' : '') + number(v, '', 4);
  const action = (id, label) => `<button type="button" data-leetify="${id}">${label}</button>`;
  const line = (label, value) => `<div class="leetify-stat-line"><span class="lbl">${label}</span><span class="val">${value}</span></div>`;
  function match(m) {
    const [style, result] = m.outcome === 'win' ? ['win','W'] : m.outcome === 'loss' ? ['loss','L'] : ['tie',m.outcome === 'tie' ? 'D' : '—'];
    const date = Date.parse(m.finishedAt);
    return `<div class="leetify-rm-row"><span class="leetify-rm-badge ${style}">${result}</span>
      <span class="leetify-rm-map">${escape(m.mapName || 'Unknown map')}</span>
      <small>${Number.isFinite(date) ? new Date(date).toLocaleDateString() : '—'}</small>
      <span class="leetify-rm-rating ${m.leetifyRating > 0 ? 'pos' : m.leetifyRating < 0 ? 'neg' : ''}">${signed(m.leetifyRating)}</span></div>`;
  }
  function report(profile) {
    const r = profile.rating || {}, s = profile.stats || {};
    const groups = [
      ['Mechanics', [
        ['Reaction time', number(s.reactionTimeMs,' ms',0)], ['Preaim', number(s.preaimDegrees,'°',2)],
        ['Accuracy · enemy spotted', number(s.spottedAccuracy,'%')], ['Head accuracy',number(s.headAccuracy,'%')],
        ['Spray accuracy',number(s.sprayAccuracy,'%')], ['Good counter-strafing',number(s.counterStrafing,'%')],
        ...(Number.isFinite(s.accuracyPercent) ? [['Overall accuracy',number(s.accuracyPercent,'%')]] : [])
      ]],
      ['Duels & trades', [
        ['Opening rating',signed(r.opening)], ['Clutch rating',signed(r.clutch)],
        ['CT opening wins',number(s.ctOpening,'%')], ['T opening wins',number(s.tOpening,'%')],
        ['Successful trades',number(s.trades,'%')], ['Deaths traded',number(s.tradedDeaths,'%')]
      ]],
      ['Sides & utility', [
        ['CT rating',signed(r.ctRating)], ['T rating',signed(r.tRating)],
        ['Avg. enemy blind time',number(s.flashDuration,' s',2)], ['Enemies per flash',number(s.enemiesFlashed,'',2)],
        ['Avg. HE damage to foes',number(s.heDamage)], ['Avg. utility on death', number(s.unusedUtility,' $',0)]
      ]]
    ];
    const matches = profile.recentMatches || [];
    const metrics = [['Leetify Rating',signed(r.overall)],['Aim',number(r.aim)],['Positioning',number(r.positioning)],['Utility',number(r.utility)],['Win rate',number(profile.winratePercent,'%')]];
    return `<div class="lt-top"><a href="https://leetify.com/" target="_blank" rel="noopener"><img src="assets/leetify/leetify-badge-black-small.png" alt="Data provided by Leetify"></a>
      <small>${escape(profile.name || 'Linked Steam profile')} · ${number(profile.totalMatches)} matches tracked · Updated ${new Date().toLocaleTimeString()}</small>
      ${action('refresh','Refresh')}</div>
      <div class="lt-metrics">${metrics.map(([label,value])=>`<div><small>${label}</small><strong>${value}</strong></div>`).join('')}</div>
      <details class="lt-detail"><summary>Performance breakdown & recent matches</summary>
      <small>Leetify profile stats are independent of FACEIT filters. The sample period for each metric is not supplied. A dash means unavailable.</small>
      <div class="lt-groups">${groups.map(([title,rows])=>`<div><h3>${title}</h3>${rows.map(([k,v])=>line(k,v)).join('')}</div>`).join('')}</div>
      <h3>Recent matches · Leetify Rating</h3>
      <div class="lt-list">${matches.length ? matches.map(match).join('') : '<small>No recent matches supplied.</small>'}</div></details>`;
  }

  let steamId, controller, hasFaceit;
  function show(html) {
    for (const root of [hq,account]) {
      const open = root.querySelector('.lt-detail')?.open;
      root.innerHTML = html;
      const details = root.querySelector('.lt-detail');
      if (details && open) details.open = true;
    }
  }
  function notice(text, buttons) {
    show(`<div class="lt-top"><strong>Leetify</strong><small role="status">${text}</small>${buttons}</div>`);
  }
  async function load() {
    if (!steamId || controller) return;
    const active = controller = new AbortController();
    const timeout = setTimeout(()=>active.abort(),18000);
    const setup = action('setup','API settings');
    const retry = action('refresh','Retry');
    const initial = hq.querySelector('.lt-detail');
    if (!initial) notice('Loading Steam profile stats…','');
    else for (const root of [hq,account]) root.querySelector('button').disabled = true;
    try {
      const response = await fetch('http://localhost:3000/auth/me/leetify-profile', {cache:'no-store',signal:active.signal});
      const data = await response.json();
      if (controller !== active) return;
      if (data.error === 'LEETIFY_KEY_REQUIRED') return notice('Add your Leetify API key to see aim, positioning and utility.',setup);
      if (!response.ok || data.steamId64 !== steamId || data.privacyMode === 'private') {
        return notice('Profile unavailable. Check your API key and Leetify profile visibility.',setup + retry);
      }
      show(report(data));
    } catch {
      if (controller === active) notice('Could not load your profile. Check your connection.',retry);
    } finally {
      clearTimeout(timeout);
      if (controller === active) controller = null;
    }
  }
  function sync(status, force = false) {
    const next = status?.steam?.providerUserId || null;
    if (steamId === next && (next || hasFaceit === !!status?.faceit) && !force) return;
    hasFaceit = !!status?.faceit;
    controller?.abort();
    controller = null;
    steamId = next;
    show('');
    hq.hidden = !steamId;
    section.style.display = steamId ? '' : 'none';
    if (steamId) load();
    else if (status?.faceit) {
      hq.hidden = false;
      notice('Link Steam to see your personal stats.', action('account','Connect Steam'));
    }
  }
  for (const root of [hq,account]) root.addEventListener('click', event => {
    const id = event.target.closest('button')?.dataset.leetify;
    if (id === 'refresh') load();
    if (id === 'account') window.activateTab('tab-account');
    if (id === 'setup') {
      window.activateTab('tab-setup');
      by('leetify-api-key').focus();
    }
  });
  window.addEventListener('cstracker-account-status', e => sync(e.detail));
  window.addEventListener('cstracker-leetify-key-saved', () => sync(window.CSTrackerAccountStatus,true));
  if (window.CSTrackerAccountStatus) sync(window.CSTrackerAccountStatus);
})();

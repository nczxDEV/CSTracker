(() => {
  const dash = '—';
  const elapsed = row => Math.max(0, row.ended - row.started);
  function duration(ms) {
    const sec = Math.floor(ms / 1000);
    return Math.floor(sec / 60) + 'm ' + String(sec % 60).padStart(2, '0') + 's';
  }
  function metrics(row) {
    const time = elapsed(row);
    return {
      time: duration(time),
      kd: row.deaths ? (row.kills / row.deaths).toFixed(2) : dash,
      hs: row.kills && row.headshots != null ? Math.round(row.headshots * 100 / row.kills) + '%' : dash,
      kpm: time >= 1000 && !row.partial ? (row.kills * 60000 / time).toFixed(2) : dash,
      level: row.faceit == null ? dash : row.faceit.toFixed(1)
    };
  }
  function totals(rows) {
    const sum = fn => rows.reduce((acc, row) => acc + fn(row), 0);
    const kills = sum(row => row.kills), deaths = sum(row => row.deaths);
    const known = sum(row => row.headshots == null ? 0 : row.kills);
    return { kills, deaths, time: duration(sum(elapsed)),
      kd: deaths ? (kills / deaths).toFixed(2) : dash,
      hs: known ? Math.round(sum(row => row.headshots ?? 0) * 100 / known) + '%' : dash };
  }
  if (typeof module !== 'undefined') {
    module.exports = { duration, metrics, totals };
    return;
  }

  const $ = id => document.getElementById(id);
  const el = (tag, text, cls = '') => {
    const node = document.createElement(tag);
    node.textContent = text ?? dash;
    node.className = cls;
    return node;
  };
  const labels = {
    unlinked: 'Link Steam to track sessions', waiting: 'Waiting for CS2 · Check GSI',
    ready: 'Ready for deathmatch', checking: 'No confirmed DM server',
    'waiting-player': 'Waiting for your scoreboard', 'different-account': 'Steam accounts differ',
    joining: 'Waiting for server', tracking: 'Recording', offline: 'Tracker offline'
  };
  const date = new Intl.DateTimeFormat(undefined, { month:'short', day:'numeric', hour:'numeric', minute:'2-digit' });
  const mapName = row => row.map.split('/').pop().replace(/^de_/, '').replace(/_fps$/, '').replace(/^./, c => c.toUpperCase());
  let data = { status:'waiting', history:[] }, selection = '', signature = '', busy = false;

  function stat(label, value) {
    const item = el('div', '', 'session-stat');
    item.append(el('span', label), el('strong', value));
    return item;
  }
  function renderDetails(row) {
    const hero = $('session-hero');
    hero.replaceChildren();
    if (!row) {
      const help = {
        unlinked: 'Open Account in the Control Panel and connect Steam.',
        offline: 'Check that CS Tracker is running. Reconnecting automatically.',
        'different-account': 'Sign in with the same Steam account in CS2 and CS Tracker.'
      };
      hero.append(el('small', 'SESSION TRACKER'), el('h2', $('session-filter').value ? 'No matching sessions' : labels[data.status]),
        el('p', help[data.status] || 'Enable Game State Integration in Setup & GSI. Join a supported server through the Finder and play with CS Tracker open.'));
      return;
    }
    const live = row.id === data.active?.id;
    const m = metrics(row);
    if (/^de_(ancient|anubis|cache|dust2|inferno|mirage|nuke|overpass|train|vertigo)$/.test(row.map)) {
      const radar = el('img', '', 'session-radar');
      radar.src = 'assets/demo-radars/radars/' + row.map + '.png';
      radar.alt = '';
      hero.append(radar);
    }
    hero.append(el('small', live ? 'LIVE SESSION' : row === data.history[0] ? 'LAST SESSION' : 'SESSION RECAP'),
      el('h2', [mapName(row), row.provider, row.city].filter(Boolean).join(' · ')),
      el('p', [date.format(row.started), live ? 'Playing' : row.reason, row.source === 'steam' ? 'Steam verified' : 'Finder join', row.partial ? 'Joined tracking mid-game' : ''].filter(Boolean).join('  ·  ')));
    const grid = el('div', '', 'session-grid');
    const lobby = stat('Lobby FACEIT', m.level);
    if (row.faceit != null) {
      const icon = el('img', '');
      icon.src = 'assets/faceit-levels/level' + Math.round(row.faceit) + '.png';
      icon.alt = '';
      lobby.lastChild.prepend(icon);
    }
    grid.append(stat('Time played', m.time), stat('K / D / A', [row.kills,row.deaths,row.assists ?? dash].join(' / ')),
      stat('K/D', m.kd), stat('Headshots', row.headshots == null ? dash : row.headshots + (row.kills ? ' · ' + m.hs : '')),
      stat('Kills / min', m.kpm), stat('Score', row.score), lobby);
    const source = row.samples ? row.samples + ' provider snapshot' + (row.samples === 1 ? '' : 's')
      : row.rated ? row.rated + ' of ' + row.rosterSize + ' players matched by Steam ID' : 'No lobby levels available';
    hero.append(grid, el('p', source + (row.partial ? ' · Time covers observed play only. Scores include earlier play.' : ''), 'session-source'));
  }

  function render() {
    const filter = $('session-filter').value;
    const rows = data.history.filter(row => !filter || row.provider === filter);
    const active = data.active;
    const current = rows.find(r => r.id === selection) || (active && (!filter || active.provider === filter) ? active : rows[0]);
    const pulse = $('dm-pulse');
    pulse.dataset.live = String(!!active);
    pulse.textContent = active ? 'Recording · ' + mapName(active) + ' · ' + duration(elapsed(active))
      : labels[data.status] + (data.history.length ? ' · ' + data.history.length + ' saved' : '');
    if ($('dm-sessions').hidden) return;
    renderDetails(current);
    const summary = $('session-summary'), history = $('session-history');
    summary.replaceChildren();
    const focused = document.activeElement?.dataset.session;
    history.replaceChildren();
    if (!rows.length) {
      history.append(el('p', filter ? 'No saved sessions for this provider.' : 'Completed sessions appear here automatically.'));
      return;
    }
    const all = totals(rows);
    summary.textContent = [rows.length + (rows.length === 1 ? ' session' : ' sessions') + (data.history.length === 100 ? ' in last 100' : ''), all.time,
      all.kills + ' kills', all.deaths + ' deaths', all.kd + ' K/D', all.hs + ' HS (known)'].join('   ·   ');
    const columns = ['Map / server', 'Started', 'Duration', 'Kills / deaths', 'K/D', 'HS %', 'FACEIT avg', 'Score'];
    const head = el('div', '', 'session-row session-columns');
    head.append(...columns.map(label => el('span', label)));
    history.append(head);
    for (const row of rows) {
      const m = metrics(row);
      const button = el('button', '', 'session-row');
      button.dataset.session = row.id;
      button.setAttribute('aria-pressed', String(current === row));
      const name = el('b', mapName(row));
      name.append(el('small', row.provider));
      button.append(name);
      [date.format(row.started), m.time, row.kills + ' / ' + row.deaths, m.kd, m.hs, m.level, row.score].forEach((value,i) => {
        const cell = el('span', value);
        cell.setAttribute('aria-label', columns[i+1] + ' ' + cell.textContent);
        button.append(cell);
      });
      button.onclick = () => {
        selection = row.id;
        render();
        $('session-hero').scrollIntoView({ block:'nearest' });
      };
      history.append(button);
      if (row.id === focused) button.focus({preventScroll:true});
    }
  }

  const base = 'http://127.0.0.1:3000/gsi/';
  async function poll() {
    if (busy || document.hidden) return;
    busy = true;
    try {
      const response = await fetch(base + 'dm-sessions', { cache:'no-store', signal:AbortSignal.timeout(5000) });
      if (!response.ok) throw Error();
      const next = await response.json();
      const key = JSON.stringify(next);
      if (key === signature) return;
      if (data.active?.id !== next.active?.id || next.status === 'unlinked') {
        selection = '';
        $('session-filter').value = '';
      }
      signature = key;
      data = next;
    } catch {
      signature = '';
      data = { status:'offline', history:[] };
    } finally { busy = false; }
    render();
  }
  function show(history) {
    $('dm-history').setAttribute('aria-pressed', String(history));
    $('dm-browse').setAttribute('aria-pressed', String(!history));
    $('dm-servers').hidden = $('dm-browser-note').hidden = history;
    $('dm-sessions').hidden = !history;
    if (history) { render(); void poll(); }
  }
  $('dm-history').onclick = () => show(true);
  $('dm-pulse').onclick = () => { selection = ''; $('session-filter').value = ''; show(true); };
  $('dm-browse').onclick = () => show(false);
  $('session-filter').onchange = () => { selection = ''; render(); };
  window.DmSessions = {
    async join(ip) {
      try {
        await fetch(base + 'dm-join', { method:'POST', headers:{ 'Content-Type':'application/json' },
          body:JSON.stringify({ip}), signal:AbortSignal.timeout(4000) });
      } catch { /* Joining CS2 still works if the tracker is offline. */ }
      void poll();
    }
  };
  document.addEventListener('visibilitychange', poll);
  setInterval(poll, 8000);
  void poll();
})();

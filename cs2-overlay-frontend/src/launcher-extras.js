// Launcher-only shortcuts. Index metadata, never input values or API credentials.
(() => {
  const normalize = value => String(value || '').toLowerCase().replace(/[_-]+/g, ' ').trim();
  const playerName = /^(?:(?:steam:)?\d{17}|(?:faceit:)?[a-z0-9_-]{2,36})$/i;

  function search(rows, query) {
    const text = query.trim();
    const phrase = normalize(text);
    if (!phrase) return rows.filter(r => r.kind === 'Page' || r.kind === 'Window');
    const words = phrase.split(/\s+/);
    const ranked = [];
    for (const row of rows) {
      const name = normalize(row.title);
      const searchable = normalize([row.kind, row.title, row.info, row.keywords].join(' '));
      if (!words.every(word => searchable.includes(word))) continue;
      const rank = name === phrase ? 0 : name.startsWith(phrase) ? 1 : name.includes(phrase) ? 2 : 3;
      ranked.push({ rank, row });
    }
    // Keep demos and saved players discoverable even with hundreds of matches on a map.
    const counts = new Map(), hits = [];
    for (const { row } of ranked.sort((a, b) => a.rank - b.rank)) {
      const count = counts.get(row.kind) || 0;
      if (count === 25) continue;
      counts.set(row.kind, count + 1);
      hits.push(row);
    }
    if ((playerName.test(text) || (text.includes("/") && globalThis.PlayerInsights?.identifier(text))) && !hits.some(row => row.kind === 'Player' && normalize(row.title) === phrase)) {
      hits.push({ kind: 'Player', title: text, info: 'Look up in Player Summary', player: text });
    }
    return hits;
  }

  function matchRows(snapshot, identifier) {
    const records = identifier && snapshot?.profiles?.[identifier.toLowerCase()]?.records;
    if (!Array.isArray(records)) return [];
    return records.filter(r => r?.externalId && r.identifier?.toLowerCase() === identifier.toLowerCase()).map(r => ({
      kind: 'Match', title: [r.map, r.label].filter(Boolean).join(' · ') || 'FACEIT match',
      info: [r.score, r.playedAt && new Date(r.playedAt).toLocaleDateString()].filter(Boolean).join(' · '),
      keywords: [r.externalId, r.playedAt, ...(r.teammates || [])].join(' '),
      matchId: r.externalId, identifier
    }));
  }

  // Store logical dimensions so moving a compact window between monitors
  // with different scale factors doesn't change the restored layout.
  async function toggleSize(api, previous) {
    const win = api.getCurrentWindow();
    const maximized = await win.isMaximized();
    if (maximized) await win.unmaximize();
    try {
      if (previous) {
        await win.setSize(new api.LogicalSize(previous.width, previous.height));
        if (previous.maximized) await win.maximize();
        return null;
      }
      const logical = (await win.innerSize()).toLogical(await win.scaleFactor());
      const width = Math.round(logical.width), height = Math.round(logical.height);
      await win.setSize(new api.LogicalSize(Math.min(width, 540), Math.min(height, 680)));
      return { width, height, maximized };
    } catch (error) {
      if (maximized) await win.maximize();
      throw error;
    }
  }

  if (typeof module === 'object') {
    module.exports = { search, matchRows, toggleSize };
    return;
  }

  const $ = id => document.getElementById(id);
  const compact = $('compact-window'), dialog = $('quick-search');
  const input = $('quick-query'), list = $('quick-list'), status = $('quick-status');
  const api = window.__TAURI__?.window;
  const compactKey = 'cstracker-compact-restore';
  const read = key => {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  };
  const saved = read(compactKey);
  let restore = Number.isFinite(saved?.width) && saved.width >= 480 &&
    Number.isFinite(saved.height) && saved.height >= 600 ? saved : null;

  function displayMode() {
    document.body.classList.toggle('launcher-compact', !!restore);
    compact.setAttribute('aria-pressed', String(!!restore));
    compact.querySelector('span').textContent = restore ? 'Restore' : 'Compact';
    compact.title = restore ? 'Restore previous window size' : 'Compact window';
  }
  compact.hidden = !api?.getCurrentWindow;
  displayMode();
  compact.onclick = async () => {
    if (compact.disabled || compact.hidden) return;
    compact.disabled = true;
    $('compact-error').hidden = true;
    try {
      restore = await toggleSize(api, restore);
      displayMode();
      try {
        if (restore) localStorage.setItem(compactKey, JSON.stringify(restore));
        else localStorage.removeItem(compactKey);
      } catch { /* The in-memory restore action remains available. */ }
    } catch {
      $('compact-error').textContent = 'Could not resize the window. Try again after restoring it from the title bar.';
      $('compact-error').hidden = false;
    } finally { compact.disabled = false; }
  };

  const settings = [
    ['setup-wizard-section', 'API keys', 'FACEIT Steam Leetify'],
    ['discord-alerts-section', 'Discord alerts', 'notifications webhook'],
    ['player-tracking-section', 'Player tracking', 'follow Discord'],
    ['gsi-section', 'Live match data', 'GSI config'],
    ['welcome-design', 'Welcome screen', 'startup animation'],
    ['ui-theme-section', 'UI theme', 'HUD glass'],
    ['font-heading', 'Font style', 'typography text size larger modern minimal tactical'],
    ['bg-mode', 'App background', 'image opacity color matrix galaxy cherry blossom garden aurora mountains lanterns rain'],
    ['display-section', 'Stat columns & display', 'compact tracker'],
    ['tray-behavior-section', 'Window & tray behavior', 'quit close'],
    ['software-update-section', 'Software update', 'version'],
    ['hq-journal-panel', 'Weekly objectives', 'journal notes'],
    ['hq-graph', 'ELO history', 'trend progress rating'],
    ['hq-week', 'Weekly report', 'form results week'],
    ['hq-calendar', 'Performance calendar', 'last 30 days'],
    ['hq-bests', 'Personal records', 'best matches'],
    ['hq-maps-panel', 'Map strengths', 'map breakdown'],
    ['hq-squad', 'Teammates', 'duos shared matches'],
    ['hq-filter-panel', 'Match filters', 'map teammate date'],
    ['hq-library-panel', 'Local demos', 'review library']
  ];
  function index() {
    const rows = Array.from($('launcher-menu-pages').querySelectorAll('button'), button => ({
      kind: 'Page', title: button.querySelector('.nav-label').textContent,
      keywords: button.dataset.tabTarget === 'tab-demo-analyzer' ? 'studio replay demo analyzer' : button.id === 'open-deathmatch' ? 'dm servers' : '',
      button
    }));
    if (!compact.hidden) rows.push({ kind: 'Window', title: compact.title, keywords: 'compact resize', button: compact });
    for (const [id, title, keywords] of settings) {
      const target = $(id);
      if (target) rows.push({ kind: id.startsWith('hq-') ? 'Player HQ' : 'Settings', title, keywords, target });
    }
    const owner = window.CSTrackerAccountStatus ? window.CSTrackerAccountStatus.faceit : read('cstracker-player-hq-identity');
    try { rows.push(...matchRows(read('cstracker-player-hq-v1'), owner?.providerUserId)); }
    catch { /* A damaged snapshot should not block other search sources. */ }
    const known = new Set(rows.map(r => r.matchId));
    for (const match of document.querySelectorAll('#fmh-root .fmh-row')) {
      if (known.has(match.dataset.matchId)) continue;
      rows.push({ kind: 'Match', title: match.querySelector('.fmh-row-title').textContent,
        info: match.querySelector('.fmh-row-sub').textContent, keywords: match.dataset.matchId,
        matchId: match.dataset.matchId, identifier: match.dataset.identifier });
    }
    return rows;
  }

  let rows = [], hits = [], selected = -1, generation = 0, pending = false;
  function select(index) {
    list.children[selected]?.setAttribute('aria-selected', 'false');
    selected = index;
    const option = list.children[selected];
    if (!option) { input.removeAttribute('aria-activedescendant'); return; }
    option.setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', option.id);
    option.scrollIntoView({ block: 'nearest' });
  }
  function render(keepSelection = false) {
    const previous = keepSelection && hits[selected];
    hits = search(rows, input.value);
    list.replaceChildren();
    hits.forEach((hit, i) => {
      const option = document.createElement('div');
      option.id = 'quick-hit-' + i;
      option.setAttribute('role', 'option');
      for (const value of [hit.kind, hit.title, hit.info || '']) {
        const span = document.createElement('span');
        span.textContent = value;
        option.append(span);
      }
      option.onclick = () => choose(hit);
      list.append(option);
    });
    status.textContent = hits.length ? '↑ ↓  Navigate      Enter  Open      Esc  Close' : 'No results. Try a map, nickname or page.';
    select(hits.length ? Math.max(0, hits.indexOf(previous)) : -1);
  }
  async function choose(hit) {
    if (!hit || pending) return;
    const token = generation;
    if (hit.demoId || hit.matchId) {
      pending = true;
      status.textContent = 'Opening…';
      try {
        if (hit.demoId) await window.__TAURI__.core.invoke('open_player_hq_demo', { id: hit.demoId, round: null });
        else await window.__TAURI__.core.invoke('open_match_summary_window', { matchId: hit.matchId, identifier: hit.identifier });
        if (token === generation) dialog.close();
      } catch {
        if (token === generation) status.textContent = 'Could not open this item. Check that it is still available in CS Tracker.';
      } finally { pending = false; }
      return;
    }
    dialog.close();
    if (hit.button) hit.button.click();
    else if (hit.target) {
      window.activateTab(hit.target.closest('.launcher-tab-panel').id);
      if (hit.target.id.startsWith('hq-')) window.HQDashboard?.revealTarget(hit.target);
      if (hit.target.tagName === 'DETAILS') hit.target.open = true;
      const section = hit.target.closest('.launcher-section') || hit.target;
      section.scrollIntoView({ block: 'start' });
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
        section.animate([{ outline: '2px solid #78b0ff' }, { outline: '2px solid transparent' }], 1000);
    } else if (hit.player) {
      window.activateTab('tab-player-summary');
      $('launcher').scrollTop = 0;
      $('ps-nickname-input').value = hit.player;
      $('ps-lookup-btn').click();
    }
  }
  const busy = () => document.querySelector('#welcome-overlay:not([hidden]), #onboarding-overlay:not([hidden]):not(.onb-hidden), #startup-loading-overlay:not(.hidden), dialog[open]') ||
    $('confirm-dialog-overlay').getClientRects().length;
  function open() {
    if (busy() || pending) return;
    document.getElementById("launcher-menu").open = false;
    rows = index();
    input.value = '';
    dialog.showModal();
    render();
    const token = ++generation;
    // Load the two local lists once per opening, never on a keystroke.
    const append = entries => {
      if (token !== generation || !dialog.open || pending) return;
      rows.push(...entries);
      if (input.value) render(true);
    };
    window.SavedPlayersClient?.listSavedPlayers().then(players => {
      append((players || []).map(p => {
        const player = p.profile?.faceit?.nickname || p.identifier;
        return { kind: 'Player', title: p.profile?.nickname || player, info: 'Saved player', keywords: player, player };
      }).filter(p => playerName.test(p.player)));
    }).catch(() => {});
    window.__TAURI__?.core?.invoke('list_past_demos').then(demos => {
      append(demos.map(d => ({ kind: 'Demo', title: d.fileName, info: d.mapName,
        keywords: (d.players || []).join(' '), demoId: d.id })));
    }).catch(() => {});
  }
  $('quick-open').onclick = open;
  $('quick-close').onclick = () => dialog.close();
  dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
  input.oninput = () => render();
  input.onkeydown = event => {
    if (event.isComposing || !hits.length) return;
    if (event.key === 'Enter') choose(hits[selected]);
    else if (event.key === 'ArrowDown') select((selected + 1) % hits.length);
    else if (event.key === 'ArrowUp') select((selected + hits.length - 1) % hits.length);
    else return;
    event.preventDefault();
  };
  document.addEventListener('keydown', event => {
    if (!event.ctrlKey || event.shiftKey || event.altKey || event.isComposing || event.key.toLowerCase() !== 'k') return;
    event.preventDefault();
    if (event.repeat) return;
    if (dialog.open) dialog.close();
    else open();
  });
  window.addEventListener('cstracker-account-status', () => {
    if (!dialog.open || pending) return;
    rows = index().concat(rows.filter(row => row.kind === 'Player' || row.kind === 'Demo'));
    render(true);
  });
})();

(() => {
  const $ = id => document.getElementById(id);
  const invoke = (command, args) => window.__TAURI__.core.invoke(command, args);
  const el = (tag, text = '', className = '') => {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = className;
    return node;
  };
  const button = (text, className, handler) => {
    const node = el('button', text, className);
    node.type = 'button';
    node.onclick = handler;
    return node;
  };
  const PROBE_AGE = 90_000;
  let measuring = false, automaticTimer, measurementPromise, quickPending = false;
  let cards = [], loaded = 0, busy = false, joining = false, selected = null;
  let detailToken = 0, providerAvailable = false, providerFilter = '';
  const probes = new Map(), pingNodes = new Map(), visibleServers = new Set();
  const checking = new Set();
  const visibilityObserver = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) visibleServers.add(entry.target.dataset.ip);
      else visibleServers.delete(entry.target.dataset.ip);
    }
    scheduleMeasurement();
  }, {rootMargin:'150px'}) : null;
  function updatePing(card) {
    const node = pingNodes.get(card.ip);
    if (!node) return;
    if (card.clubOnly) { node.textContent='—'; node.title='No direct ping for saved addresses'; node.className='ping'; return; }
    const result = probe(card), ping = result?.info?.ping;
    node.textContent = ping != null ? ping + ' ms' : result?.error ? 'No response' : checking.has(card.ip) ? 'Checking ping…' : 'Queued';
    node.className = 'ping' + (ping == null ? '' : ping < 30 ? ' good' : ping <= 80 ? ' mid' : ' bad');
    node.title = result?.error ? 'The server did not answer the query. Retrying automatically.' : 'Server query latency from this PC';
  }
  let favorites = new Set();
  try { favorites = new Set(JSON.parse(localStorage.getItem('dm-favorites') || '[]')); } catch {}

  const limit = (id, min, max, fallback) => Math.max(min, Math.min(max, Math.trunc(Number($(id).value) || fallback)));
  const free = () => limit('free', 1, 20, 2);
  const maxPing = () => limit('ping', 10, 500, 80);
  const title = card => (card.lines || []).filter(Boolean).join(' · ') || card.ip;
  const probe = card => {
    const result = probes.get(card.ip);
    return result && Date.now() - result.at < PROBE_AGE ? result : null;
  };
  const isCyber = card => card.provider === 'cybershoke';
  let savedClub=window.DmSessions?.getClub?.()||[], clubCards=[], clubVersion=0, previousRegion='';
  const savedTier = card => isCyber(card) && savedClub.find(entry=>entry.ip===card.ip)?.tier;
  const exclusive = card => isCyber(card) && (card.tier || savedTier(card));
  const clubMessage = text => { $('club-message').textContent=text; };
  async function syncClub() {
    const version=++clubVersion;
    clubCards=[];
    $('club-saved').replaceChildren();
    if (providerFilter!=='club') return;
    const missing=[];
    for (const entry of savedClub) {
      const item=el('div','','club-entry');
      const state=el('small','In catalog');
      item.append(el('b', entry.tier),el('span',entry.ip),state,button('Remove','',()=>saveClub(entry.ip,'remove')));
      $('club-saved').append(item);
      if (!cards.some(c=>isCyber(c)&&c.ip===entry.ip)) {
        state.textContent='Checking…';
        missing.push({entry,state});
      }
    }
    render();
    for (const {entry,state} of missing) {
      if (version!==clubVersion) return;
      try {
        const card=await invoke('dm_club_card',{ip:entry.ip});
        if (version!==clubVersion) return;
        if (card?.ip!==entry.ip) throw Error();
        clubCards.push({...card,tier:entry.tier,checkedAt:Date.now()});
        state.textContent='Visible';
        render();
      } catch {
        if (version!==clubVersion) return;
        state.textContent='No live data · join on CYBERSHOKE first';
        const timer=button('I joined · Start timer','dm-btn',async()=>{
          try {
            await window.DmSessions.startTimer(entry.ip);
            $('dm-pulse').click();
          } catch (e) { clubMessage(e.message); }
        });
        state.after(timer);
      }
    }
  }
  async function saveClub(ip,tier) {
    try {
      await window.DmSessions.saveServer(ip,tier);
      $('club-ip').value='';
      clubMessage(tier==='remove'?'Removed.':'Saved for your linked Steam account.');
    } catch (e) { clubMessage(e.message); }
  }
  $('club-open').onclick=()=>invoke('dm_open_club').catch(()=>clubMessage('Open cybershoke.net/cs2/servers/dm in your browser.'));
  $('club-current').onclick=async()=>{
    $('club-current').disabled=true;
    clubMessage('Checking your Steam presence…');
    try {
      const {ip}=await window.DmSessions.currentServer();
      $('club-ip').value=ip;
      clubMessage('Confirm this is a CYBERSHOKE DM server before saving. Saving checks the address with CYBERSHOKE.');
    } catch (e) { clubMessage(e.message); }
    finally { $('club-current').disabled=false; }
  };
  $('club-form').onsubmit=event=>{
    event.preventDefault();
    const ip=$('club-ip').value.trim().replace(/^(connect\s+|steam:\/\/connect\/)/i,'');
    if (!/^\d{1,3}(?:\.\d{1,3}){3}:\d{1,5}$/.test(ip)) return clubMessage('Paste only an IPv4 address and port, without a password.');
    void saveClub(ip,$('club-tier').value);
  };
  window.setDmClub=entries=>{
    if (JSON.stringify(entries)===JSON.stringify(savedClub)) return;
    savedClub=entries;
    void syncClub();
    render();
  };
  const providerName = card => isCyber(card) ? 'CYBERSHOKE' : card.provider === 'pracc' ? 'PRACC' : 'WarmupServer';
  const level = value => Number.isInteger(value) && value >= 1 && value <= 10 ? value : null;
  const stat = (value, suffix = '') => value == null || value === '' ? '—' : String(value) + suffix;
  function levelIcon(value) {
    const rank = level(value);
    if (!rank) return el('span', '—');
    const image = el('img', '', 'faceit-icon');
    image.src = 'assets/faceit-levels/level' + rank + '.png';
    image.alt = 'FACEIT level ' + rank;
    image.title = image.alt;
    return image;
  }
  const map = card => probe(card)?.info?.map || card.map || 'Unknown map';
  const emblems = new Map([
    ...['ancient','cache','dust2','inferno','mirage','nuke'].map(key => [key, 'png']),
    ...['anubis','brewery','overpass','ravine','train','vertigo'].map(key => [key, 'svg'])
  ]);
  const mapKey = name => String(name).toLowerCase().replace(/^de_/, '').replace(/_fps$/, '');
  const mapName = name => {
    const key = mapKey(name);
    if (!emblems.has(key) || key !== String(name).toLowerCase().replace(/^de_/, '')) return name;
    return key === 'dust2' ? 'Dust II' : key[0].toUpperCase() + key.slice(1);
  };
  function updateOverview() {
    const key = mapKey($('map').value);
    const overview = emblems.has(key) && !['brewery', 'ravine'].includes(key) ? key : 'ancient';
    const image = $('overview-map');
    if (image.dataset.map !== overview) {
      image.dataset.map = overview;
      image.src = 'assets/demo-radars/radars/de_' + overview + '.png';
    }
  }
  function loadingRows(count) {
    return Array.from({length:count}, () => {
      const row = el('div', '', 'loading-row');
      row.setAttribute('aria-hidden', 'true');
      row.append(el('i'), el('i'), el('i'));
      return row;
    });
  }

  function population(card) {
    const info = probe(card)?.info;
    if (info && !isCyber(card) && card.provider !== 'pracc') return { humans: Math.max(0, info.players - info.bots), slots: info.slots, source: 'Direct query' };
    const live = card.live || {};
    const age = (live.age_seconds ?? Infinity) + (Date.now() - (card.checkedAt??loaded)) / 1000;
    const fresh = live.freshness === 'fresh' && age < 900;
    return {
      humans: fresh ? live.server_current_users : null,
      slots: live.server_total_shown_slots ?? card.slots_configured,
      source: fresh ? 'Provider snapshot' : 'Population unavailable'
    };
  }

  function filtered() {
    const term = $('search').value.trim().toLowerCase();
    return [...cards,...clubCards].filter(card =>
      (providerFilter==='club' ? exclusive(card) : !providerFilter || (card.provider || 'warmup') === providerFilter) &&
      (!$('mode').value || window.DeathmatchModel.modeOf(card) === $('mode').value) &&
      (!$('region').value || String(card.region).toLowerCase().includes($('region').value.toLowerCase())) &&
      (!$('map').value || map(card) === $('map').value) &&
      [map(card), mapName(map(card)), card.city, card.region, card.mode, title(card),exclusive(card)||''].join(' ').toLowerCase().includes(term) &&
      (!$('favorites').checked || favorites.has(card.ip)));
  }

  function eligible(card) {
    if (exclusive(card)) return false;
    const info = probe(card)?.info;
    return info && info.ping <= maxPing() && info.slots - info.players >= free()
      && info.players > info.bots && snapshotHasRoom(card);
  }

  function snapshotHasRoom(card) {
    if (!isCyber(card)) return true;
    const { humans, slots } = population(card);
    return humans == null || slots == null || slots - humans >= free();
  }

  function byPing(a, b) {
    return (probe(a)?.info?.ping ?? Infinity) - (probe(b)?.info?.ping ?? Infinity);
  }

  function serverLabel(card) {
    const location = card.city || card.region;
    return (card.lines || []).filter(part => part && part !== location).join(' · ') || title(card);
  }
  const headers = document.querySelectorAll('.columns [data-sort]');
  const collator = new Intl.Collator('en', {numeric:true, sensitivity:'base'});
  const values = {
    server: serverLabel, provider: providerName, faceit: card => level(card.faceit_avg),
    players: card => population(card).humans, ping: card => probe(card)?.info?.ping
  };
  function sortServers(rows) {
    const [key, reverse] = $('sort').value.split('-');
    const descending = ['players','faceit'].includes(key) !== Boolean(reverse);
    for (const header of headers) {
      const active = header.dataset.sort === key;
      const direction = descending ? 'descending' : 'ascending';
      header.dataset.direction = active ? direction : '';
      header.setAttribute('aria-pressed', String(active));
      header.setAttribute('aria-label', 'Sort by ' + header.dataset.sort + (active ? ', currently ' + direction : ''));
    }
    if (!values[key]) return rows.sort((a,b) => Number(Boolean(eligible(b))) - Number(Boolean(eligible(a)))
      || byPing(a,b) || (population(b).humans ?? -1) - (population(a).humans ?? -1));
    const snapshot = new Map(rows.map(card => [card,values[key](card)]));
    return rows.sort((a,b) => {
      const x = snapshot.get(a), y = snapshot.get(b);
      // Missing readings stay at the bottom in either direction.
      if (x == null || y == null) return Number(x == null) - Number(y == null) || byPing(a,b);
      const delta = typeof x === 'string' ? collator.compare(x,y) : x - y;
      return (descending ? -delta : delta) || byPing(a,b);
    });
  }
  for (const header of headers) header.addEventListener('click', () => {
    const key = header.dataset.sort;
    $('sort').value = $('sort').value === key ? key + '-reverse' : key;
    render();
    scheduleMeasurement();
  });

  function tile(card) {
    const { humans, slots, source } = population(card);
    const article = el('article', '', 'tile');
    article.dataset.ip = card.ip;
    article.dataset.source = card.provider || 'warmup';
    visibilityObserver?.observe(article);
    const top = el('div', '', 'top');
    const provider = el('span', '', 'prov');
    provider.append(el('i'), document.createTextNode(providerName(card)));
    const pingLabel = el('span');
    pingNodes.set(card.ip, pingLabel);
    updatePing(card);
    top.append(provider, pingLabel);

    const main = el('div', '', 'main');
    const currentMap = map(card), key = mapKey(currentMap);
    const badge = el('div', '', 'emblem');
    badge.setAttribute('aria-hidden','true');
    if (emblems.has(key)) {
      const icon = el('img');
      icon.src = 'assets/map-icons/' + key + '.' + emblems.get(key);
      icon.alt = '';
      icon.loading = 'lazy';
      badge.append(icon);
    } else {
      badge.append(el('span', key.slice(0, 2).toUpperCase()));
    }
    const identity = el('div', '', 'identity');
    const location = card.city || card.region;
    const label = serverLabel(card);
    const name = button(label, 'name', () => details(card));
    if (exclusive(card)) name.append(el('span',exclusive(card),'club-tag'));
    name.title = 'View players on ' + title(card);
    name.setAttribute('aria-label', 'View players on ' + title(card) + ', ' + currentMap);
    identity.append(name, el('div', [mapName(currentMap), location].filter(Boolean).join(' · '), 'map'));
    const average = level(card.faceit_avg);
    const rank = el('div', '', 'faceit-average');
    if (average) {
      rank.append(levelIcon(average), el('span', 'Avg ' + average));
    } else {
      rank.textContent = '—';
      rank.title = 'FACEIT average unavailable';
    }
    main.append(badge, identity, rank);

    const meter = el('div', '', 'slots');
    meter.setAttribute('aria-hidden', 'true');
    const fill = el('span', '', 'fill');
    meter.hidden = humans == null || !(slots > 0);
    if (!meter.hidden) fill.style.width = Math.min(100, humans / slots * 100) + '%';
    meter.append(fill);

    const footer = el('div', '', 'foot');
    const info = el('div', '', 'population');
    info.append(el('span', (humans ?? '—') + ' / ' + (slots ?? '—')), meter);
    info.title = 'Human players / slots · ' + source;
    const star = button(favorites.has(card.ip) ? '★' : '☆', 'favorite', () => {
      if (favorites.has(card.ip)) favorites.delete(card.ip);
      else favorites.add(card.ip);
      try { localStorage.setItem('dm-favorites', JSON.stringify([...favorites])); } catch {}
      if ($('favorites').checked) render();
      else {
        star.textContent = favorites.has(card.ip) ? '★' : '☆';
        star.setAttribute('aria-pressed', String(favorites.has(card.ip)));
      }
    });
    star.setAttribute('aria-label', 'Favorite ' + title(card));
    star.setAttribute('aria-pressed', String(favorites.has(card.ip)));
    const connect = button('Join', 'join', () => {
      void details(card);
      void join(card);
    });
    connect.disabled = joining;
    footer.append(info, star, connect);
    article.append(top, main, footer);
    return article;
  }

  function render() {
    const rows = sortServers(filtered());
    visibilityObserver?.disconnect();
    visibleServers.clear();
    pingNodes.clear();
    const firstLoad = busy && !cards.length;
    $('grid').setAttribute('aria-busy', String(firstLoad));
    $('matches').textContent = firstLoad ? '' : String(rows.length);
    updateOverview();
    const empty = providerFilter==='club' ? 'No visible PRO or Private DM servers match. Save a server above or check your filters.' :
      !providerAvailable && !cards.length ? 'Unable to load servers. Try refreshing the list.' :
      $('favorites').checked && !favorites.size ? 'Star a server to save it here.' : 'No servers match these filters.';
    $('grid').replaceChildren(...(firstLoad ? loadingRows(7) : rows.length ? rows.map(tile) : [el('div',empty,'empty')]));
    $('find').disabled = busy || joining || quickPending || !rows.some(card=>!exclusive(card));
    $('refresh').disabled = busy;
  }

  function updateFreshness() {
    const age = Math.max(0, Math.floor((Date.now() - loaded) / 1000));
    $('freshness').dataset.ready = String(providerAvailable && age < 60);
    $('ago').textContent = loaded ? 'List fetched ' + age + 's ago' : 'Waiting for provider';
  }

  async function refresh() {
    if (busy) return false;
    busy = true;
    $('status').textContent = 'Loading the server list…';
    render();
    try {
      const catalog = await invoke('dm_catalog');
      cards = catalog.cards.filter(card => typeof card.ip === 'string');
      if(providerFilter==='club') void syncClub();
      const previousMap = $('map').value;
      const maps = [...new Set(cards.map(card => card.map).filter(Boolean))].sort();
      $('map').replaceChildren(new Option('All maps', ''), ...maps.map(name => new Option(mapName(name), name)));
      $('map').value = maps.includes(previousMap) ? previousMap : '';
      loaded = Date.now();
      providerAvailable = true;
      const unavailable = [['warmup', 'WarmupServer'], ['cybershoke', 'CYBERSHOKE'], ['pracc', 'PRACC']]
        .filter(([key]) => catalog.errors?.[key]).map(([, name]) => name);
      $('status').textContent = cards.length + ' servers.'
        + (unavailable.length ? ' Unavailable: ' + unavailable.join(', ') + '.' : ' Ping updates automatically.');
      return true;
    } catch (error) {
      providerAvailable = false;
      $('status').textContent = 'Provider unavailable: ' + String(error);
      return false;
    } finally {
      busy = false;
      updateFreshness();
      render();
    }
  }

  function measure(quick = false) {
    if (measurementPromise) return measurementPromise;
    measurementPromise = runMeasurement(quick).finally(() => {
      measurementPromise = null;
      if (!document.hidden && !quickPending && filtered().some(card => !card.clubOnly && !probe(card))) scheduleMeasurement();
    });
    return measurementPromise;
  }

  async function runMeasurement(quick = false) {
    if (busy || measuring) return;
    measuring = true;
    const queue = filtered().filter(card => !card.clubOnly && (quick ? !exclusive(card)&&snapshotHasRoom(card) : !probe(card)))
      .sort((a, b) => quick
        ? (population(b).humans ?? -1) - (population(a).humans ?? -1)
        : Number(visibleServers.has(b.ip)) - Number(visibleServers.has(a.ip)) || (probes.get(a.ip)?.at ?? 0) - (probes.get(b.ip)?.at ?? 0)).slice(0, quick ? 60 : 24);
    const total = queue.length;
    let completed = 0;
    if (!total) { measuring = false; return; }
    if (quick) busy = true;
    if (quick) $('status').textContent = 'Checking the best servers for you…';
    if (quick) render();
    try {
      await Promise.all(Array.from({length: 4}, async () => {
        while (queue.length && (quick || !document.hidden)) {
          const card = queue.shift();
          checking.add(card.ip);
          updatePing(card);
          try {
            const info = await invoke('dm_probe', {ip: card.ip});
            probes.set(card.ip, {info, at: Date.now()});
          } catch (error) {
            probes.set(card.ip, {error: String(error), at: Date.now()});
          }
          checking.delete(card.ip);
          updatePing(card);
          if (quick) $('status').textContent = 'Checking servers · ' + (++completed) + ' / ' + total;
        }
      }));
    } finally {
      measuring = false;
      if (quick) busy = false;
      // Re-sort once per batch. Never move a join button under the pointer.
      if (quick || (!document.hidden && !$('grid').contains(document.activeElement)
          && !$('grid').matches(':hover'))) render();
    }
  }

  async function details(card) {
    selected = card;
    const token = ++detailToken;
    const cyber = isCyber(card);
    const pracc = card.provider === 'pracc';
    const summary = $('faceit-average');
    const suppliedAverage = level(card.faceit_avg);
    $('detail-provider').textContent = providerName(card);
    $('details').dataset.source = card.provider || 'warmup';
    $('name').textContent = title(card);
    summary.replaceChildren(el('strong', 'FACEIT AVG'), suppliedAverage ? levelIcon(suppliedAverage) : el('span', 'Unavailable'));
    if (suppliedAverage) summary.append(el('b', String(suppliedAverage)), el('small', 'Provider average'));
    $('player-note').textContent = cyber ? 'Current session statistics from CYBERSHOKE.'
      : pracc ? 'PRACC supplies public nicknames only. FACEIT levels, session stats and some names are unavailable.'
      : 'WarmupServer reports server score and connected time. Some player names are withheld.';
    $('meta').textContent = [map(card), card.city || card.region, card.ip].filter(Boolean).join(' · ');
    $('players').setAttribute('aria-busy','true');
    $('players').replaceChildren(...loadingRows(4));
    $('join-status').textContent = '';
    $('join-session').hidden=true;
    if (!$('details').open) $('details').showModal();
    try {
      const rows = await invoke('dm_players', {ip: card.ip,club:!!card.clubOnly});
      if (token !== detailToken) return;
      const table = el('table');
      const head = table.createTHead().insertRow();
      const columns = cyber ? ['Player', 'FACEIT', 'Kills', 'K/D', 'HS%', 'TTK', 'In game']
        : pracc ? ['Player', 'FACEIT'] : ['Player', 'Server score', 'Time in server'];
      for (const label of columns) head.append(el('th', label));
      const body = table.createTBody();
      const knownLevels = rows.map(player => level(player.faceitLevel)).filter(Boolean);
      if (knownLevels.length) {
        const average = knownLevels.reduce((sum, rank) => sum + rank, 0) / knownLevels.length;
        summary.replaceChildren(el('strong', 'FACEIT AVG'), levelIcon(Math.round(average)),
          el('b', average.toFixed(1)), el('small', knownLevels.length + '/' + rows.length + ' players ranked'));
      }
      for (const player of rows) {
        const row = body.insertRow();
        const name = typeof player.name === 'string' ? player.name.trim() : '';
        const time = Number.isFinite(player.seconds) ? Math.floor(player.seconds / 60) + ' min' : '—';
        row.append(el('td', name || 'Name unavailable'));
        if (cyber) {
          const rank = el('td');
          rank.append(levelIcon(player.faceitLevel));
          const kd = player.kd ?? (player.deaths > 0 && Number.isFinite(player.kills) ? (player.kills / player.deaths).toFixed(2) : null);
          const hs = player.hs ?? (player.kills > 0 && Number.isFinite(player.headshots) ? Math.round(player.headshots / player.kills * 100) + '%' : null);
          row.append(rank, el('td', stat(player.kills)), el('td', stat(kd)),
            el('td', stat(hs)), el('td', stat(player.ttk, ' ms')), el('td', time));
        } else if (pracc) {
          row.append(el('td', 'Unavailable'));
        } else {
          row.append(el('td', name ? stat(player.score) : '—'), el('td', time));
        }
      }
      $('players').replaceChildren(rows.length ? table : el('p', 'No players reported.'));
    } catch (error) {
      if (token === detailToken) $('players').textContent = 'Player list unavailable: ' + String(error);
    } finally {
      if (token === detailToken) $('players').setAttribute('aria-busy','false');
    }
  }

  async function join(card) {
    if (joining) return;
    joining = true;
    $('join').disabled = true;
    $('join-status').textContent = 'Checking current capacity…';
    render();
    try {
      await invoke('dm_join', {ip: card.ip, minFree: free(),club:!!card.clubOnly});
      window.DmSessions?.join(card.ip);
      if (selected===card) {
        $('join-status').textContent = 'Sent to Steam. Check tracking after you connect.';
        $('join-session').hidden=false;
      }
    } catch (error) {
      if (selected===card) $('join-status').textContent = String(error);
    } finally {
      joining = false;
      $('join').disabled = false;
      render();
    }
  }

  const providerButtons = document.querySelectorAll('[data-provider]');
  for (const control of providerButtons) control.onclick = () => {
    const wasClub=providerFilter==='club';
    providerFilter = control.dataset.provider;
    const club=providerFilter==='club';
    $('club-panel').hidden=!club;
    if (club && !wasClub) { previousRegion=$('region').value; $('region').value=''; }
    if (!club && wasClub) $('region').value=previousRegion;
    void syncClub();
    for (const other of providerButtons) other.setAttribute('aria-pressed', String(other === control));
    render();
    scheduleMeasurement();
  };

  $('details').addEventListener('close', () => { detailToken++; selected = null; });
  $('join').onclick = () => selected && join(selected);
  $('join-session').onclick = () => { $('details').close(); $('dm-pulse').click(); };
  $('refresh').onclick = async () => { await refresh(); scheduleMeasurement(); };
  $('find').onclick = async () => {
    if (busy || joining || quickPending) return;
    quickPending = true;
    render();
    try {
    if (measurementPromise) {
      $('status').textContent = 'Finding your server…';
      await measurementPromise;
    }
    if ((!providerAvailable || Date.now() - loaded > 60_000) && !await refresh()) return;
    await measure(true);
    const best = filtered().filter(eligible).sort(byPing)[0];
    if (!best) {
      $('status').textContent = 'No occupied server meets the ping and free-slot limits.';
      return;
    }
    $('status').textContent = 'Selected ' + title(best) + ' · ' + probe(best).info.ping + ' ms.';
    void details(best);
    await join(best);
    } finally { quickPending = false; render(); }
  };
  function scheduleMeasurement() {
    clearTimeout(automaticTimer);
    automaticTimer = setTimeout(() => { if (!document.hidden) void measure(); }, 500);
  }
  for (const id of ['region', 'map', 'mode', 'search', 'sort', 'ping', 'free', 'favorites']) {
    $(id).addEventListener('input', () => { render(); scheduleMeasurement(); });
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) scheduleMeasurement();
  });
  setInterval(() => { if (!document.hidden && !busy && !joining && !quickPending) void measure(); }, 30_000);
  setInterval(async () => {
    if (!document.hidden && !busy && !measuring && !joining && !quickPending) {
      await refresh();
      if (selected && $('details').open) void details(cards.find(card => card.ip === selected.ip) || selected);
    }
  }, 60_000);
  setInterval(updateFreshness, 1000);
  setInterval(() => { if (!document.hidden && !busy && !$('grid').contains(document.activeElement)) render(); }, PROBE_AGE);
  void refresh().then(scheduleMeasurement);
})();

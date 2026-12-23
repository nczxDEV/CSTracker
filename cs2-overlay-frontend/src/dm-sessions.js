(() => {
  const dash = '—';
  const elapsed = row => Math.max(0, row.ended - row.started);
  function duration(ms) {
    const sec = Math.floor(ms / 1000);
    if (sec>=3600) return Math.floor(sec/3600)+'h '+Math.floor(sec/60)%60+'m '+sec%60+'s';
    return Math.floor(sec / 60) + 'm ' + String(sec % 60).padStart(2, '0') + 's';
  }
  function metrics(row) {
    const time = elapsed(row);
    return {
      time: duration(time),
      kd: row.deaths && row.kills!=null ? (row.kills / row.deaths).toFixed(2) : dash,
      hs: row.kills && row.headshots != null ? Math.round(row.headshots * 100 / row.kills) + '%' : dash,
      kpm: row.statsSource==='provider' && row.scoreSeconds>0 && row.kills!=null ? (row.kills*60/row.scoreSeconds).toFixed(2)
        : time >= 1000 && row.tracking!=='basic' && !row.partial && row.kills!=null ? (row.kills * 60000 / time).toFixed(2) : dash,
      level: row.faceit == null ? dash : row.faceit.toFixed(1)
    };
  }
  function totals(rows) {
    const sum = fn => rows.reduce((acc, row) => acc + fn(row), 0);
    const scored=rows.filter(row=>row.kills!=null && row.deaths!=null);
    const kills = scored.length ? scored.reduce((n,r)=>n+r.kills,0) : null, deaths = scored.length ? scored.reduce((n,r)=>n+r.deaths,0) : null;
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
    unlinked: 'Link Steam to track sessions', waiting: 'Waiting for deathmatch',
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
        el('p', help[data.status] || 'Join a server through the Finder. Confirm your arrival here if automatic detection is unavailable.'));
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
      el('p', [date.format(row.started), live ? 'Playing' : row.reason, row.source === 'steam' ? 'Steam presence' : row.source==='confirmed'?'Confirmed timer':row.source==='roster'?'Server roster':'Finder join', sourceName(row),row.scoreAt?'Score at '+new Date(row.scoreAt).toLocaleTimeString():null].filter(Boolean).join('  ·  ')));
    const grid = el('div', '', 'session-grid');
    const lobby = stat('Lobby FACEIT', m.level);
    if (row.faceit != null) {
      const icon = el('img', '');
      icon.src = 'assets/faceit-levels/level' + Math.round(row.faceit) + '.png';
      icon.alt = '';
      lobby.lastChild.prepend(icon);
    }
    grid.append(stat(row.tracking==='basic'?'Est. time':'Time played', m.time), stat('K / D / A', [row.kills??dash,row.deaths??dash,row.assists ?? dash].join(' / ')),
      stat('K/D', m.kd), stat('Headshots', row.headshots == null ? dash : row.headshots + (row.kills ? ' · ' + m.hs : '')),
      stat('Kills / min', m.kpm), stat('Score', row.score), lobby);
    const source = row.samples ? row.samples + ' provider snapshot' + (row.samples === 1 ? '' : 's')
      : row.rated ? row.rated + ' of ' + row.rosterSize + ' players matched by Steam ID' : 'No lobby levels available';
    hero.append(grid, el('p', source + (row.partial && row.tracking!=='basic' ? ' · Time covers observed play only. Scores include earlier play.' : ''), 'session-source'));
    if (row.tracking==='basic' && !live) hero.append(button(row.kills==null?'Add score':'Edit score',()=>editScore(row)));
  }

  function sourceName(row) {
    if (row.tracking!=='basic') return 'GSI';
    if(row.statsSource==='provider' && row.matchMethod==='profile')return 'Auto · Steam name + avatar';
    if(row.statsSource==='provider' && row.matchMethod==='id')return 'Auto · Steam ID';
    return row.statsSource==='provider'?'Selected CYBERSHOKE row':row.statsSource==='manual'?'Manual score':'Time only';
  }
  function button(label,fn) {
    const b=el('button',label,'dm-btn');
    b.onclick=fn;
    return b;
  }
  let version=0;
  async function submit(payload, path='dm-control') {
    const token=++version;
    const res=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(payload),signal:AbortSignal.timeout(6000)});
    const next=await res.json();
    if (!res.ok) throw Error(next.message||'Try again.');
    if (token!==version) return;
    signature='';
    data=next;
    if (payload.action==='start'||payload.action==='stop') {selection='';$('session-filter').value='';}
    render();
  }
  async function currentServer() {
    const response=await fetch(base+'dm-current-server',{method:'POST',signal:AbortSignal.timeout(10000)});
    const result=await response.json();
    if (!response.ok) throw Error(result.message||'Unable to check Steam.');
    return result;
  }
  function editScore(row) {
    const dialog=$('dm-score-dialog');
    $('dm-kills').value=row.kills??'';
    $('dm-deaths').value=row.deaths??'';
    $('dm-hs').value=row.headshots??'';
    $('score-error').textContent='';
    $('score-caption').textContent=mapName(row)+' · '+date.format(row.started)+' · Saving replaces the recorded score and marks it as manual.';
    $('dm-score-form').onsubmit=async e=>{
      e.preventDefault();
      try {
        await submit({action:'score',id:row.id,kills:$('dm-kills').valueAsNumber,deaths:$('dm-deaths').valueAsNumber,
          headshots:$('dm-hs').value===''?null:$('dm-hs').valueAsNumber});
        dialog.close();
      } catch(err) { $('score-error').textContent=err.message; }
    };
    $('score-cancel').onclick=()=>dialog.close();
    dialog.showModal();
  }
  let manualSession='';
  function controls() {
    const box=$('dm-controls'), a=data.active, hint=data.pending, board=data.choices;
    const previous=$('dm-player')?.dataset.session===a?.id?$('dm-player')?.value:null;
    const act=payload=>{
      $('dm-feedback').textContent='';
      submit(payload).catch(e=>$('dm-feedback').textContent=e.message);
    };
    box.replaceChildren();
    const manual=id=>{
      box.append(button(manualSession===id?'Hide manual options':'Manual options',()=>{
        manualSession=manualSession===id?'':id;controls();
      }));
      return manualSession===id;
    };
    if (hint) {
      box.append(el('span',hint.provider+' · '+mapName(hint)+' — checking for your Steam profile…'));
      if(manual(hint.id))box.append(button('I joined · Start timer',()=>act({action:'start',id:hint.id})));
    } else if (a?.tracking==='basic') {
      if (a.provider==='CYBERSHOKE' && !a.manualOnly) {
        box.append(el('span',board?.lost?'Score paused. Check your row in Manual options.':board?.selected?'Following '+board.selected:
          board?.names?.length?'Time recorded · No unique Steam match yet.':'Checking the live scoreboard…'));
        if (board?.names?.length && manual(a.id)) {
          const pick=el('select');pick.id='dm-player';pick.setAttribute('aria-label','Your CYBERSHOKE name');
          pick.dataset.session=a.id;
          pick.append(new Option('Choose your name',''),...board.names.map(name=>new Option(name,name)));
          pick.value=board.names.includes(previous)?previous:board.selected||'';
          const confirm=button('This is me',()=>act({id:a.id,action:'identify',name:pick.value,at:board.at}));
          pick.onchange=()=>confirm.disabled=!pick.value;
          pick.onchange();
          box.append(pick,confirm);
        }
      } else box.append(el('span','Time tracking only. Add your score after the session.'));
      if (a.source==='confirmed') box.append(el('small','Stop when you leave · 3h max.'));
      box.append(button('Stop timer',()=>act({action:'stop',id:a.id})));
    } else if (!a && data.status==='waiting') {
      const hints={hidden:'Steam is hiding your server. Join CYBERSHOKE via Finder for automatic matching.',
        unavailable:'Steam is unavailable. You can still confirm a Finder join.',
        unknown:'No matching DM server in the provider catalogs.',stopped:'Timer stopped.'};
      box.append(el('span',!data.steamKey?'Join CYBERSHOKE via Finder. Auto matching needs a saved Steam name and avatar or a server Steam ID.':
        hints[data.signal]||'Auto detection on · Waiting for a visible Steam server address.'));
    }
    box.hidden=!box.childElementCount;
  }

  function render() {
    window.setDmClub?.(data.club||[]);
    if (!$('dm-analytics').hidden) window.DmAnalytics.render(data,openSession);
    const filter = $('session-filter').value;
    const rows = data.history.filter(row => !filter || row.provider === filter);
    const active = data.active;
    const current = rows.find(r => r.id === selection) || (active && (!filter || active.provider === filter) ? active : rows[0]);
    const pulse = $('dm-pulse');
    pulse.dataset.live = String(!!active);
    pulse.textContent = active ? 'Recording · ' + mapName(active) + ' · ' + duration(elapsed(active))
      : labels[data.status] + (data.history.length ? ' · ' + data.history.length + ' saved' : '');
    if ($('dm-sessions').hidden) return;
    controls();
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
      (all.kills??dash) + ' kills', (all.deaths??dash) + ' deaths', all.kd + ' K/D', all.hs + ' HS (known)'].join('   ·   ');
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
      name.append(el('small', row.provider+' · '+sourceName(row)));
      button.append(name);
      [date.format(row.started), (row.tracking==='basic'?'≈ ':'')+m.time, row.kills==null?dash:row.kills + ' / ' + row.deaths, m.kd, m.hs, m.level, row.score].forEach((value,i) => {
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
    const token=version;
    try {
      const response = await fetch(base + 'dm-sessions', { cache:'no-store', signal:AbortSignal.timeout(5000) });
      if (!response.ok) throw Error();
      const next = await response.json();
      if (version!==token) return;
      const key = JSON.stringify(next);
      if (key === signature) return;
      if (data.active?.id !== next.active?.id || next.status === 'unlinked') {
        selection = '';
        $('session-filter').value = '';
      }
      signature = key;
      data = next;
    } catch {
      if (version!==token) return;
      signature = '';
      data = { status:'offline', history:[] };
    } finally { busy = false; }
    render();
  }
  function openSession(id) {
    selection=id; $('session-filter').value='';show(true);
    $('session-hero').scrollIntoView({block:'nearest'});
  }
  function show(history,training=false) {
    $('dm-training').setAttribute('aria-pressed',String(training));
    $('dm-analytics').hidden=!training;
    $('dm-history').setAttribute('aria-pressed', String(history));
    $('dm-browse').setAttribute('aria-pressed', String(!history&&!training));
    $('dm-servers').hidden = $('dm-browser-note').hidden = history||training;
    $('dm-sessions').hidden = !history;
    if (history||training) { render(); void poll(); }
  }
  $('dm-training').onclick=()=>show(false,true);
  $('dm-history').onclick = () => show(true);
  $('dm-pulse').onclick = () => { selection = ''; $('session-filter').value = ''; show(true); };
  $('dm-browse').onclick = () => show(false);
  $('session-filter').onchange = () => { selection = ''; render(); };
  window.DmSessions = {
    currentServer,
    startTimer:ip=>submit({action:'timer',id:ip}),
    getClub:()=>data.club||[],
    saveServer:(ip,tier)=>submit({ip,tier},'dm-club'),
    async join(ip) {
      try {
        await fetch(base + 'dm-join', { method:'POST', headers:{ 'Content-Type':'application/json' },
          body:JSON.stringify({ip}), signal:AbortSignal.timeout(4000) });
      } catch { /* Joining CS2 still works if the tracker is offline. */ }
      void poll();
    }
  };
  if (window.__dmSessionsAtLaunch) show(true);
  document.addEventListener('visibilitychange', poll);
  setInterval(poll, 8000);
  void poll();
})();

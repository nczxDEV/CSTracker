/* Player HQ workspace. Data is supplied by the existing linked-account and match cache. */
(() => {
  const P = window.HQProgress, M = window.PlayerHQModel;
  const $ = id => document.getElementById('hq-'+id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const number = (v, places=2, unit='') => Number.isFinite(v) ? v.toFixed(places)+unit : '—';
  const date = (value, options={month:'short',day:'numeric'}) => {
    const d = new Date(typeof value==='string' && value.length===10 ? value+'T12:00:00' : value);
    return value!=null && Number.isFinite(d.getTime()) ? d.toLocaleDateString('en-US',options) : 'Undated';
  };
  const fullDate = value => date(value,{month:'short',day:'numeric',year:'numeric'});
  const label = map => (map||'Unknown map').split('/').pop().replace(/^de_/i,'').replace(/_fps$/i,'').replace(/^./, c=>c.toUpperCase()).replace(/^Dust2$/i,'Dust II');
  const paths = {
    edit:'M4 16 15 5l4 4L8 20H4z M14 6l4 4 M16 4l1-1q1-1 2 0l2 2q1 1 0 2l-1 1',
    reload:'M20 6v5h-5 M20 11a8 8 0 1 0-.7 5',
    next:'M5 12h14m-5-5 5 5-5 5',
    chart:'M4 18V5m0 13h16M8 13l4-4 3 2 5-6',
    calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2z M7 3v4M17 3v4M3 10h18M8 15h1m4 0h1',
    medal:'M8 3H4l4 8M16 3h4l-4 8M8 3l4 6 4-6M6 15a6 6 0 1 0 12 0 6 6 0 0 0-12 0M12 13v4m-2-2h4',
    target:'M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M12 2v5m0 10v5M2 12h5m10 0h5M11 12h2',
    book:'M6 4h13v17H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2M4 19q0-2 2-2h13M8 8h7M8 12h4',
    map:'m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15m6-12v15',
    user:'M8 8a4 4 0 1 0 8 0 4 4 0 0 0-8 0M4 21q0-7 8-7t8 7',
    arrow:'m9 6 6 6-6 6',
    bolt:'m14 2-11 12h8l-1 8 11-13h-8z'
  };
  const icon = key => `<svg class="hq-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
  function mapIcon(map) {
    const key = String(map || '').toLowerCase().replace(/^de_/,'').replace(/_fps$/,'');
    const ext = ['ancient','cache','dust2','inferno','mirage','nuke'].includes(key) ? 'png' :
      ['anubis','train','vertigo','overpass','brewery','ravine'].includes(key) ? 'svg' : '';
    return ext ? `<img class="hq-map-icon" alt="" src="assets/map-icons/${key}.${ext}">` : icon('map');
  }
  const terrain = `<svg class="hq-terrain" viewBox="0 0 680 168" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    ${Array.from({length:34},(_,i)=>`<path d="M${i*8} 188 C${160+i*7} ${180-i*5}, ${72+i*12} ${84-i*5}, ${245+i*6} ${118-i*5} S${459+i*3} ${-38+i*5}, 690 ${-100+i*9}"/>`).join('')}
  </svg>`;
  const tabs = {overview:'Overview', matches:'Matches', maps:'Maps & teammates', review:'Demos & journal'};
  const navigation = `<nav class="hq-tabs" aria-label="Player HQ sections">
    <div>${Object.entries(tabs).map(([id,title])=>`<button data-hq-view="${id}" aria-pressed="${id==='overview'}">${title}</button>`).join('')}</div>
    <div class="hq-sync"><small id="hq-updated"></small><button id="hq-refresh" aria-label="Refresh Player HQ" title="Refresh Player HQ">${icon('reload')}</button></div>
  </nav>`;
  const heading = (key,title,aside='') => `<div class="hq-head"><h2>${icon(key)}${title}</h2>${aside}</div>`;
  const overview = `<div id="hq-start" class="hq-section" hidden></div>
    <div id="hq-highlights">
      <div class="hq-top-grid">
        <section id="hq-graph" class="hq-section">
          <div class="hq-graph-head">
            <div class="hq-series" role="group" aria-label="Chart metric">
              <button data-series="elo">ELO</button><button data-series="rating">Rating</button>
            </div>
            <div class="hq-period" role="group" aria-label="Chart period">${[7,30,90,0].map(d=>`<button data-range="${d}">${d?d+'D':'All'}</button>`).join('')}</div>
          </div>
          <div id="hq-chart-data"></div>
        </section>
        <section id="hq-week" class="hq-section"></section>
      </div>
      <div class="hq-lower-grid">
        <section id="hq-calendar" class="hq-section"></section>
        <section id="hq-bests" class="hq-section"></section>
        <section id="hq-practice" class="hq-section"></section>
      </div>
    </div>`;
  let current = 'overview', chartChoice = null, source = [], history = [], now = Date.now(), owner = '';
  let showCurrentWeek = false, showLastMonth = false, lastPlayed = null;
  let dmRows = [], dmState = 'unlinked', steam = '', lastSync = 0, dmRequest = 0;

  function switchTo(id) {
    if (!Object.hasOwn(tabs,id)) return;
    current = id;
    for (const pane of $('overview').parentElement.querySelectorAll('[data-hq-pane]')) {
      pane.hidden = !pane.dataset.hqPane.split(' ').includes(id);
    }
    for (const button of document.querySelectorAll('#player-hq [data-hq-view]')) {
      button.setAttribute('aria-pressed',String(button.dataset.hqView===id));
    }
  }
  function revealTarget(node) {
    const pane = node.closest('[data-hq-pane]');
    if (pane && !pane.dataset.hqPane.split(' ').includes(current)) switchTo(pane.dataset.hqPane.split(' ')[0]);
  }

  const change = (newValue,oldValue,places=2,unit='') => {
    if (!Number.isFinite(newValue) || !Number.isFinite(oldValue)) return '<span class="hq-delta">—</span>';
    const diff = Number((newValue-oldValue).toFixed(places));
    return `<span class="hq-delta ${diff>0?'plus':diff<0?'minus':''}">${diff>0?'+':''}${diff.toFixed(places)}${unit}</span>`;
  };
  function renderChart() {
    const {days,series:mode}=chartChoice || P.defaultChart(history,source,now);
    const trends = P.trend(history,source,days,now);
    const points = trends[mode], rating = mode==='rating', precision = rating?2:0;
    for (const b of $('graph').querySelectorAll('[data-range]')) b.setAttribute('aria-pressed',String(Number(b.dataset.range)===days));
    for (const b of $('graph').querySelectorAll('[data-series]')) b.setAttribute('aria-pressed',String(b.dataset.series===mode));
    const end = points.at(-1), start = points[0];
    const title = rating ? 'CSTracker Rating / 100' : 'FACEIT ELO';
    const wrap = $('chart-data');
    const average = rating && points.length>1 ? points.reduce((sum,p)=>sum+p.value,0)/points.length : null;
    const headline = `<div class="hq-chart-stat" title="Latest value and change since the first point in this period"><strong>${number(end?.value,precision)}</strong>
      ${points.length>1 ? change(end.value,start.value,precision):''}
      <small>${title} · ${points.length} ${rating?(points.length===1?'match':'matches'):(points.length===1?'snapshot':'snapshots')}${average==null?'':' · Avg. '+number(average)}</small></div>`;
    if (points.length<2) {
      wrap.innerHTML = headline + `<div class="hq-blank">${icon('chart')}<strong>${points.length?'First reading saved':'No readings in this period'}</strong>
        <small>${rating?'Two completed matches with a CSTracker Rating are needed.':'Refresh after your ELO changes to chart your progress.'}</small>
        ${days?'<button data-range="0">Show all history</button>':''}</div>`;
      return;
    }
    const values=points.map(p=>p.value);
    const min=Math.min(...values), max=Math.max(...values);
    const step=Math.max(rating?2:10,Math.ceil((max-min+1)/(rating?8:20))*(rating?2:5));
    const center=Math.round((max+min)/2);
    const lo=center-2*step, hi=center+2*step;
    const floor=rating?Math.max(0,lo):lo, ceil=rating?Math.min(100,hi):hi;
    const span=Math.max(1,end.time-start.time);
    points.forEach((p,i)=>{
      // One slot per match makes back-to-back games individually selectable.
      p.x = rating || end.time===start.time ? i/(points.length-1) : (p.time-start.time)/span;
      p.y = (ceil-p.value)/(ceil-floor);
    });
    const path = points.map((p,i)=>`${i?'L':'M'}${(p.x*700).toFixed(2)} ${(p.y*150).toFixed(2)}`).join(' ');
    const tick = i => {
      const time = rating ? points[Math.round((points.length-1)*i/4)].time : start.time+span*i/4;
      if (span<86400000) return new Date(time).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
      return date(time);
    };
    const ticks = Array.from({length:5},(_,i)=>i);
    const labels = points.length<5 ? [0,4] : ticks;
    wrap.innerHTML = headline + `
      <div class="hq-plot-wrap">
        <div class="hq-y-axis">${ticks.map(i=>`<span>${Math.round(ceil-(ceil-floor)*i/4)}</span>`).join('')}</div>
        <div class="hq-plot" role="slider" tabindex="0" aria-label="${title} history" aria-valuemin="1" aria-valuemax="${points.length}">
          <svg viewBox="0 0 700 150" preserveAspectRatio="none" aria-hidden="true">
            <defs><linearGradient id="hq-fill" x1="0" x2="0" y1="0" y2="1"><stop stop-color="currentColor" stop-opacity=".32"/><stop offset="100%" stop-color="currentColor" stop-opacity=".015"/></linearGradient></defs>
            ${ticks.map(i=>`<path class="hq-guide" d="M0 ${i*37.5}h700"/>`).join('')}
            <path fill="url(#hq-fill)" d="${path} L700 150 H0Z"/>
            <path fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke" d="${path}"/>
          </svg>
          <i class="hq-cross"></i><i class="hq-cursor"></i><div class="hq-tooltip"></div>
        </div>
        <div class="hq-x-axis">${labels.map(i=>`<span>${tick(i)}</span>`).join('')}</div>
      </div>
      <small class="hq-chart-hint">${rating?'One point per completed match · Select a point to open the scoreboard.':'Profile checks on this PC · Only changes are recorded.'}</small>`;
    const plot=wrap.querySelector('.hq-plot'),tip=plot.querySelector('.hq-tooltip');
    let index=-1;
    function inspect(i) {
      if (i===index) return;
      index=i;
      const p=points[i], stamp = new Date(p.time).toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
      plot.style.setProperty('--x',p.x*100+'%');
      plot.style.setProperty('--y',p.y*100+'%');
      const value=number(p.value,precision)+(rating?' · '+label(p.row.map)+' '+(p.row.result||''):' ELO');
      tip.innerHTML=`<b>${esc(value)}</b><small>${esc(stamp)}</small>`;
      plot.setAttribute('aria-valuenow',String(i+1));
      plot.setAttribute('aria-valuetext',value+' · '+stamp);
    }
    function seek(event) {
      const rect=plot.getBoundingClientRect();
      const ratio=(event.clientX-rect.left)/rect.width;
      const best=points.reduce((best,p,i)=>Math.abs(p.x-ratio)<Math.abs(points[best].x-ratio)?i:best,0);
      inspect(best);
    }
    const open=()=>{ if (rating) actions.detail(points[index].row.id); };
    plot.onpointermove=seek;
    plot.onpointerleave=()=>{ if (!plot.matches(':focus-visible')) inspect(points.length-1); };
    plot.onblur=()=>inspect(points.length-1);
    plot.onclick=e=>{seek(e);open();};
    plot.onkeydown=e=>{
      if (e.key==='Enter' && rating) {open();return;}
      const next={ArrowLeft:index-1,ArrowRight:index+1,ArrowDown:index-1,ArrowUp:index+1,Home:0,End:points.length-1}[e.key];
      if (next!=null) {e.preventDefault();inspect(Math.max(0,Math.min(points.length-1,next)));}
    };
    plot.classList.toggle('hq-clickable',rating);
    inspect(points.length-1);
  }

  function renderWeek(){
    const inactive=lastPlayed && M.localDay(lastPlayed)<M.dayOffset(now,-6);
    const archived=inactive && !showCurrentWeek;
    const w=P.report(source,archived?lastPlayed:now), a=w.recent, b=w.baseline;
    const headingRow = heading('book',archived?'Last active week':'Weekly report',`<small>${date(w.from)} – ${archived?fullDate(w.to):date(w.to)}</small>`);
    const matchButton = `<button class="hq-link" data-week="${w.from}" data-until="${w.to}">View matches ${icon('next')}</button>`;
    if (!a.matches) {
      $('week').innerHTML=headingRow+`<div class="hq-blank">${icon('calendar')}<strong>Quiet week</strong><small>No completed matches saved in the last seven days.</small>${inactive?'<button data-report="last">Last active week</button>':'<button data-show="matches">Browse matches</button>'}</div>`;
      return;
    }
    const stats=[
      ['Win rate', 'winRate',1,'%', ' pp'],['K/D','kd',2,'',''],['Avg. rating','rating',2,'','']
    ];
    const line=stats.map(([name,key,digits,unit,deltaUnit])=>{
      const sample=key==='winRate'?'matches':key+'Sample';
      return `<div class="hq-week-line" title="${a[sample]} reported this week · ${b[sample]} in the previous 7 days">
        <span>${name}</span><b>${number(a[key],digits,unit)}</b>${change(a[key],b[key],digits,deltaUnit)}</div>`;
    }).join('');
    const caption = !b.matches?'No matches in the prior 7 days':`vs. ${b.matches} in the prior 7 days`;
    const best=w.feature;
    $('week').innerHTML=headingRow+`
      <div class="hq-recap"><strong>${w.wins}W <span>${w.losses}L</span></strong><small>${caption}</small></div>
      <div class="hq-wl" aria-hidden="true"><i style="width:${a.winRate}%"></i></div>${line}
      <div class="hq-week-bottom">${best?`<button data-detail="${esc(best.row.id)}" class="hq-link" title="Open the highest rated match this week">${icon('bolt')} Best · ${esc(label(best.row.map))} ${number(best.value)}</button>`:'<small>No ratings yet</small>'}${archived?'<button data-report="current" class="hq-link">This week</button>':''}${matchButton}</div>`;
  }

  function renderCalendar() {
    const inactive=lastPlayed && M.localDay(lastPlayed)<M.dayOffset(now,-29);
    const archived=inactive && showLastMonth;
    const days=P.calendar(source,archived?lastPlayed:now), first = days[0], last = days.at(-1);
    const skip=(new Date(first.date+'T12:00:00').getDay()+6)%7;
    const played=days.filter(d=>d.count);
    const summary=`${played.length} active days · ${played.reduce((n,d)=>n+d.count,0)} matches`;
    const buttons=days.map((d,i)=>{
      const state = !d.count?'off':d.wins>d.losses?'positive':d.wins<d.losses?'negative':'even';
      const text = fullDate(d.date)+' · '+(d.count?`${d.wins}W ${d.losses}L`:'No matches');
      return `<button data-day="${d.date}" class="${state}" ${d.count?'':'disabled'}
        aria-label="${text}" ${d===last&&!archived?'aria-current="date"':''} ${i===0?`style="grid-column:${skip+1}"`:''}>${Number(d.date.slice(-2))}</button>`;
    }).join('');
    const period=archived?date(first.date)+' – '+fullDate(last.date):'Last 30 days';
    $('calendar').innerHTML=heading('calendar','Activity','<small>'+period+'</small>')+
      `<div class="hq-calendar-grid">${['M','T','W','T','F','S','S'].map(d=>'<span>'+d+'</span>').join('')}${buttons}</div>
       <small id="hq-day-label" aria-live="polite">${summary}</small>
       ${played.length?'<div class="hq-legend"><span>More wins</span><span>Even</span><span>More losses</span></div>':''}
       ${inactive?'<button class="hq-link" data-calendar="toggle">'+(archived?'Return to today':'Jump to last match')+icon('next')+'</button>':''}`;
    const update=e=>$('day-label').textContent=e.target.closest('[data-day]')?.getAttribute('aria-label')||summary;
    const el=$('calendar');
    el.onpointerover=el.onfocusin=update;
    el.onpointerleave=el.onfocusout=()=>{$('day-label').textContent=summary;};
  }

  function renderBests(){
    const games=P.records(source).filter(r=>r.row);
    const names={kills:'Most kills',adr:'Highest ADR',rating:'Best rating'};
    $('bests').innerHTML=heading('medal','Personal records','<small>Saved matches</small>')+
      (games.length?games.map(({key,row,value,sample})=>`
        <button data-detail="${esc(row.id)}" class="hq-best" title="Open match · ${sample} completed matches with ${names[key].toLowerCase()} data">
          ${mapIcon(row.map)}<span><b>${names[key]}</b><small>${esc(label(row.map))} · ${fullDate(row.playedAt)}</small></span>
          <strong>${number(value,key==='kills'?0:key==='adr'?1:2)}</strong>${icon('arrow')}
        </button>`).join(''):'<p>Personal bests appear when match stats are available.</p>');
  }

  function renderTraining(){
    const action = steam ? '<button data-training="sessions" class="hq-link">All sessions '+icon('next')+'</button>' : '';
    const msg={unlinked:'Connect Steam for your latest practice results.',loading:'Loading saved sessions…',error:'Session history unavailable.',empty:'No completed sessions for this Steam account.'};
    $('practice').innerHTML=heading('target','Deathmatch',action)+
      (dmRows.length ? dmRows.map(row=>{
        const duration = Math.floor(row.duration/60000);
        const time=(row.tracking==='basic'?'~':'')+(duration?duration+'m':'<1m');
        const origin=row.tracking==='gsi'?'GSI':row.statsSource==='manual'?'Manual':row.statsSource==='provider'?(row.partial?'Partial server':'Server'):'Timer';
        const kd=row.kd==null?'—':number(row.kd);
        const score=[row.kills??'—',row.deaths??'—'].join(' / ');
        const detail=dmRows.length===1;
        const extra=detail?`<div class="hq-training-stats">
          <span><small>Kills</small><b>${number(row.kills,0)}</b></span>
          <span><small>Deaths</small><b>${number(row.deaths,0)}</b></span>
          <span><small>HS</small><b>${number(row.hs,0,'%')}</b></span>
          <span><small>Lobby level</small><b>${number(row.faceit,1)}</b></span>
        </div><small class="hq-training-source">${esc(row.provider || 'Deathmatch')} · ${origin==='Timer'?'Time only':origin+' stats'}</small>`:'';
        return `<div class="hq-practice-row" title="${esc(row.provider)} · ${origin} · ${esc(score)} kills / deaths · ${number(row.hs,0,'%')} HS">
          ${mapIcon(row.map)}<span><b>${esc(label(row.map))}</b><small>${date(row.ended)} · ${esc(time)}${detail?'':' · '+origin}</small></span>
          <span><b>${kd} <small>K/D</small></b>${detail?'':'<small>'+esc(score)+' · '+number(row.hs,0,'%')+' HS</small>'}</span></div>${extra}`;
      }).join(''):`<div class="hq-blank">${icon('target')}<small>${msg[dmState]||msg.empty}</small>
      <button data-training="${!steam?'login':dmState==='error'?'retry':'finder'}">${!steam?'Open Account':dmState==='error'?'Retry':'Find a server'}</button></div>`);
  }

  async function syncTraining(id,force=false) {
    if (steam!==id) {
      steam=id; dmRows=[]; dmRequest++; lastSync=0;
      dmState=id?'loading':'unlinked';
      renderTraining();
    }
    if (!id || Date.now()-lastSync<(force?3000:15000)) return;
    lastSync=Date.now();
    const version=++dmRequest;
    try {
      const data=await actions.fetchJson('/gsi/dm-sessions');
      if (version!==dmRequest || steam!==id) return;
      if (data.steamId!==id) throw Error('Account changed');
      dmRows=P.sessions(data,id);
      dmState='empty';
    } catch {
      if (version!==dmRequest) return;
      dmState='error';dmRows=[];
    }
    renderTraining();
  }

  function rankings(rows) {
    const groups=P.groupResults(rows);
    function list(items, kind, high, low) {
      const mates=kind==='mate';
      const distinct=high && low && high.winRate!==low.winRate;
      return items.map(g=>{
        const eligible=distinct && g.matches>=(mates?2:3);
        const badge=eligible && high.winRate===g.winRate?'Strongest':eligible && low.winRate===g.winRate?'Toughest':'';
        const win=number(g.winRate,0,'%');
        const pct=Math.min(100,Math.max(0,g.winRate));
        const personal=g.kdSample && g.kd!=null?' · '+number(g.kd)+' K/D':'';
        return `<button class="hq-ranking" data-filter-${kind}="${esc(g.id)}" data-filter-name="${esc(g.name)}" title="View matches · ${esc(g.name)} · Your K/D over ${g.kdSample} matches · Avg. CSTracker Rating ${number(g.rating)} over ${g.ratingSample} matches">
          ${mates?'<span class="hq-letter">'+esc(g.name.slice(0,2).toUpperCase())+'</span>':mapIcon(g.name)}
          <span><b>${esc(mates?g.name:label(g.name))}</b><small>${g.wins}W · ${g.matches-g.wins}L${personal}${badge?' · '+badge:!mates && g.matches<3?' · Small sample':''}</small></span>
          <span class="hq-bar"><i style="width:${pct}%"></i></span>
          <strong>${win}</strong>${icon('arrow')}</button>`;
      }).join('');
    }
    $('maps').innerHTML = `<small>Completed matches · Highlights require 3 games per map.</small>`+
      (list(groups.maps,'map',groups.strongest,groups.weakest)||'<p>No map results in this selection.</p>');
    $('mates').innerHTML = `<small>Win rate over 2+ games together, matched by FACEIT ID.</small>`+
      (list(groups.teammates,'mate',groups.bestMate,groups.worstMate)||'<p>No repeat teammates in this selection.</p>')+
      (groups.singles?`<small>${groups.singles} teammates with only one match are excluded.</small>`:'');
  }

  function render({id,rows,filtered,profile,steamId,busy}) {
    if (owner!==id) { owner=id;chartChoice=null;showCurrentWeek=showLastMonth=false;switchTo('overview'); }
    now=Date.now();source=rows;history=profile?.history||[];
    lastPlayed=P.lastPlayed(source,now);
    const empty=!id || (!rows.length && !history.length);
    $('start').hidden=!empty;
    $('highlights').hidden=empty;
    $('updated').textContent=busy?'Syncing…':profile?'Updated '+fullDate(profile.fetchedAt):'';
    $('updated').title=profile?new Date(profile.fetchedAt).toLocaleString():'';
    if (empty) {
      const title=!id?(steamId?'Waiting for FACEIT':'Connect your profile'):busy?'Loading matches…':'No recent matches';
      const hint=!id?(steamId?'Check your linked FACEIT profile and Data API key in Account. Your Steam training history is available below.':'Link Steam to see your FACEIT progress, personal records and weekly results.'):
        busy?'Looking up your recent FACEIT history.':'Refresh after your next FACEIT match.';
      $('start').innerHTML=`<div class="hq-intro">${icon('chart')}<div><h2>${title}</h2><p>${hint}</p></div>
        <button data-show="review">Demos & journal ${icon('next')}</button></div>`;
    }
    // Training is independent of the FACEIT profile and can be used with Steam alone.
    if (!$('highlights').contains($('practice')) && !empty) $('bests').after($('practice'));
    if (empty && $('highlights').contains($('practice'))) $('start').after($('practice'));
    $('practice').hidden=!id && !steamId;
    if (!empty) {renderChart();renderWeek();renderCalendar();renderBests();}
    else for (const id of ['chart-data','week','calendar','bests']) $(id).textContent='';
    rankings(filtered);
    renderTraining();
    syncTraining(steamId);
  }
  let actions;
  function init(callbacks) {
    actions=callbacks;
    document.getElementById('player-hq').addEventListener('click',e=>{
      const b=e.target.closest('button');
      if (!b) return;
      const d=b.dataset;
      if (d.hqView || d.show) switchTo(d.hqView || d.show);
      if (d.report) {showCurrentWeek=d.report==='current';renderWeek();}
      if (d.calendar) {showLastMonth=!showLastMonth;renderCalendar();}
      if (d.range!=null || d.series) {
        chartChoice ||= P.defaultChart(history,source,now);
        if (d.range!=null) chartChoice.days=Number(d.range);
        if (d.series) chartChoice.series=d.series;
        renderChart();
      }
      if (d.filterMap || d.filterMate || d.week || d.day) {
        actions.filter(d);
        switchTo('matches');
        document.getElementById('launcher').scrollTop=0;
      }
      if (d.training==='sessions') document.getElementById('open-dm-sessions').click();
      if (d.training==='finder') document.getElementById('open-deathmatch').click();
      if (d.training==='login') $('login').click();
      if (d.training==='retry') syncTraining(steam,true);
      if (d.hqView==='overview') syncTraining(steam,true);
    });
    window.addEventListener('focus',()=>syncTraining(steam,true));
  }
  function refreshClock() {
    // Focusing the app must not replace a focused chart or reset the selected point.
    const time=Date.now();
    if (M.localDay(now)===M.localDay(time)) return;
    now=time;
    if (source.length || history.length) {lastPlayed=P.lastPlayed(source,now);renderWeek();renderCalendar();renderChart();}
  }
  window.HQDashboard = {terrain,navigation,overview,icon,mapIcon,label,init,render,revealTarget,switchTo,
    syncTraining,refreshClock,rankings};
})();

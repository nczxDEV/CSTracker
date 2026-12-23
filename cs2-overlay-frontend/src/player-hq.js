(() => {

  const root=document.getElementById('player-hq');if(!root)return;

  const M=window.PlayerHQModel,KEY='cstracker-player-hq-v1',BASE='http://localhost:3000';

  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  const invoke=(name,args)=>window.__TAURI__?.core?.invoke(name,args)??Promise.reject(new Error('Open the desktop app to access local demos.'));

  let state,storageError='',demos=[],identifier='',busy=false,selectedDemo=null,request=0,visibleMatches=6,faceit=null,identityKnown=false,loadVersion=0;
  let mateId='',mateName='',steamId='',lastRenderedOwner='';
  let demoError='';
  const dashboard=window.HQDashboard;

  const refreshTimes=new Map(),IDENTITY_KEY='cstracker-player-hq-identity';

  try{state=M.migrate(JSON.parse(localStorage.getItem(KEY)));}catch(e){state=M.empty();storageError=e.message;}

  const persist=()=>{if(storageError)throw new Error(storageError);try{localStorage.setItem(KEY,JSON.stringify(state));}catch{throw new Error('Local storage is full or unavailable. The previous saved snapshot is preserved; current edits are only in memory.');}};

  const $=id=>document.getElementById(id),fmt=(v,s='')=>v==null?'N/A':`${v.toFixed(1)}${s}`;

  const message=t=>$('hq-status').textContent=t;

  const profile=()=>state.profiles[identifier.toLowerCase()];

  root.innerHTML=`<div class="hq-controls hq-identity" id="hq-identity">
      <img id="hq-banner" alt="" hidden>
      ${dashboard.terrain}
      <span id="hq-avatar" class="hq-avatar">HQ</span>
      <div class="hq-identity-name">
        <h1>Player HQ</h1>
        <div id="hq-role" class="identity-role" hidden></div>
        <strong id="hq-name">Checking account…</strong>
        <small id="hq-connection">FACEIT connection</small>
        <span id="hq-medal" hidden></span>
      </div>
      <div class="hq-rank"><span id="hq-level">FACEIT · N/A</span><div><small>ELO</small><strong id="hq-elo">—</strong></div></div>
      <div class="hq-account-actions">
        <button id="hq-login" class="hq-primary">Log in</button>
        <button id="hq-customize" aria-expanded="false" aria-controls="hq-editor" hidden title="Customize profile" aria-label="Customize profile">${dashboard.icon('edit')}</button>
      </div>
    </div>

    <section class="hq-section" id="hq-editor" hidden>
      <div class="hq-controls"><button id="hq-choose-banner">Choose banner</button><button id="hq-remove-banner" hidden>Remove banner</button>
        <input id="hq-image" type="file" accept="image/jpeg,image/png,image/webp" hidden>
        <small>JPG, PNG or WebP up to 10 MB. Saved on this PC.</small>
      </div>
      <h2>Achievement showcase</h2>
      <small>Choose one badge from this profile’s completed FACEIT matches cached on this PC. Select it again to hide it.</small>
      <div id="hq-achievements"></div>
      <small id="hq-custom-status" role="status"></small>
    </section>

    ${dashboard.navigation}
    <div class="hq-status" id="hq-status" role="status"></div>
    <div id="hq-overview" data-hq-pane="overview">
      ${dashboard.overview}
      <section class="hq-section" id="hq-leetify" aria-label="Leetify performance" hidden></section>
    </div>

    <div id="hq-sample" data-hq-pane="matches maps" hidden>
    <details class="hq-disclosure hq-filters" id="hq-filter-panel"><summary><span>Filters & data</span><small id="hq-filter-summary">All matches</small></summary><div class="hq-disclosure-body">

    <div class="hq-controls"><label>From<input type="date" id="hq-from"></label><label>Through<input type="date" id="hq-to"></label><label>Map<select id="hq-map"><option value="">All maps</option></select></label><label>Teammate<input id="hq-teammate" placeholder="Name contains…"></label><label>Comparison periods<select id="hq-period"><option value="7">7 days vs previous 7</option><option value="30" selected>30 days vs previous 30</option><option value="90">90 days vs previous 90</option></select></label><button id="hq-reset-filters">Reset filters</button></div>

    <label class="hq-completed"><input id="hq-completed" type="checkbox"> Completed matches only</label>
    <small>Dates use local time. Comparisons use the selected number of days through today and the same map and teammate, regardless of the date filter. Side filters apply only to demo rounds.</small>

    <p><small id="hq-freshness"></small></p></div></details>
    <div id="hq-selection" hidden></div>

    <div id="hq-cards" class="hq-cards"></div>
    </div>

    <div id="hq-games" data-hq-pane="matches" hidden>
    <section class="hq-section hq-match-section"><div class="hq-section-heading"><h2>Matches</h2><small id="hq-match-count"></small></div><div id="hq-matches" class="hq-scroll"></div><button id="hq-more" hidden>Show more matches</button></section>

    <details class="hq-disclosure" id="hq-detail-panel" hidden><summary><span>Link local demo</span><small>User-confirmed match</small></summary><div class="hq-disclosure-body" id="hq-detail">Choose Link demo next to a match to associate a local replay.</div></details>
    </div>

    <div class="hq-breakdowns" data-hq-pane="maps" hidden>
      <details class="hq-disclosure" id="hq-maps-panel" open><summary><span>Map pool</span><small>By win rate</small></summary><div class="hq-disclosure-body" id="hq-maps"></div></details>
      <details class="hq-disclosure" id="hq-squad" open><summary><span>Teammates</span><small>Shared results</small></summary><div class="hq-disclosure-body" id="hq-mates"></div></details>
    </div>

    <div class="hq-secondary" data-hq-pane="review" hidden>

    <details class="hq-disclosure" id="hq-library-panel" open><summary><span>Local demos</span><small id="hq-demo-count">Review queue</small></summary><div class="hq-disclosure-body"><button id="hq-demos">Refresh local demos</button><p id="hq-demo-status" role="status" hidden></p><div id="hq-library"></div></div></details>

    <details class="hq-disclosure" id="hq-evidence-panel" open><summary><span>Demo analysis</span><small>Openings, trades & utility</small></summary><div class="hq-disclosure-body" id="hq-evidence">Choose Analyze next to a local demo. No automatic match or player matching.</div></details>

    <details class="hq-disclosure" id="hq-journal-panel" open><summary><span>Journal & weekly objectives</span><small id="hq-journal-count">Practice & notes</small></summary><div class="hq-disclosure-body"><p>Journal entries belong to the loaded player. Suggestions require your acceptance.</p><textarea id="hq-note" placeholder="What did you learn? What will you practise?"></textarea><div class="hq-controls"><button id="hq-add-note">Save journal note</button><button id="hq-add-goal">Create weekly objective</button></div><div id="hq-journal"></div></div></details></div>`;

  // Keep compressed images outside the match snapshot, which is rewritten on each stats refresh.
  let styleOwner='',appearance={},badgeMarkup='',imageRequest=0;
  const styleKey=()=> 'cstracker-hq-style-v1:'+styleOwner;
  function renderAppearance(){
    const owner=identifier.toLowerCase();
    $('hq-customize').hidden=!owner;
    if(owner!==styleOwner){
      styleOwner=owner;appearance={};imageRequest++;
      $('hq-editor').hidden=true;$('hq-customize').setAttribute('aria-expanded','false');
      $('hq-custom-status').textContent='';
      try{if(owner)appearance=JSON.parse(localStorage.getItem(styleKey()))||{};}catch{}
    }
    const banner=$('hq-banner');
    const image=appearance.image;
    const valid=typeof image==='string' && image.startsWith('data:image/webp;base64,') && image.length<=220000;
    if(valid && banner.src!==image)banner.src=image;
    if(!valid && banner.src)banner.removeAttribute('src');
    banner.hidden=$('hq-remove-banner').hidden=!valid;
    const badges=M.achievements(profile()?.records||[],owner);
    const selected=badges.find(b=>b.earned && b.id===appearance.badge);
    $('hq-medal').hidden=!selected;
    $('hq-medal').textContent=selected?'★ '+selected.label:'';
    $('hq-medal').title=selected?.rule||'';
    const markup=badges.map(b=>`<button data-medal="${b.id}" aria-pressed="${selected===b}" ${b.earned?'':'disabled'}><strong>${b.label}</strong><small>${b.earned?'Earned':'Locked'} · ${b.rule}</small></button>`).join('');
    if(markup!==badgeMarkup){$('hq-achievements').innerHTML=markup;badgeMarkup=markup;}
  }
  function saveAppearance(update){
    if(!styleOwner)return;
    const next={...appearance,...update};
    try{
      if(next.image||next.badge)localStorage.setItem(styleKey(),JSON.stringify(next));
      else localStorage.removeItem(styleKey());
      appearance=next;renderAppearance();
      $('hq-custom-status').textContent='Profile saved on this PC.';
    }catch{$('hq-custom-status').textContent='Could not save your profile. Check local storage space.';}
  }
  $('hq-customize').onclick=()=>{
    $('hq-editor').hidden=!$('hq-editor').hidden;
    $('hq-customize').setAttribute('aria-expanded',String(!$('hq-editor').hidden));
  };
  $('hq-choose-banner').onclick=()=>$('hq-image').click();
  $('hq-remove-banner').onclick=()=>{imageRequest++;saveAppearance({image:null});};
  $('hq-image').onchange=async event=>{
    const file=event.target.files?.[0];event.target.value='';
    if(!file||!styleOwner)return;
    const token=++imageRequest;
    if(!['image/jpeg','image/webp','image/png'].includes(file.type)||file.size>10*1024*1024){
      $('hq-custom-status').textContent='Choose a JPG, PNG or WebP up to 10 MB.';return;
    }
    let bitmap;
    try{
      bitmap=await createImageBitmap(file);
      if(token!==imageRequest)return;
      const canvas=document.createElement('canvas');
      canvas.width=1440;canvas.height=360;
      const scale=Math.max(canvas.width/bitmap.width,canvas.height/bitmap.height);
      const w=bitmap.width*scale,h=bitmap.height*scale;
      canvas.getContext('2d').drawImage(bitmap,(canvas.width-w)/2,(canvas.height-h)/2,w,h);
      for(const quality of [.84,.65,.42,.25]){
        const image=canvas.toDataURL('image/webp',quality);
        if(image.length<=220000&&image.startsWith('data:image/webp;base64,')){
          saveAppearance({image});return;
        }
      }
      $('hq-custom-status').textContent='Please choose a less detailed image.';
    }catch{if(token===imageRequest)$('hq-custom-status').textContent='Could not read the image. Try another file.';}
    finally{bitmap?.close();}
  };

  function reveal(id){

    dashboard.revealTarget($(id));
    $(id).hidden=false;$(id).open=true;$(id).scrollIntoView?.({behavior:'smooth',block:'nearest'});

  }

  function ratedRecords(){
    let cached={};try{cached=JSON.parse(localStorage.getItem('cstracker-match-details-v2'))||{};}catch{}
    return (profile()?.records||[]).map(record=>{
      const summary=cached[record.externalId]?.data;
      const r=summary?M.applyMatchRating(record,summary,identifier):record;
      return {...r,rating:Number.isFinite(r.trackerRating)?r.trackerRating:null};
    });
  }
  // A refresh uses two paged requests on the backend, never one request per saved match.
  // Detail views still contribute better stats through the shared match cache.
  window.addEventListener('storage',event=>{if(event.key==='cstracker-match-details-v2')render();});
  function render(filtersOnly=false){
    if(!filtersOnly)renderAppearance();
    const p=profile(),source=ratedRecords(),days=Number($('hq-period').value);
    const otherFilters={map:$('hq-map').value,teammate:mateId?'':$('hq-teammate').value,mateId,completedOnly:!!$('hq-completed').checked};
    const subset=M.filter(source,otherFilters);
    const rows=M.filter(subset,{from:$('hq-from').value,to:$('hq-to').value}),all=M.aggregate(rows);
    const comparison=M.compare(subset,days);
    if(filtersOnly) dashboard.rankings(rows);
    else {
      dashboard.render({id:identifier,rows:source,filtered:rows,profile:p,steamId,busy});
      renderRank();
    }
    const selection=[$('hq-from').value,$('hq-to').value].filter(Boolean).join(' → ');
    const filters=[selection,otherFilters.map,mateName||otherFilters.teammate,otherFilters.completedOnly?'Completed only':''].filter(Boolean);
    $('hq-selection').hidden=!filters.length;
    $('hq-selection').innerHTML=filters.length?`<span>${esc(filters.join(' · '))}</span><button data-clear="all">Clear filters</button>`:'';


    const change=(key,suffix)=>comparison.recent[key]==null||comparison.baseline[key]==null?'No comparable baseline':`${fmt(comparison.recent[key]-comparison.baseline[key],suffix)} change; ${comparison.recent.matches} vs ${comparison.baseline.matches} matches`;

    $('hq-freshness').textContent=p?`FACEIT · ${new Date(p.fetchedAt).toLocaleString()} · ${p.records.length} saved matches. Each refresh retrieves up to 100. Older entries stay on this PC.`:'Connect Steam or FACEIT in Account to load matches.';

    const activeFilters=[$('hq-from').value,$('hq-to').value,$('hq-map').value,$('hq-teammate').value,otherFilters.completedOnly].filter(Boolean).length;

    $('hq-filter-summary').textContent=activeFilters?`${activeFilters} active · ${rows.length} matches`:'All matches';

    $('hq-match-count').textContent=`${Math.min(visibleMatches,rows.length)} of ${rows.length} · FACEIT API`;

    $('hq-demo-count').textContent=demoError?'Unavailable':`${demos.length} saved locally`;
    $('hq-demo-status').hidden=!demoError;
    $('hq-demo-status').textContent=demoError;
    $('hq-library').hidden=!!demoError && !demos.length;

    $('hq-more').hidden=rows.length<=visibleMatches;

    $('hq-cards').innerHTML=[['Matches',all.matches,'Filtered online records; incomplete results excluded from win rate.'],['Win rate',fmt(all.winRate,'%'),`${all.resultSample} completed results · ${change('winRate',' percentage points')}`],['CSTracker Rating / 100',all.rating==null?'N/A':all.rating.toFixed(2),`Mean of ${all.ratingSample} locally calculated match scores; same formula as match details; missing inputs excluded · ${change('rating','')}`],['K/D',fmt(all.kd),`${all.kdSample} records with kills/deaths; total kills ÷ total deaths`]].map(([label,v,note])=>`<div class="hq-card"><small>${label}</small><strong class="hq-value">${v}</strong><details class="hq-metric-info"><summary>Details</summary><small>${esc(note)}</small></details></div>`).join('');

    $('hq-matches').innerHTML=rows.length?rows.slice(0,visibleMatches).map(r=>`
      <div class="hq-history-row">
        <button class="hq-match-open" data-detail="${esc(r.id)}">
          <span class="hq-match-result ${r.result==='W'?'win':r.result==='L'?'loss':''}">${esc(r.result||'—')}</span>
          <span class="hq-foe">${dashboard.mapIcon(r.map)}<span><strong>${esc(r.label)}</strong><small>${esc(dashboard.label(r.map))} · ${r.playedAt?esc(new Date(r.playedAt).toLocaleDateString()):'Undated'}</small></span></span>
          <span class="hq-kda"><strong>${esc([r.kills,r.deaths,r.assists].map(n=>n??'—').join(' / '))}</strong><small>K / D / A</small></span>
          <span class="hq-score"><strong>${esc(r.score)}</strong><small>CSTracker Rating ${r.rating==null?'—':r.rating.toFixed(2)}</small></span>
        </button>
        <div class="hq-match-actions">${state.links[r.id]?`<button data-open="${esc(state.links[r.id].demoId)}">Replay</button><button data-unlink="${esc(r.id)}">Unlink</button>`:`<button data-fetch-demo="${esc(r.id)}">Watch demo</button><button data-link="${esc(r.id)}">Link demo</button>`}</div>
      </div>`).join(''):'<p class="hq-empty">No matches in this selection. Connect your account or change the filters.</p>';
    if(filtersOnly)return;

    $('hq-library').innerHTML=demos.map(d=>`<div class="hq-note"><strong>${esc(d.fileName)}</strong> <span class="hq-tag">Local demo</span><br><small>${esc(d.mapName)} · ${d.rounds} rounds · imported ${esc(new Date(d.importedAt*1000).toLocaleString())}<br>Match date unavailable; import date is not a match date.</small><div class="hq-controls"><button data-open="${esc(d.id)}">Open replay</button><button data-analyze="${esc(d.id)}">Analyze</button></div></div>`).join('')||'No cached demos. Import a demo in Demo Studio first.';

    if(lastRenderedOwner!==identifier) { lastRenderedOwner=identifier;renderJournal(); }
  }

  function renderJournal(){

    const entries=state.journal.filter(j=>j.profile===identifier.toLowerCase());

    $('hq-journal-count').textContent=entries.length?`${entries.filter(j=>j.kind==='Weekly objective'&&!j.done).length} active objectives · ${entries.length} entries`:'Practice & notes';

    $('hq-journal').innerHTML=state.journal.filter(j=>j.profile===identifier.toLowerCase()).slice().reverse().map(j=>`<div class="hq-objective"><small>${esc(j.kind)} · ${esc(j.createdAt.slice(0,10))}${j.due?' · due '+esc(j.due):''}</small><div><input type="text" data-edit="${esc(j.id)}" value="${esc(j.text)}" aria-label="Edit journal entry"><button data-save="${esc(j.id)}">Save</button>${j.kind==='Weekly objective'?`<button data-done="${esc(j.id)}">${j.done?'Reopen':'Complete'}</button>`:''}</div><small>${j.done?'Completed':'Active'}${j.evidence?` · demo round ${j.evidence.round}`:''}</small>${j.evidence?` <button data-example="${esc(j.id)}">Example round ↗</button>`:''}</div>`).join('');

  }

  async function fetchJson(path){const response=await fetch(BASE+path,{signal:AbortSignal.timeout(20000)});if(!response.ok)throw new Error(`Request failed (${response.status}). Check backend and API-key setup.`);return response.json();}

  async function load(force=false){
    if (busy || !identityKnown || !faceit) return;
    const age=Date.now()-Date.parse(profile()?.fetchedAt);
    if (!force && profile()?.hqVersion===2 && age>=0 && age<600000) return;
    if (Date.now()-(refreshTimes.get(identifier)||0)<60000) {
      if(force) message('Wait one minute between FACEIT refreshes.');
      return;
    }
    const loadedId=identifier,version=++loadVersion;
    busy=true;refreshTimes.set(identifier,Date.now());$('hq-refresh').disabled=true;
    message('');render();
    try {
      const result=await fetchJson(`/players/${encodeURIComponent(loadedId)}/player-hq`);
      if (version!==loadVersion) return;
      if (result?.playerId!==loadedId || !Array.isArray(result.matches) || !Array.isArray(result.history))
        throw Error('Could not verify this FACEIT history.');
      const fetchedAt=result.fetchedAt||new Date().toISOString();
      const saved=profile();
      const updates=result.matches.filter(m=>m?.matchId).map(m=>M.online(m,loadedId,fetchedAt));
      state.profiles[loadedId.toLowerCase()]={
        ...saved,hqVersion:2,fetchedAt,records:M.merge(saved?.records||[],updates),
        history:result.history.length?result.history:saved?.history||[],
        elo:result.elo??null,level:result.level??null
      };
      updateMapOptions();
      try {persist();} catch(e){message(e.message);}
    } catch(e) {
      if(version===loadVersion) message(`${e.message} ${profile()?'Showing saved matches.':'No cached history available.'}`);
    } finally {
      if(version===loadVersion) {busy=false;$('hq-refresh').disabled=false;render();}
    }
  }

  function updateMapOptions(){const value=$('hq-map').value;$('hq-map').innerHTML='<option value="">All maps</option>'+[...new Set((profile()?.records||[]).map(r=>r.map).filter(Boolean))].map(m=>`<option>${esc(m)}</option>`).join('');$('hq-map').value=value;}

  async function refreshDemos(){
    try {
      const saved=await invoke('list_past_demos');
      if(!Array.isArray(saved)) throw Error('Could not read the demo library.');
      demos=saved;demoError='';
    } catch(e) {demoError=e.message||String(e);}
    render();
  }

  let fetchingDemo=false;
  async function watchDemo(id,button){
    const row=profile()?.records.find(r=>r.id===id);
    if(!row||fetchingDemo)return;
    const matchId=row.externalId,owner=identifier,off=[];
    fetchingDemo=true;button.disabled=true;
    function status(text,short){
      if(owner===identifier)message(text);
      button.textContent=short;
    }
    try{
      status('Looking for the FACEIT demo...','Checking...');
      const events=window.__TAURI__?.event;
      if(events){
        for(const [name,text,short] of [
          ['hq-demo-browser','Click Download demo in the FACEIT room. Save it in Downloads with the original name within 2 minutes.','Waiting for file...'],
          ['hq-demo-parsing','Importing the replay into Demo Studio...','Importing...']
        ])off.push(await events.listen(name,e=>{if(e.payload===matchId)status(text,short);}));
      }
      const result=await invoke('fetch_match_demo',{matchId});
      if(!result?.libraryId)throw Error('The replay could not be saved.');
      await refreshDemos();
      if(owner!==identifier)return;
      await openDemo(result.libraryId);
      message('Saved in Demo Studio. Use Link demo to confirm the match.');
    }finally{
      fetchingDemo=false;button.disabled=false;button.textContent='Watch demo';
      for(const remove of off)remove();
    }
  }

  async function openDemo(id,round=null){

    await invoke('open_player_hq_demo',{id,round});

  }

  async function detail(id){

    const row=(profile()?.records||[]).find(r=>r.id===id);if(!row)return;

    try{await invoke('open_match_summary_window',{matchId:row.externalId,identifier});}catch(e){message(String(e));}

  }



  function linkPicker(id){

    reveal('hq-detail-panel');

    $('hq-detail').replaceChildren();const note=document.createElement('p');note.textContent='Confirm only if this is the same match. Similar names, dates or scores do not establish a match.';const select=document.createElement('select');select.innerHTML=demos.map(d=>`<option value="${esc(d.id)}">${esc(d.fileName)} · ${esc(d.mapName)}</option>`).join('');const button=document.createElement('button');button.textContent='Confirm same match & link';button.disabled=!demos.length;button.onclick=()=>{try{M.link(state,id,select.value,true);persist();render();$('hq-detail-panel').hidden=true;message('User-confirmed demo link saved locally.');}catch(e){message(e.message);}};$('hq-detail').append(note,select,button);

  }

  async function analyze(id){

    reveal('hq-evidence-panel');

    $('hq-evidence').textContent='Reading cached demo evidence…';

    const analysis=++request;
    try{const data=state.metrics[id]||await invoke('player_hq_demo_metrics',{id});if(analysis!==request)return;state.metrics[id]=data;persist();selectedDemo=data;const players=[...new Map(data.rows.map(r=>[r.playerId,r.name])).entries()];

      $('hq-evidence').innerHTML=`<label>Explicitly choose player<select id="hq-demo-player"><option value="">Choose player…</option>${players.map(([pid,name])=>`<option value="${esc(pid)}">${esc(name)} · ${esc(pid)}</option>`).join('')}</select></label><div class="hq-controls"><label>Side<select id="hq-side"><option value="">Both</option><option>CT</option><option>T</option></select></label><label>Teammate (demo rounds)<input id="hq-demo-teammate" placeholder="Name contains…"></label></div><div id="hq-demo-stats"></div>`;

      for(const key of ['hq-demo-player','hq-side','hq-demo-teammate'])$(key).oninput=renderEvidence;

    }catch(e){if(analysis===request)$('hq-evidence').textContent=String(e);}

  }

  function renderEvidence(){

    const player=$('hq-demo-player').value;if(!player)return $('hq-demo-stats').textContent='Choose a player to calculate round metrics.';

    const side=$('hq-side').value,teammate=$('hq-demo-teammate').value.toLowerCase();

    const rows=selectedDemo.rows.filter(r=>!teammate||r.teammates.some(t=>t.toLowerCase().includes(teammate)));

    const a=M.demoStats(rows,player,side),deaths=rows.filter(r=>r.playerId===player&&(!side||r.side===side)&&r.openingDeath);

    $('hq-demo-stats').innerHTML=`<p><span class="hq-tag">Local demo · ${a.rounds} player-rounds</span></p><p>Opening kills / deaths: <b>${a.openingKills} / ${a.openingDeaths}</b><br>Trade kills / traded deaths: <b>${a.tradeKills} / ${a.tradedDeaths}</b><br>End-frame survival: <b>${fmt(a.survival,'%')}</b> (${a.survivalSample} known end frames)<br>Recorded utility throws: <b>${a.throws}</b></p><small>Opening = first kill event in a round. Trades use parser event flags. Survival uses the final sampled frame. Utility damage and flash effectiveness: unavailable. These are demo-derived metrics, not FACEIT ratings.</small>${deaths.length>=2?`<p>${deaths.length} opening deaths in this selection. Review positioning and available support before your first engagement.</p><button id="hq-accept">Accept weekly review objective</button>`:'<p>At least two opening deaths are required for the recurring-pattern suggestion. You can still create your own objective.</p>'}`;

    if($('hq-accept'))$('hq-accept').onclick=()=>{try{addJournal('Weekly objective',`Review ${deaths.length} opening deaths on ${selectedDemo.map}; write one alternative before each first engagement.`,{demoId:selectedDemo.demoId,round:deaths[0].round});}catch(e){message(e.message);}};

  }

  function addJournal(kind,text=$('hq-note').value,evidence=null){

    if(!identifier)return message('Connect your FACEIT profile in Account to save journal entries.');if(!text.trim())return message('Write a note or practice objective first.');

    const now=new Date();state.journal.push({id:crypto.randomUUID(),profile:identifier.toLowerCase(),kind,text:text.trim().slice(0,2000),createdAt:now.toISOString(),due:kind==='Weekly objective'?new Date(now.getTime()+7*86400000).toISOString().slice(0,10):null,done:false,evidence});persist();$('hq-note').value='';renderJournal();reveal('hq-journal-panel');message('Saved locally.');

  }

  root.addEventListener('click',async event=>{const b=event.target.closest('button');if(!b)return;try{

    if(b.dataset.clear) {resetFilters();render(true);}
    if(b.dataset.medal){
      const badge=M.achievements(profile()?.records||[],styleOwner).find(a=>a.earned&&a.id===b.dataset.medal);
      if(badge)saveAppearance({badge:appearance.badge===badge.id?null:badge.id});
    }
    if(b.dataset.open)await openDemo(b.dataset.open);

    if(b.dataset.detail)await detail(b.dataset.detail);

    if(b.dataset.fetchDemo)await watchDemo(b.dataset.fetchDemo,b);
    if(b.dataset.link)linkPicker(b.dataset.link);

    if(b.dataset.unlink){delete state.links[b.dataset.unlink];persist();render();}

    if(b.dataset.analyze)await analyze(b.dataset.analyze);

    const id=b.dataset.save||b.dataset.done||b.dataset.example,j=state.journal.find(j=>j.id===id);

    if(j&&b.dataset.save){const input=[...root.querySelectorAll('[data-edit]')].find(e=>e.dataset.edit===id);j.text=input.value.slice(0,2000);persist();renderJournal();}

    if(j&&b.dataset.done){j.done=!j.done;persist();renderJournal();}

    if(j&&b.dataset.example)await openDemo(j.evidence.demoId,j.evidence.round);

  }catch(e){message(String(e));}});

  $('hq-login').onclick=()=>window.activateTab?.('tab-account');
  $('hq-refresh').onclick=()=>{dashboard.syncTraining(steamId,true);return load(true);};
  $('hq-demos').onclick=refreshDemos;

  $('hq-add-note').onclick=()=>{try{addJournal('Journal note');}catch(e){message(e.message);}};$('hq-add-goal').onclick=()=>{try{addJournal('Weekly objective');}catch(e){message(e.message);}};

  $('hq-more').onclick=()=>{visibleMatches+=6;render(true);};

  function resetFilters(){
    for(const id of ['hq-from','hq-to','hq-map','hq-teammate'])$(id).value='';
    $('hq-completed').checked=false;
    visibleMatches=6;mateId='';mateName='';
  }
  $('hq-reset-filters').onclick=()=>{resetFilters();render(true);};
  for(const id of ['hq-from','hq-to','hq-map','hq-teammate','hq-period','hq-completed'])$(id).oninput=()=>{
    if(id==='hq-teammate'){mateId='';mateName='';}
    visibleMatches=6;render(true);
  };
  dashboard.init({detail,fetchJson,filter:d=>{
    if(d.day||d.week){
      resetFilters();
      $('hq-from').value=d.day||d.week;
      $('hq-to').value=d.day||d.until;
    }
    if(d.filterMap)$('hq-map').value=d.filterMap;
    if(d.filterMate){
      mateId=d.filterMate;mateName=d.filterName;
      $('hq-teammate').value=mateName;
    }
    $('hq-completed').checked=true;
    visibleMatches=6;render(true);
  }});

  function renderRank(){
    const saved=profile(), extra=faceit?.extra;
    const newer=Date.parse(extra?.fetchedAt)>Date.parse(saved?.fetchedAt);
    const elo=newer?extra?.elo??saved?.elo:saved?.elo??extra?.elo;
    const level=window.CSTrackerIdentity.faceitLevel(newer?extra?.level??saved?.level:saved?.level??extra?.level);
    const levelIcon=document.createElement('img');
    levelIcon.src=level?`assets/faceit-levels/level${level}.png`:'assets/faceit-levels/unranked.png';
    levelIcon.alt=level?`FACEIT level ${level}`:'FACEIT unranked';levelIcon.title=levelIcon.alt;
    $('hq-level').replaceChildren(levelIcon);
    $('hq-elo').textContent=Number.isFinite(elo)?String(elo):'—';
    $('hq-level').parentElement.hidden=!identifier;
  }

  function accountStatus(status){
    const next=status.faceit?.providerUserId?status.faceit:null,changed=identifier!==(next?.providerUserId||'')||!identityKnown;
    const steamChanged=steamId!==(status.steam?.providerUserId||'');
    identityKnown=true;faceit=next;steamId=status.steam?.providerUserId||'';
    if(changed){
      const owner=next?.providerUserId||'';
      if (identifier!==owner) {
        $('hq-note').value='';selectedDemo=null;
        $('hq-evidence').textContent='Choose Analyze next to a local demo.';
        $('hq-detail-panel').hidden=true;
        $('hq-detail').textContent='Choose Link demo next to a match to associate a local replay.';
      }
      identifier=owner;++loadVersion;++request;busy=false;resetFilters();message('');
    }
    $('hq-name').textContent=next?.displayName || status.steam?.displayName || (next?'FACEIT player':'Welcome to CS Tracker');
    const {roleForName,renderRole}=window.CSTrackerIdentity;
    const special=roleForName(next?.displayName);
    $('hq-name').className=special==='tester'?'fx-sonar':'';
    $('hq-name').dataset.text=$('hq-name').textContent;
    $('hq-identity').className='hq-controls hq-identity'+(special?' hq-special hq-'+special:'');
    renderRole($('hq-role'),special);
    $('hq-connection').textContent=next?(next.extra?.identitySource==='steam-data-api'?'FACEIT via Steam':'FACEIT connected'):steamId?'Steam connected · Check your FACEIT API key and linked CS2 profile.':'Log in with Steam to find your FACEIT profile.';
    $('hq-login').textContent=next||steamId?'Account':'Log in';$('hq-refresh').disabled=!next||busy;
    const initials=(next?.displayName||status.steam?.displayName||'HQ').slice(0,2).toUpperCase();
    $('hq-avatar').textContent=initials;
    const avatar=next?.avatarUrl||status.steam?.avatarUrl;
    if(avatar&&/^https:\/\//i.test(avatar)){
      const img=document.createElement('img');img.src=avatar;img.alt='Profile photo';img.referrerPolicy='no-referrer';
      img.onerror=()=>{if (img.parentElement===$('hq-avatar')) $('hq-avatar').textContent=initials;};
      $('hq-avatar').replaceChildren(img);
    }
    try{if(next)localStorage.setItem(IDENTITY_KEY,JSON.stringify({providerUserId:next.providerUserId,displayName:next.displayName}));else localStorage.removeItem(IDENTITY_KEY);}catch{}
    if(changed || steamChanged) {updateMapOptions();render();}
    else {renderRank();dashboard.syncTraining(steamId);}
    if(next)load();
  }

  const header=$('hq-identity');
  header.addEventListener('pointermove',event=>{
    const bounds=header.getBoundingClientRect();
    header.style.setProperty('--spot-x',`${event.clientX-bounds.left}px`);
    header.style.setProperty('--spot-y',`${event.clientY-bounds.top}px`);
  });
  header.addEventListener('pointerleave',()=>{
    header.style.removeProperty('--spot-x');
    header.style.removeProperty('--spot-y');
  });

  window.addEventListener('cstracker-account-status',e=>accountStatus(e.detail));
  window.addEventListener('focus',()=>dashboard.refreshClock());
  function refreshOnDateChange() {
    const next=new Date();
    next.setHours(24,0,1,0);
    setTimeout(()=>{render();refreshOnDateChange();},Math.max(1000,next.getTime()-Date.now()));
  }
  refreshOnDateChange();

  try{const cached=JSON.parse(localStorage.getItem(IDENTITY_KEY));if(cached?.providerUserId){identifier=cached.providerUserId;$('hq-name').textContent=cached.displayName||'Cached FACEIT profile';$('hq-connection').textContent='Cached profile · connection not verified';}}catch{}

  updateMapOptions();render();$('hq-refresh').disabled=true;if(storageError)message(storageError);refreshDemos();

  if(window.CSTrackerAccountStatus)accountStatus(window.CSTrackerAccountStatus);

  window.activateTab?.('tab-player-hq');

})();

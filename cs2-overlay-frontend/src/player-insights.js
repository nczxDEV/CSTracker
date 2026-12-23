(() => {
  function identifier(raw) {
    const value = String(raw || '').trim();
    const steam = value.match(/^(?:https?:\/\/)?(?:www\.)?steamcommunity\.com\/(profiles|id)\/([\w-]+)\/?(?:[?#].*)?$/i);
    if (steam) return 'steam:' + steam[2];
    const faceit = value.match(/^(?:https?:\/\/)?(?:www\.)?faceit\.com\/(?:[a-z-]+\/)?players\/([\w-]+)(?:[/?#].*)?$/i);
    if (faceit) return 'faceit:' + faceit[1];
    return /^(?:(?:steam|faceit):)?[\w-]{1,64}$/i.test(value) ? value : '';
  }
  const metrics = [
    ['mvps','Round MVPs'],['doubles','2K'],['triples','3K'],['quads','4K'],['aces','Aces'],['kills','Kills'],['deaths','Deaths'],['assists','Assists'],['headshots','Headshots'],
    ['firstKills','First kills'],['firstDeaths','First deaths'],['trades','Trade kills'],['traded','Traded deaths'],
    ['oneVsOne','1v1 wins'],['oneVsTwo','1v2 wins'],['utility','Utility damage'],['flashes','Enemies flashed'],['flashAssists','Flash assists']
  ];
  function summarize(matches) {
    return metrics.map(([key,label]) => {
      const values = matches.map(m => m[key]).filter(n => Number.isFinite(n) && n >= 0);
      return {label, count:values.length, total:values.length ? values.reduce((a,b)=>a+b,0) : null};
    });
  }
  function ratio(rows,a,b,percent=false){
    const sample=rows.filter(r=>[r[a],r[b]].every(n=>Number.isFinite(n)&&n>=0));
    const total=k=>sample.reduce((s,r)=>s+r[k],0);
    const denominator=total(b);
    return [denominator?(total(a)/denominator*(percent?100:1)).toFixed(percent?1:2)+(percent?'%':''):'—',sample.length+' matches'];
  }
  function aggregate(rows){
    const weapons=new Map(),clutches=Array.from({length:5},()=>[0,0]),multi=[0,0,0,0];
    let kills=0,kast=0,hs=0;
    for(const r of rows){
      kills+=r.weapons.length;
      if(r.weapons.length||r.assists||r.survived||r.traded)kast++;
      if(r.weapons.length>=2)multi[Math.min(5,r.weapons.length)-2]++;
      if(r.eligible&&r.clutch>=1&&r.clutch<=5){
        const c=clutches[r.clutch-1];c[1]++;if(r.win)c[0]++;
      }
      for(const [name,head] of r.weapons){
        const w=weapons.get(name)||{name,k:0,hs:0};w.k++;if(head){hs++;w.hs++;}weapons.set(name,w);
      }
    }
    return {kills,kast,hs,multi,clutches,weapons:[...weapons.values()].sort((a,b)=>b.k-a.k)};
  }
  if(typeof module==='object'){module.exports={identifier,summarize,aggregate,ratio};return;}
  function el(tag,text,cls=''){
    const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;
  }
  function group(parent,label,items){
    const grid=el('div','','impact-grid');
    for(const [name,val,detail] of items){
      const cell=el('div','');cell.append(el('span',name),el('b',val),el('small',detail));grid.append(cell);
    }
    parent.append(el('h3',label),grid);
  }
  function pick(parent,label,options,change){
    const s=el('select','');s.setAttribute('aria-label',label);
    for(const [id,title] of options)s.add(new Option(title,id));
    s.onchange=change;parent.append(s);return s;
  }
  function render(matches){
    const area=document.getElementById('ps-impact'),body=el('div','');
    area.replaceChildren(el('h2','Round impact · FACEIT'));
    const maps=[...new Set(matches.map(m=>m.map).filter(Boolean))];
    const map=pick(area,'Map',[['','All maps'],...maps.map(m=>[m,m])],update);
    const range=pick(area,'Sample',[[20,'Last 20 matches'],[10,'Last 10 matches'],[5,'Last 5 matches']],update);
    area.append(body);update();
    function update(){
      const rows=matches.slice(0,+range.value).filter(m=>!map.value||m.map===map.value).map(m=>{
        const rounds=m.roundsPlayed>0?m.roundsPlayed:Number.isFinite(m.teamScore)&&Number.isFinite(m.opponentScore)?m.teamScore+m.opponentScore:null;
        return {...m,rounds,damage:m.damage??(Number.isFinite(m.adr)&&rounds?m.adr*rounds:null),
          encounters:Number.isFinite(m.firstKills)&&Number.isFinite(m.firstDeaths)?m.firstKills+m.firstDeaths:null};
      });
      const totals=summarize(rows);
      const t=label=>{const s=totals.find(x=>x.label===label);return [label,s.total??'—',s.count+' matches'];};
      const rate=(label,a,b,p)=>[label,...ratio(rows,a,b,p)];
      const dates=rows.map(m=>Date.parse(m.finishedAt||m.startedAt)).filter(Number.isFinite);
      const span=dates.length?' · '+[Math.min(...dates),Math.max(...dates)].map(v=>new Date(v).toLocaleDateString()).join(' – '):'';
      body.replaceChildren(el('p',rows.length+' matches'+span+' · Each stat uses only reported values. ADR is weighted by rounds.','hint'));
      if(!rows.length||!totals.some(s=>s.count)){body.append(el('p','No detailed player stats for this selection.'));return;}
      group(body,'Performance',[rate('K/D','kills','deaths'),rate('ADR','damage','rounds'),rate('Headshot %','headshots','kills',true),rate('Kills / round','kills','rounds'),rate('Deaths / round','deaths','rounds'),rate('Assists / round','assists','rounds'),...['Kills','Deaths','Assists','Headshots','Round MVPs'].map(t)]);
      group(body,'Opening duels & trades',[t('First kills'),t('First deaths'),rate('Opening win %','firstKills','encounters',true),rate('Entry success','entryWins','entryCount',true),t('Trade kills'),t('Traded deaths'),rate('Deaths traded','traded','deaths',true)]);
      group(body,'Clutches & multi-kills',[t('1v1 wins'),rate('1v1 success','oneVsOne','attempts1',true),t('1v2 wins'),rate('1v2 success','oneVsTwo','attempts2',true),...['2K','3K','4K','Aces'].map(t)]);
      group(body,'Utility',[t('Utility damage'),rate('Damage / round','utility','rounds'),rate('Damage / utility','utility','utilityCount'),t('Enemies flashed'),rate('Enemies / flash','flashes','flashCount'),t('Flash assists')]);
    }
  }
  let steamId,loaded=false,generation=0;
  function reset(id){steamId=id;loaded=false;generation++;document.getElementById('ps-rounds').replaceChildren();}
  const pct=(n,d)=>d?(100*n/d).toFixed(1)+'%':'—';
  async function loadRounds(){
    if(loaded)return;
    const area=document.getElementById('ps-rounds'),token=generation;
    if(!/^\d{17}$/.test(steamId)){area.textContent='A verified Steam ID is required to match local demos.';return;}
    loaded=true;area.textContent='Checking imported demos for this Steam ID…';
    try{
      const data=await window.__TAURI__.core.invoke('player_round_stats',{steamId});
      if(token!==generation)return;
      const body=el('div','');
      area.replaceChildren(el('h2','Weapons & rounds · Local demos'),el('p',data.matches.length+' matching demos · '+data.checked+' recent imports checked · '+data.failed+' unreadable. Knife rounds excluded.','hint'));
      if(!data.matches.length){area.append(el('p','Import a match with this player in Demo Studio, then search again.'));return;}
      const maps=[...new Set(data.matches.map(m=>m.map))];
      const map=pick(area,'Map',[['','All maps'],...maps.map(m=>[m,m])],update);
      const side=pick(area,'Side',[['','Both sides'],['counter-terrorist','CT'],['terrorist','T']],update);
      area.append(body);update();
      function update(){
        const rows=data.matches.filter(m=>!map.value||map.value===m.map).flatMap(m=>m.rows).filter(r=>!side.value||side.value===r.side);
        const a=aggregate(rows),n=rows.length,count=f=>rows.filter(f).length;
        body.replaceChildren(el('p',n+' rounds · KAST counts rounds with a kill, assist, survival or traded death.','hint'));
        if(!n)return;
        const won=count(r=>r.win===true),entry=count(r=>r.opening===1),lost=count(r=>r.opening===-1);
        group(body,'Round outcomes',[['Round win %',pct(won,count(r=>r.win!=null)),won+' wins'],['KAST',pct(a.kast,n),a.kast+' rounds'],['Survival',pct(count(r=>r.survived),n),count(r=>r.survived)+' rounds'],['Opening win %',pct(entry,entry+lost),entry+' won / '+lost+' lost'],['HS %',pct(a.hs,a.kills),a.hs+' of '+a.kills+' kills']]);
        group(body,'Clutches · '+count(r=>r.eligible)+' complete 5v5 rounds',a.clutches.map(([w,total],i)=>['1v'+(i+1),pct(w,total),w+' won / '+total+' attempts']));
        group(body,'Multi-kill rounds',a.multi.map((v,i)=>[i===3?'5K+':(i+2)+'K',v,pct(v,n)+' of rounds']));
        body.append(el('h3','Weapon breakdown'));
        if(!a.weapons.length)body.append(el('p','No enemy kills in this sample.'));
        for(const w of a.weapons){
          const line=el('div','','ps-weapon'),bar=el('meter','');
          bar.min=0;bar.max=a.kills;bar.value=w.k;bar.title=pct(w.k,a.kills)+' of kills';
          line.append(el('strong',w.name.replace(/^weapon_/,'').replaceAll('_',' ')),bar,el('span',w.k+' kills'),el('span',w.hs+' HS · '+pct(w.hs,w.k)));body.append(line);
        }
      }
    }catch{if(token===generation){loaded=false;area.textContent='Local demo statistics unavailable. Reopen this tab to retry.';}}
  }
  window.PlayerInsights={identifier,render,reset,loadRounds};
})();

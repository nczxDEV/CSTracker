/* Shared, versioned local match model. Never join by nickname, score, map or time. */
(function(root,factory){const api=factory();if(typeof module==='object')module.exports=api;else root.PlayerHQModel=api;})(globalThis,()=>{
  const empty=()=>({version:1,profiles:{},links:{},journal:[],metrics:{},details:{}});
  function migrate(value){
    if(value==null)return empty();
    if(value.version!==1 || !value.profiles || !value.links || !Array.isArray(value.journal))throw new Error('Unsupported or damaged HQ data. Original data has been preserved.');
    return {...empty(),...value};
  }
  const finite=v=>typeof v==='number'&&Number.isFinite(v);
  function merge(existing,incoming){
    const records=new Map(existing.map(r=>[r.id,r]));
    for (const row of incoming) {
      const old=records.get(row.id);
      if (!old || old.identifier!==row.identifier) { records.set(row.id,row);continue; }
      // FACEIT history can succeed while the separate stats request is unavailable.
      const next={...old,...row};
      for (const key of ['kills','deaths','assists','adr','headshots','rating','trackerRating','map','playedAt','result']) {
        if (row[key]==null && old[key]!=null) next[key]=old[key];
      }
      if (row.score==='—' && old.score) next.score=old.score;
      if (!row.teammateProfiles?.length && old.teammateProfiles?.length) next.teammateProfiles=old.teammateProfiles;
      if (!row.teammates?.length && old.teammates?.length) next.teammates=old.teammates;
      records.set(row.id,next);
    }
    return [...records.values()].sort((a,b)=>(Date.parse(b.playedAt)||0)-(Date.parse(a.playedAt)||0)).slice(0,1000);
  }
  function online(item,identifier,fetchedAt){const ratings=typeof module==='object'?require('./match-ratings.js'):globalThis.MatchRatings;return {
    trackerRating:ratings.trackerRating(item,{teamA:{score:item.teamScore},teamB:{score:item.opponentScore}}),
    id:`faceit:${item.matchId}`,externalId:item.matchId,identifier,source:'faceit-api',
    playedAt:item.finishedAt||item.startedAt||null,fetchedAt,
    map:item.map||null,result:['W','L'].includes(item.result)?item.result:null,
    teammates:item.teammates||[],teammateProfiles:item.teammateProfiles||[],side:null,kills:finite(item.kills)?item.kills:null,
    assists:finite(item.assists)?item.assists:null,adr:finite(item.adr)?item.adr:null,headshots:finite(item.headshots)?item.headshots:null,
    deaths:finite(item.deaths)?item.deaths:null,rating:finite(item.faceitRating)?item.faceitRating:null,
    label:item.opponentTeamName||'FACEIT match',score:item.teamScore==null||item.opponentScore==null?'—':`${item.teamScore}:${item.opponentScore}`
  };}
  function applyMatchRating(record,summary,playerId){
    if(summary?.matchId!==record.externalId)return record;
    const matches=[...(summary.teamA?.players||[]),...(summary.teamB?.players||[])].filter(p=>p.playerId===playerId);
    if(matches.length!==1)return record;
    const ratings=typeof module==='object'?require('./match-ratings.js'):globalThis.MatchRatings;
    const player=matches[0],trackerRating=ratings.trackerRating(player,summary);
    const next={...record,trackerRating:trackerRating??record.trackerRating??null,ratingFetchedAt:summary.fetchedAt||new Date().toISOString()};
    for (const key of ['kills','deaths','assists','adr','headshots']) if (finite(player[key])) next[key]=player[key];
    return next;
  }
  function achievements(records,owner){
    const seen=new Set(),wonMaps=new Set();
    let wins=0,peakKills=0;
    for(const row of records){
      if(!owner||row?.source!=='faceit-api'||row.identifier?.toLowerCase()!==owner.toLowerCase()||
        !row.externalId||seen.has(row.externalId)||!['W','L'].includes(row.result))continue;
      seen.add(row.externalId);
      if(Number.isInteger(row.kills))peakKills=Math.max(peakKills,row.kills);
      if(row.result==='W'){
        wins++;
        const map=row.map?.trim().toLowerCase().replace(/^de_/,'');
        if(map && /^[a-z0-9_]+$/.test(map) && map!=='unknown')wonMaps.add(map);
      }
    }
    return [
      {id:'wins',label:'Five wins',rule:'Win 5 matches',earned:wins>=5},
      {id:'pool',label:'Map explorer',rule:'Win on 3 different maps',earned:wonMaps.size>=3},
      {id:'thirty',label:'30 bomb',rule:'Get 30 kills in one match',earned:peakKills>=30},
      {id:'fifty',label:'Regular',rule:'Finish 50 matches',earned:seen.size>=50}
    ];
  }
  function link(state,matchId,demoId,confirmed,now=new Date().toISOString()){
    if(!confirmed)throw new Error('An explicit match confirmation is required.');
    const owner=Object.entries(state.links).find(([id,v])=>id!==matchId&&v.demoId===demoId);
    if(owner)throw new Error('This demo is already linked to another match. Remove that link first.');
    state.links[matchId]={demoId,method:'user-confirmed',confirmedAt:now};
  }
  function filter(records,f={}){return records.filter(r=>{
    if(f.completedOnly && r.result!=='W' && r.result!=='L') return false;
    const day=localDay(r.playedAt);
    return (!f.from||(day&&day>=f.from))&&(!f.to||(day&&day<=f.to))&&
      (!f.mateId||r.teammateProfiles?.some(p=>p.id===f.mateId))&&
      (!f.map||r.map===f.map)&&(!f.teammate||(r.teammates||[]).some(t=>t.toLowerCase().includes(f.teammate.toLowerCase())));
  });}
  function aggregate(records){
    const results=records.filter(r=>r.result==='W'||r.result==='L'),ratings=records.map(r=>r.rating).filter(finite);
    const kd=records.filter(r=>finite(r.kills)&&finite(r.deaths));
    return {matches:records.length,resultSample:results.length,winRate:results.length?results.filter(r=>r.result==='W').length/results.length*100:null,
      ratingSample:ratings.length,rating:ratings.length?ratings.reduce((a,b)=>a+b,0)/ratings.length:null,
      kdSample:kd.length,kd:kd.reduce((n,r)=>n+r.deaths,0)>0?kd.reduce((n,r)=>n+r.kills,0)/kd.reduce((n,r)=>n+r.deaths,0):null};
  }
  // Calendar days on the player's PC. Local midnight can be 23 or 25 hours apart.
  function localDay(value){
    if(value==null)return '';
    if(typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value))return value;
    const d=new Date(value);
    return Number.isFinite(d.getTime())?[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'):'';
  }
  function dayOffset(now,offset){
    const d=new Date(now);
    return localDay(new Date(d.getFullYear(),d.getMonth(),d.getDate()+offset));
  }
  function compare(records,days,now=Date.now()){
    const dated=records.filter(r=>Date.parse(r.playedAt)<=now);
    return {recent:aggregate(filter(dated,{from:dayOffset(now,1-days)})),
      baseline:aggregate(filter(dated,{from:dayOffset(now,1-2*days),to:dayOffset(now,-days)}))};
  }
  function demoStats(rows,playerId,side=''){
    const selected=rows.filter(r=>r.playerId===playerId&&(!side||r.side===side));
    const survival=selected.filter(r=>typeof r.survived==='boolean');
    return {rounds:selected.length,kills:selected.reduce((n,r)=>n+r.kills,0),deaths:selected.reduce((n,r)=>n+r.deaths,0),
      openingKills:selected.filter(r=>r.openingKill).length,openingDeaths:selected.filter(r=>r.openingDeath).length,
      tradeKills:selected.reduce((n,r)=>n+r.tradeKills,0),tradedDeaths:selected.reduce((n,r)=>n+r.tradedDeaths,0),
      survival:survival.length?survival.filter(r=>r.survived).length/survival.length*100:null,survivalSample:survival.length,
      throws:selected.reduce((n,r)=>n+r.utilityThrows,0)};
  }
  return {achievements,applyMatchRating,empty,migrate,online,link,filter,aggregate,compare,demoStats,merge,localDay,dayOffset};
});

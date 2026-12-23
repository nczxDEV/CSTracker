(function(root){
  const origin = r => r.liveTick ?? r.startTick;
  function referenceTick(tick,round,rate,ref,offset=0){
    const t=origin(ref.summary)+((tick-origin(round))/rate+offset)*ref.rate;
    return t>=ref.summary.startTick && t<=ref.summary.endTick ? t : null;
  }
  function duels(kills,player){
    const rows=new Map();
    for(const k of kills){
      const {actorId:a,targetId:b,actorSide:x,targetSide:y}=k.event;
      if(!a||!b||a===b||(a!==player&&b!==player)||(x&&y&&x===y))continue;
      const id=a===player?b:a;
      if(!rows.has(id))rows.set(id,{id,wins:0,losses:0,events:[]});
      const row=rows.get(id);
      row[a===player?'wins':'losses']++;
      row.events.push(k);
    }
    return [...rows.values()].sort((a,b)=>b.events.length-a.events.length);
  }
  function director(events,tick,rate){
    // Cut at the midpoint between rapid kills. Hold the last shot briefly.
    let shot=null,dist=Infinity;
    for(const e of events){
      if(e.kind!=='kill' && !(e.kind==='bomb' && ['plant','defuse','explode','start_plant','start_defuse'].includes(e.action)))continue;
      const dt=(e.tick-tick)/rate;
      if(dt>4||dt< -1.6||Math.abs(dt)>=dist)continue;
      shot=e;dist=Math.abs(dt);
    }
    return shot;
  }
  function deaths(kills,id){
    return kills.filter(({event:e})=>(!id||id===e.targetId)&&Number.isFinite(e.x)&&Number.isFinite(e.y));
  }
  const api={duels,director,referenceTick,deaths,origin};
  if(typeof module!=='undefined')module.exports=api;
  else root.StudioModel=api;
})(globalThis);

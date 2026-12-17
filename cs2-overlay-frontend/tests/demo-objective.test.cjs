const {test}=require('node:test');
const assert=require('node:assert/strict');
const {atTick,result,bombLabel}=require('../src/demo-objective.js');
const {timelineEvents,fitRadar,radarPointer}=require('../src/demo-math.js');
const player={id:'a',side:'terrorist',health:100,x:120,y:20,inventory:'knife,weapon_c4'};
const bomb=(tick,action,attrs={})=>({kind:'bomb',tick,action,actorId:'a',...attrs});
const summary={endTick:100,winnerSide:'counter-terrorist',reason:'bomb_defused',mvp:{id:'b',name:'Player'}};
const events=[
  bomb(2,'pickup'),bomb(12,'drop',{x:40,y:20}),bomb(15,'ground',{x:55,y:20,positionSource:'entity'}),
  bomb(24,'pickup'),bomb(30,'start_plant'),bomb(33,'interrupt_plant'),bomb(40,'start_plant'),
  bomb(50,'finish_plant',{site:'B',x:72,y:13,z:-770,positionSource:'entity'}),
  bomb(60,'start_defuse',{actorId:'b'}),bomb(66,'interrupt_defuse',{actorId:'b'}),
  bomb(70,'start_defuse',{actorId:'b'}),bomb(100,'defuse',{actorId:'b',x:80,y:8})
];
const get=t=>atTick(events,t,[player],Math.floor(t/8)*8,summary);
test('C4 carrier, drops and interrupted plants reconstruct independently of seek order',()=>{
  assert.equal(get(100).phase,'Defused');
  assert.equal(get(40).phase,'Planting');
  assert.equal(get(34).phase,'Carried');
  assert.equal(get(12).carrierId,null);
  assert.equal(get(12).approximate,true);
  assert.equal(get(15).position.x,55);
  assert.equal(get(0).carrierId,'a');
  assert.equal(get(24).position.x,120);
  assert.equal(get(49).site,null);
  assert.equal(atTick([],1,[{...player,health:0}],0,summary).carrierId,null);
  assert.equal(atTick([],1,[{...player,inventory:'',hasBomb:true}],0,summary).carrierId,'a');
});
test('planted C4 stays anchored across defuse attempts, even with stale inventory',()=>{
  for (const [t,phase] of [[50,'Planted'],[65,'Defusing'],[67,'Planted'],[70,'Defusing'],[100,'Defused']]){
    const state=get(t);
    assert.equal(state.phase,phase);assert.equal(state.site,'B');
    assert.equal(state.carrierId,null);assert.equal(state.approximate,false);
    assert.equal(state.position.x,72);assert.equal(state.position.z,-770);
  }
  assert.equal(timelineEvents(events,0,100).length,events.length-1);
  assert.equal(bombLabel(bomb(2,'interrupt_defuse',{label:'Defuse interrupted'})),'C4 · Defuse cancelled');
});
test('round results follow recorded awards, never attribute the defuse to a different MVP',()=>{
  assert.equal(result(summary,events,99),null);
  assert.equal(result(summary,events,100).award,'Defuser');
  assert.equal(result({...summary,mvp:{id:'c'}},events,100).award,'');
  assert.equal(result({...summary,mvp:null},events,100).mvp,null);
  assert.equal(result({...summary,reason:'target_saved'},[],100).reason,'Time expired');
  const win={...summary,winnerSide:'terrorist',reason:'target_bombed'};
  assert.equal(result(win,[],100).title,'T won the round');
  const old=atTick([bomb(34,'finish_plant',{x:12,y:14,label:'Player · finish plant · site A'})],100,[],99,win);
  assert.equal(old.phase,'Exploded');assert.equal(old.site,'A');assert.equal(old.approximate,true);
});
test('radar transforms keep callouts centred for wide and narrow canvases',()=>{
  for(const width of [650,1500,2200]){
    const {zoom,panX,panY}=fitRadar(width,1024,{left:60,right:950,top:330,bottom:730});
    const p=radarPointer(310,185,{left:10,top:5,width:600,height:360},width,1024,zoom,panX,panY);
    assert.ok(Math.abs(p.x-505)<.00001 && Math.abs(p.y-530)<.00001);
    assert.ok(zoom*890<=width && zoom*400<=1024);
  }
});

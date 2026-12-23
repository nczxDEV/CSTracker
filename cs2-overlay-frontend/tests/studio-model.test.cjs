const {test}=require('node:test');
const assert=require('node:assert/strict');
const m=require('../src/studio-model.js');
const kill=(actorId,targetId,tick,extra={})=>({number:1,event:{kind:'kill',actorId,targetId,tick,x:5,y:0,...extra}});
test('Ghost aligns freeze ends and differing tick rates with trim at both ends',()=>{
 const round={startTick:100,liveTick:164};
 const ref={rate:128,summary:{startTick:500,liveTick:600,endTick:800}};
 assert.equal(m.referenceTick(164,round,64,ref),600);
 assert.equal(m.referenceTick(196,round,64,ref,.5),728);
 assert.equal(m.referenceTick(100,round,64,ref),null);
 assert.equal(m.referenceTick(300,round,64,ref),null);
 assert.equal(m.origin({startTick:0}),0);
});
test('Duels use identities, ignore suicides, team damage and world kills',()=>{
 const list=[kill('a','b',1),kill('b','a',2),kill('a','a',3),kill(null,'a',4),kill('a','c',5,{actorSide:'terrorist',targetSide:'terrorist'})];
 assert.deepEqual(m.duels(list,'a'),[{id:'b',wins:1,losses:1,events:list.slice(0,2)}]);
});
test('Heatmap rejects missing coordinates, preserves zero and filters by victim',()=>{
 const list=[kill('a','b',1),kill('b','a',2),kill('a','b',3,{x:null})];
 assert.deepEqual(m.deaths(list,'b'),list.slice(0,1));
 assert.equal(m.deaths(list,'').length,2);
});
test('Director chooses nearby objectives and kills on forward or reverse seek',()=>{
 const events=[{kind:'bomb',action:'pickup',tick:5},{kind:'bomb',action:'plant',tick:600},kill('a','b',700).event];
 assert.equal(m.director(events,5,64),null);
 assert.equal(m.director(events,690,64),events[2]);
 assert.equal(m.director(events,620,64),events[1]);
 assert.equal(m.director(events,910,64),null);
});

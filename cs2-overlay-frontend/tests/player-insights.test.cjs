const {test}=require('node:test'),assert=require('node:assert/strict');
test('player search resolves profile links without mixing sources and ignores missing stats',()=>{
 const {identifier,summarize}=require('../src/player-insights.js');
 assert.equal(identifier('https://steamcommunity.com/id/abc/'),'steam:abc');
 assert.equal(identifier('https://www.faceit.com/en/players/McMacsu'),'faceit:McMacsu');
 assert.equal(identifier('https://example.com/id/abc'),'');
 const rows=summarize([{trades:0},{trades:3},{trades:null}]);
 assert.deepEqual(rows.find(s=>s.label==='Trade kills'),{label:'Trade kills',count:2,total:3});
 assert.equal(rows.find(s=>s.label==='Kills').total,null);
});
test('ratios pair samples and weight by rounds',()=>{
 const {ratio}=require('../src/player-insights.js');
 assert.deepEqual(ratio([{d:900,r:10},{d:1500,r:20},{d:null,r:5}],'d','r'),['80.00','2 matches']);
 assert.equal(ratio([{k:1,d:0}],'k','d')[0],'—');
});
test('KAST counts each round once and clutch attempts require complete rosters',()=>{
 const {aggregate}=require('../src/player-insights.js');
 const a=aggregate([{weapons:[['ak47',true],['ak47',false]],assists:1,eligible:true,clutch:3,win:true},{weapons:[],traded:true},{weapons:[],eligible:false,clutch:1}]);
 assert.equal(a.kast,2);assert.equal(a.hs,1);assert.equal(a.multi[0],1);assert.equal(a.weapons[0].k,2);
 assert.deepEqual(a.clutches[2],[1,1]);assert.deepEqual(a.clutches[0],[0,0]);
});

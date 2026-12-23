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

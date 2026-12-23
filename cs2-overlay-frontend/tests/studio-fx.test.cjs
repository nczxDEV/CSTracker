const test=require('node:test'),assert=require('node:assert/strict');
const fx=require('../src/studio-fx.js');
test('flash countdown follows replay ticks and seeks, including older caches',()=>{
 const events=[[64,'player',2],[96,'other',.5]];
 assert.equal(fx.flashes(null,90,64).size,0);
 assert.equal(fx.flashes(events,192,64).size,0);
 assert.equal(fx.flashes(events,96,64).get('player'),1.5);
 assert.equal(fx.flashes(events,96,64).get('other'),.5);
 assert.equal(fx.flashes(events,63,64).size,0);
});
test('both fire tracks are red and distinct from other grenades',()=>{
 assert.equal(fx.color('molotov'),'#ff3535');
 assert.equal(fx.color('incendiary'),fx.color('molotov'));
 assert.equal(new Set(['he','molotov','smoke','flashbang','decoy'].map(fx.color)).size,5);
});

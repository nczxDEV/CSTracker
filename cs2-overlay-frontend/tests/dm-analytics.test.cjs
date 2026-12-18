const {test}=require('node:test');
const assert=require('node:assert/strict');
const {summary,select,bucket,dayKey,shift}=require('../src/dm-analytics.js');
const {metrics,totals}=require('../src/dm-sessions.js');

const now=new Date(2026,1,1,12).getTime();
const row={map:'de_mirage',started:now-600000,ended:now,provider:'CYBERSHOKE',kills:20,deaths:15,headshots:10};
const timer={...row,tracking:'basic',kills:null,deaths:null,headshots:null};
const manual={...timer,statsSource:'manual',kills:10,deaths:0};

test('No telemetry still counts towards practice time, not scored sessions',()=>{
  const s=summary([timer]);
  assert.equal(s.count,0);
  assert.equal(s.ms,600000);
  for(const key of ['kills','deaths','kd','hs','hsRate','kpm'])assert.equal(s[key],null);
  assert.equal(summary([manual]).kd,null);
  assert.equal(metrics(manual).kpm,'—');
});
test('Totals, HS rate and K/D use the available counters including zero-death runs',()=>{
  const rows=[row,timer,manual,{...row,headshots:0,kills:5,deaths:10}];
  const s=summary(rows);
  assert.equal(s.count,3);
  assert.equal(s.ms,2400000);
  assert.equal(s.kd,35/25);
  assert.equal(s.hsRate,10/25);
  assert.equal(totals(rows).kd,s.kd.toFixed(2));
  assert.equal(totals(rows).hs,'40%');
});
test('K/min uses server clock or complete GSI time only',()=>{
  const board={...row,tracking:'basic',statsSource:'provider',scoreSeconds:300,partial:true};
  const rows=[row,board,manual,{...row,partial:true},timer];
  assert.equal(summary(rows).kpm,40/15);
  assert.equal(metrics(board).kpm,'4.00');
  assert.equal(summary([{...board,scoreSeconds:null}]).kpm,null);
});
test('Calendar uses inclusive local day boundaries, normalizes FPS maps and filters old GSI records',()=>{
  const first=shift(dayKey(now),-6);
  const old={...row,started:first,map:'workshop/12/de_mirage_fps'};
  const rows=[old,row,manual,timer,{...row,started:first-1},{...row,started:now+1},{...row,map:'de_train'},{...row,provider:'PRACC'}];
  const query={days:7,map:'Mirage',provider:'CYBERSHOKE'};
  assert.deepEqual(select(rows,{...query,origin:'gsi'},now),[old,row]);
  assert.deepEqual(select(rows,{...query,origin:'timer'},now),[timer]);
  assert.deepEqual(select(rows,{...query,origin:'manual'},now),[manual]);
});
test('FACEIT groups round valid averages and exclude missing or out-of-range levels',()=>{
  assert.deepEqual([null,0,1,7.49,7.5,10,11].map(faceit=>bucket({faceit})),[null,null,1,7,8,10,null]);
});

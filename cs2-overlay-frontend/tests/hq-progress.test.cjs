const {test} = require('node:test');
const assert = require('node:assert/strict');
const M = require('../src/player-hq-model.js');
const P = require('../src/hq-progress.js');

// Cover local midnight and a rolling week across the European daylight saving change.
const stamp = (day, hour=12) => new Date(2026, 2, 31+day, hour).toISOString();
const now = Date.parse(stamp(0,20));
const game = (day, result, stats={}) => ({
  id:'row'+day,identifier:'self',playedAt:stamp(day),result,...stats
});

test('Weekly report compares seven local dates against the preceding seven',()=>{
  const rows=[
    game(-14,'W'),game(-13,'W'),game(-7,'W'),
    game(-6,'L',{playedAt:stamp(-6,0),kills:8,deaths:4,rating:55}),
    game(-2,'W',{kills:10,deaths:0}),game(0,'W',{kills:7,deaths:6,rating:65}),
    game(0,null,{rating:100}),game(0,'W',{playedAt:stamp(0,22)}),game(1,'W')
  ];
  const w=P.report(rows,now);
  assert.equal(w.from,'2026-03-25');
  assert.equal(w.to,'2026-03-31');
  assert.equal(w.recent.matches,3);
  assert.equal(w.wins,2);
  assert.equal(w.losses,1);
  assert.equal(w.recent.rating,60);
  assert.equal(w.recent.ratingSample,2);
  assert.equal(w.recent.kd,2.5);
  assert.equal(w.baseline.matches,2);
  assert.equal(w.baseline.winRate,100);
  assert.equal(w.baseline.rating,null);
  assert.equal(w.feature.row.id,'row0');
});

test('Activity excludes future, undated and unfinished matches and rolls back to the last active week',()=>{
  const archived=[game(-31,'W'),game(-30,'L')];
  const rows=[...archived,game(-29,'L'),game(0,'W',{playedAt:stamp(0,0)}),game(0,'L'),
    game(0,'W',{playedAt:null}),game(1,'L'),game(0,null)];
  const days=P.calendar(rows,now);
  assert.equal(days.length,30);
  assert.equal(days[0].date,'2026-03-02');
  assert.equal(days.reduce((n,d)=>n+d.count,0),3);
  assert.deepEqual(days.at(-1),{date:'2026-03-31',wins:1,losses:1,count:2});
  assert.equal(P.lastPlayed([],now),null);
  assert.equal(P.report(archived,now).recent.winRate,null);
  assert.equal(P.report(archived,P.lastPlayed(archived,now)).recent.winRate,50);
  assert.equal(M.filter(rows,{from:days.at(-1).date,to:days.at(-1).date}).length,3);
  assert.equal(M.filter(rows,{from:days.at(-1).date,to:days.at(-1).date,completedOnly:true}).length,days.at(-1).count);
});

test('Personal records exclude unfinished games and missing stats, break ties by newest date',()=>{
  const rows=[game(-3,'W',{kills:33,adr:97.8}),game(-2,'L',{kills:33,rating:0}),
    game(0,null,{kills:50,rating:90,adr:110}),game(-1,'W',{kills:null,adr:NaN})];
  const [kills,adr,rating]=P.records(rows);
  assert.equal(kills.row.id,'row-2');
  assert.equal(kills.sample,2);
  assert.equal(adr.value,97.8);
  assert.equal(rating.value,0);
  assert.ok(P.records([]).every(r=>!r.row));
});

test('Map and teammate highlights use completed games, stable IDs and minimum samples',()=>{
  const one={id:'1',name:'az'},two={id:'2',name:'az'},self={id:'self',name:'me'};
  const rows=['W','W','L','L','L','L','W',null].map((r,i)=>game(-i,r,{
    map:i<3?'de_nuke':i<6?'de_train':'de_mirage',
    teammates:['az'],teammateProfiles:[
      [{id:'1',name:'renamed'},one,self], [one], [two], [two], [{name:'az'}], [], [{id:'3',name:'x'}],[one]
    ][i]
  }));
  const g=P.groupResults(rows);
  assert.equal(g.strongest.id,'de_nuke');
  assert.equal(g.weakest.id,'de_train');
  assert.equal(g.maps.length,3);
  assert.equal(g.teammates.length,2);
  assert.equal(g.singles,1);
  assert.equal(g.bestMate.name,'renamed');
  assert.equal(g.bestMate.matches,2);
  assert.equal(g.worstMate.winRate,0);
  assert.equal(M.filter(rows.slice(0,7),{mateId:'1'}).length,2);
  assert.equal(P.groupResults([game(0,'L',{teammates:['az']})]).teammates.length,0);
});

test('Trends are sorted and only switch to all history for an empty initial chart',()=>{
  const rows=[game(-34,'W',{rating:64}),game(-35,'L',{rating:0}),game(-2,'W'),game(0,null,{rating:51})];
  const history=[{recordedAt:stamp(0),elo:1900},{recordedAt:'bad',elo:1950},{recordedAt:stamp(2),elo:2000}];
  assert.deepEqual(P.defaultChart(history,rows,now),{days:0,series:'rating'});
  assert.deepEqual(P.trend(history,rows,0,now).rating.map(p=>p.value),[0,64]);
  assert.deepEqual(P.trend(history,rows,30,now).rating,[]);
  history.push({recordedAt:stamp(-7),elo:1873});
  assert.deepEqual(P.defaultChart(history,rows,now),{days:30,series:'elo'});
  assert.deepEqual(P.trend(history,rows,7,now).elo.map(p=>p.value),[1900]);
  assert.deepEqual(P.trend(history,rows,30,now).elo.map(p=>p.value),[1873,1900]);
  assert.deepEqual(P.defaultChart(null,[],now),{days:30,series:'elo'});
});

test('Only the last three finished sessions belonging to the signed-in Steam profile appear',()=>{
  const history=[1,4,3,2,5].map(n=>({id:n,started:0,ended:n*60000,kills:20,deaths:10,headshots:11}));
  history[1].deaths=0;
  history[2].headshots=null;
  history.push({id:6,started:4,ended:2});
  const data={history,steamId:'linked',active:{id:5}};
  assert.deepEqual(P.sessions(data,'someone else'),[]);
  assert.deepEqual(P.sessions(data,''),[]);
  const rows=P.sessions(data,'linked');
  assert.deepEqual(rows.map(r=>r.id),[4,3,2]);
  assert.equal(rows[0].kd,null);
  assert.equal(rows[0].duration,240000);
  assert.equal(rows[1].hs,null);
  assert.equal(rows[2].hs,55);
  assert.equal(rows[2].kd,2);
});

test('Partial profile refresh preserves known values without mixing different players',()=>{
  const old=game(-1,'W',{kills:30,adr:93,trackerRating:80,map:'de_train',teammateProfiles:[{id:'a',name:'Teammate'}]});
  const partial={...old,kills:0,adr:null,trackerRating:null,map:null,teammateProfiles:[]};
  const [merged]=M.merge([old],[partial]);
  assert.equal(merged.kills,0);
  assert.equal(merged.trackerRating,80);
  assert.equal(merged.map,'de_train');
  assert.deepEqual(merged.teammateProfiles,old.teammateProfiles);
  assert.equal(M.merge([old],[{...partial,identifier:'other'}])[0].adr,null);
});

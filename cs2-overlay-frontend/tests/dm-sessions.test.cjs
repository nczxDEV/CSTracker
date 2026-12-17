const test = require('node:test');
const assert = require('node:assert/strict');
const {metrics, totals} = require('../src/dm-sessions.js');

const sample = {started:1000, ended:601000, kills:40, deaths:25, headshots:23, faceit:7.625};
test('DM recap converts timestamps, counters and lobby samples to display values', () => {
  assert.deepEqual(metrics(sample), {time:'10m 00s', kd:'1.60', hs:'58%', kpm:'4.00', level:'7.6'});
  assert.equal(metrics({...sample, partial:true}).kpm,'—');
});
test('DM recap distinguishes missing values and zero', () => {
  const unknown = {...sample, deaths:0, headshots:null, faceit:null, ended:1000};
  assert.deepEqual(metrics(unknown), {time:'0m 00s', kd:'—', hs:'—', kpm:'—', level:'—'});
  assert.equal(metrics({...sample, headshots:0}).hs,'0%');
});
test('DM history weights K/D and HS by the available totals', () => {
  assert.deepEqual(totals([sample, {...sample, kills:60, headshots:17}, {...sample, kills:20, headshots:null}]),
    {kills:120, deaths:75, time:'30m 00s', kd:'1.60', hs:'40%'});
});

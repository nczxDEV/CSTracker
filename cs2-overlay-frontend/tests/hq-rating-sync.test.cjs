const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../src/player-hq-model.js'),R=require('../src/match-ratings.js');
test('HQ score matches scoreboard and average excludes missing values',()=>{
 const player={playerId:'id1',kills:12,deaths:12,assists:6,adr:55.2};
 const summary={matchId:'match1',teamA:{score:8,players:[]},teamB:{score:13,players:[player]}};
 const record={externalId:'match1'};
 const updated=M.applyMatchRating(record,summary,'id1');
 assert.equal(updated.trackerRating,R.enrich(summary).teamB.players[0].displayRating);
 assert.equal(M.aggregate([{rating:updated.trackerRating},{rating:60},{rating:null}]).rating,(updated.trackerRating+60)/2);
 assert.equal(M.applyMatchRating(record,summary,'someone-else'),record);
 assert.equal(M.applyMatchRating({externalId:'other'},summary,'id1').trackerRating,undefined);
});

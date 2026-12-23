import { SteamFaceitService } from './steam-faceit.service';

function setup() {
  const match_id='1-aaaa1111-2222-3333-4444-555555555555';
  const user={providerUserId:'me'};
  const record={match_id,finished_at:0};
  const match={match_id,status:'ONGOING',game:'cs2',teams:{faction2:{roster:[{player_id:'me'}]}}};
  const client={isConfigured:true,getPlayerHistory:jest.fn(async()=>({items:[record]})),getMatchDetails:jest.fn(async()=>match)};
  const service=new SteamFaceitService({getPublicView:()=>user} as any,client as any);
  return {service,client,user,match,record};
}
test('checks live roster and deduplicates reads',async()=>{
 const b=setup();
 const results=await Promise.all([b.service.live(),b.service.live()]);
 expect(results[0]).toEqual({status:'live',matchId:b.match.match_id,playerId:'me'});
 expect(b.client.getPlayerHistory).toHaveBeenCalledTimes(1);
});
test('completed match is never shown as live',async()=>{
 const b=setup();b.record.finished_at=123;
 expect((await b.service.live()).status).toBe('waiting');
 expect(b.client.getMatchDetails).not.toHaveBeenCalled();
});
test('does not trust history without confirmed status and membership',async()=>{
 for(const bad of [{status:'FINISHED'},{game:'csgo'},{teams:{}},{match_id:'other'}]){
  const b=setup();Object.assign(b.match,bad);
  expect((await b.service.live()).status).toBe('waiting');
 }
});
test('late response after account change is ignored',async()=>{
 const b=setup();const pending=b.service.live();b.user.providerUserId='other';
 expect((await pending).status).toBe('unlinked');
});

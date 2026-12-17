import { DatabaseService } from '../database/database.service';
import { DmSessions } from './dm-sessions.service';
import { DmServer, readServers } from './dm-providers';

const id='76561198000000001', other='76561198000000002', ip='8.8.8.8:27015';
const settle=async()=>{ for(let i=0;i<8;i++) await Promise.resolve(); };
describe('DM practice sessions',()=>{
  let db:DatabaseService,service:DmSessions,owner:string|null,clock:number;
  let server:DmServer,profile:any,steamKey:boolean,faceitKey:boolean;
  const getPlayerSummary=jest.fn(async()=>profile);
  const levels=jest.fn(async (steamId:string)=>({games:{cs2:{game_player_id:steamId,skill_level:steamId===id?6:8}}}));
  const create=()=>new DmSessions(db,{getPublicView:()=>owner?{providerUserId:owner}:null} as any,
    {getSteamApiKey:()=>steamKey,getFaceitApiKey:()=>faceitKey} as any,
    {getPlayerSummary} as any,{find:async (address:string)=>address===ip?{...server}:undefined} as any,
    {getPlayerBySteamId:levels} as any);
  beforeEach(()=>{
    clock=1_800_000_000_000;
    jest.spyOn(Date,'now').mockImplementation(()=>clock);
    db=new DatabaseService({get:()=>':memory:'} as any);db.onModuleInit();
    owner=id;server={ip,provider:'CYBERSHOKE',city:'Frankfurt',map:'mirage',level:8};
    steamKey=false;faceitKey=false;profile=null;
    service=create();
  });
  afterEach(()=>{db.onModuleDestroy();jest.restoreAllMocks();jest.clearAllMocks();jest.useRealTimers();});
  const packet=(kills=0,deaths=0,hs:unknown=0,options:any={})=>{
    clock+=1000;
    service.ingest({map:{name:options.map??'de_mirage',mode:options.mode||'deathmatch',
      phase:options.phase||'live',round:options.round??0},
      localPlayer:{steamId:options.player||id,team:'T',kills,deaths,assists:2,score:kills*2},
      roster:options.roster||[]} as any,options.sender||id,hs,options.activity||'playing');
  };
  it('only starts with a local matching session and completes once, preserving the final board',async()=>{
    service.join(ip);await settle();
    expect(service.history().history).toHaveLength(0);
    packet();packet(5,2,3);packet(5,2,3);packet(5,3,0);
    expect(service.history().active).toMatchObject({source:'finder',kills:5,headshots:3});
    packet(7,3,1,{phase:'gameover'});packet(7,3,1,{phase:'gameover'});
    expect(service.history().history).toHaveLength(1);
    expect(service.history().history[0]).toMatchObject({kills:7,deaths:3,headshots:4,score:14,assists:2,faceit:8,samples:1,reason:'Game over'});
    expect(service.history().history[0].ended-service.history().history[0].started).toBe(4000);
    expect(create().history().history).toHaveLength(1);
  });
  it('detects an external join by exact Steam presence and samples the lobby without per-packet API calls',async()=>{
    steamKey=true;profile={steamid:id,gameid:'730',gameserverip:ip};
    packet();await settle();packet(4,1,2);await settle();
    expect(getPlayerSummary).toHaveBeenCalledTimes(1);
    server.level=6;clock+=29000;packet(14,9,7);await settle();clock+=30000;packet(17,11,8);await settle();
    expect(service.history().active).toMatchObject({faceit:7,samples:2,source:'steam'});
    packet(20,15,12,{activity:'menu'});
    expect(service.history().history[0]).toMatchObject({reason:'Disconnected',kills:17});
  });
  it('does not track an unknown server, mismatched map, spectated player or an expired join request',async()=>{
    steamKey=true;profile={steamid:id,gameid:'730',gameserverip:'8.8.4.4:27015'};
    service.join(ip);await settle();
    packet(5,1,2,{map:'de_nuke'});packet(6,1,3,{map:'de_nuke'});await settle();
    packet(23,1,10,{player:other});packet(15,9,6,{activity:'spectating'});
    clock+=160000;packet(10,9,5);packet(11,10,6);await settle();
    expect(service.history().history).toHaveLength(0);expect(service.history().active).toBeNull();
  });
  it('preserves crash checkpoint and hides history on unlink or account switch',async()=>{
    owner=null;expect(service.join(ip).armed).toBe(false);owner=id;
    service.join(ip);await settle();packet();packet(5,2,null);
    expect(create().history().history[0]).toMatchObject({reason:'Tracker stopped',headshots:null});
    owner=other;expect(service.history().history).toEqual([]);
    owner=null;expect(service.history().status).toBe('unlinked');
    owner=id;expect(service.history().history[0].reason).toBe('Account changed');
  });
  it('ends a session on timeout using last packet time, not detection delay',async()=>{
    server.level=null;service.join(ip);await settle();packet();clock+=30000;packet(20,12,10);
    clock+=46000;
    const row=service.history().history[0];
    expect(row.ended-row.started).toBe(31000);expect(row.faceit).toBeNull();
    expect(service.history().active).toBeNull();
  });
  it('never rolls a new scoreboard into the previous session',async()=>{
    service.join(ip);await settle();packet();packet(9,8,7);packet(0,0,0);
    expect(service.history().history[0]).toMatchObject({kills:9,reason:'Score reset'});
  });
  it('uses only verified roster IDs for a partial level average',async()=>{
    jest.useFakeTimers({doNotFake:['Date']});
    server.level=null;faceitKey=true;service.join(ip);await settle();
    const roster=[id,other,'76561198000000003',other,'BOT'].map(steamId=>({steamId,team:'CT'}));
    packet(0,0,0,{roster});await jest.advanceTimersByTimeAsync(1500);
    expect(levels).toHaveBeenCalledTimes(3);
    expect(service.history().active).toMatchObject({rated:3,rosterSize:3,faceit:22/3});
  });
  it('rejects a failed Finder join when Steam shows another address on the same map',async()=>{
    steamKey=true;profile={steamid:id,gameid:'730',gameserverip:'8.8.4.4:27015'};
    service.join(ip);await settle();packet();await settle();packet(8,3,4);await settle();
    expect(service.history().active).toBeNull();
    packet(9,3,5,{activity:'menu'});
    expect(service.history().history).toHaveLength(0);
  });
  it('accepts a Finder match when Steam hides the server address',async()=>{
    steamKey=true;profile={steamid:id,gameid:'730'};
    service.join(ip);await settle();packet();await settle();packet(5,2,2);
    expect(service.history().active).toMatchObject({source:'finder',kills:5});
  });
  it('rejects competitive games on a stale Finder hint',async()=>{
    service.join(ip);await settle();packet(3,3,2,{mode:'competitive'});packet(4,3,2,{mode:'competitive'});
    expect(service.history().active).toBeNull();
  });
});
test('public feed adapters use only DM addresses and valid FACEIT levels',()=>{
  const map='de_mirage';
  expect(readServers('PRACC',['dm;multi_pmr','retake'].map(Mode=>({Mode,Game:'cs2',Address:ip,MapName:map})))).toHaveLength(1);
  expect(readServers('WarmupServer',{cards:[{mode:'MultiCFG',ip,map},{mode:'retake',ip,map}]})).toHaveLength(1);
  const DM={f:[{ip:'8.8.8.8',port:27015,map,faceit_avg:8}]};
  const data={data:{modules:{servers:{data:{servers:{2:{DM,RETAKE:DM}}}}}}};
  expect(readServers('CYBERSHOKE',data)).toEqual([{ip,provider:'CYBERSHOKE',map:'mirage',city:'',level:8}]);
});

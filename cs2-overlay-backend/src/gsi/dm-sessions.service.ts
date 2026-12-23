import { BadRequestException, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { BasicSession, matchPlayer } from './dm-basic';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service';
import { LinkedAccountsService } from '../auth/linked-accounts.service';
import { SettingsService } from '../settings/settings.service';
import { SteamClient } from '../players/clients/steam.client';
import { FaceitClient } from '../players/clients/faceit.client';
import { avatarKey, DmProviders, DmServer, mapKey, validAddress } from './dm-providers';
import { GsiState } from './models/gsi-state.model';

const timeout = 45_000; // The generated GSI file heartbeats every 30 seconds.
const count = (n: unknown): number | null =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : null;
type Source = 'steam' | 'finder';
type Candidate = {
  id:string; owner:string; map:string; mode:string; started:number; last:number;
  server?:DmServer; source?:Source; end?:string; samples:number;
  kills:number; deaths:number; assists:number|null; score:number|null; hs:number|null;
  lastHS:number|null; partial:boolean; rounds:number|null;
  levelSum:number; levelCount:number; sampledAt:number; rosterAvg?:number; rated?:number; rosterSize?:number;
  nextSteam:number; nextRoster:number; resolving:boolean; enriching:boolean; lastSave?:number;
};
type Join = {id:string; ip:string; owner:string; at:number; previous?:string; server?:DmServer};

@Injectable()
export class DmSessions implements OnModuleInit, OnModuleDestroy {
  private active?: Candidate;
  private basic?: BasicSession;
  private polling=false;
  private nextBasic=0;
  private generation=0;
  private stoppedIp?:string;
  private lastAddressCheck=0;
  private signal='idle';
  private pending?: Join;
  private timer?: ReturnType<typeof setInterval>;
  private received = 0;
  private status = 'waiting';
  private nextProfile = 0;
  private levelCache = new Map<string,{until:number; level:number|null}>();

  constructor(private db:DatabaseService, private accounts:LinkedAccountsService,
    private settings:SettingsService, private steam:SteamClient, private providers:DmProviders,
    private faceit:FaceitClient) {}

  onModuleInit() {
    this.timer = setInterval(()=>void this.pollBasic().catch(()=>{this.signal='unavailable';}),5000);
    this.timer.unref();
  }
  onModuleDestroy() { clearInterval(this.timer); this.generation++; }
  private owner() { return this.accounts.getPublicView('steam')?.providerUserId; }
  private expire() {
    const now = Date.now();
    if (this.active && now-this.active.last > timeout) this.finish('Signal ended');
    if (this.pending && now-this.pending.at > 150_000) this.pending=undefined;
    if (this.basic && now-this.basic.last>90000) this.finishBasic('Signal ended');
    if (this.basic?.source==='confirmed' && now-this.basic.started>=3*3600000) {
      this.basic.last=this.basic.started+3*3600000;
      this.finishBasic('Timer limit');
    }
    if (this.active || this.pending || this.basic) {
      const owner=this.owner();
      if (this.basic && this.basic.owner!==owner) this.finishBasic('Account changed');
      if (this.active && this.active.owner!==owner) this.finish('Account changed');
      if (this.pending?.owner!==owner) this.pending=undefined;
    }
  }

  // A Finder click alone does not establish that the user actually joined.
  join(ip?:string) {
    this.expire();
    const owner=this.owner();
    if (!owner || !validAddress(ip)) return {armed:false};
    this.nextBasic=0;
    this.stoppedIp=undefined;
    const hint:Join={id:randomUUID(),ip,owner,at:Date.now(),previous:this.active?.id};
    this.pending=hint;
    void this.providers.find(ip,owner).then(server=>{
      if (this.pending!==hint || owner!==this.owner()) return;
      hint.server=server;
      if(server?.provider==='CYBERSHOKE')this.nextBasic=0;
      if (this.active) this.matchHint(this.active);
    }).catch(()=>{});
    return {armed:true};
  }

  private saveBasic(s:BasicSession, reason?:string) {
    if (s.last<=s.started) return;
    this.db.connection.prepare(
      'INSERT INTO dm_sessions(id,owner,started,snapshot) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET snapshot=excluded.snapshot'
    ).run(s.id,s.owner,s.started,JSON.stringify(s.snapshot(reason)));
  }

  private finishBasic(reason:string) {
    if (!this.basic) return;
    this.saveBasic(this.basic,reason);
    this.basic=undefined;
    this.generation++;
  }

  // Independent of the Finder window. Never infer a player from a display name.
  async pollBasic() {
    this.expire();
    const now=Date.now();
    if (this.polling || this.active || now<this.nextBasic || (this.received && now-this.received<=timeout)) return;
    const owner=this.owner();
    if (!owner) { this.signal='idle'; this.stoppedIp=undefined; return; }
    if (this.basic?.manualOnly) {
      this.basic.last=now;
      this.saveBasic(this.basic);
      this.nextBasic=now+15000;
      return;
    }
    const key=this.settings.getSteamApiKey();
    if (!key && !this.basic && this.pending?.server?.provider!=='CYBERSHOKE') { this.signal='no-key'; return; }
    this.polling=true;
    const version=this.generation;
    const valid=()=>version===this.generation && owner===this.owner();
    this.nextBasic=now+(this.basic || this.pending ? 15000 : 45000);
    try {
      const profile=key ? await this.steam.getPlayerSummary(owner).catch(()=>null) : null;
      if (!valid()) return;
      const verified=profile?.steamid===owner;
      const inGame=verified && String(profile.gameid)==='730';
      const ip=inGame && validAddress(profile.gameserverip)?profile.gameserverip:undefined;
      const linked=this.accounts.getPublicView('steam');
      const identity={id:owner,name:verified?profile.personaname??linked?.displayName:linked?.displayName,
        avatar:avatarKey(verified?profile.avatarfull??linked?.avatarUrl:linked?.avatarUrl)};
      if (verified && ip!==this.stoppedIp) this.stoppedIp=undefined;
      if (ip && ip===this.stoppedIp) { this.signal='stopped'; return; }
      if (ip && this.basic && ip!==this.basic.server.ip) {
        this.finishBasic('Server changed'); this.nextBasic=0; return;
      }
      const manual=this.basic?.source==='confirmed';
      // When Steam hides the address, only inspect the server the user chose.
      const hint=this.pending;
      const target=this.basic?.server??hint?.server;
      if (!ip && !manual && target?.provider==='CYBERSHOKE' && (!verified || inGame)) {
        const fresh=await this.providers.find(target.ip,owner);
        if(!valid() || hint!==this.pending)return;
        if(fresh && fresh.map!==target.map){
          if(this.basic)this.finishBasic('Map changed');
          else if(hint)hint.server=fresh;
          return;
        }
        const rows=await this.providers.scoreboard(target).catch(()=>null);
        if(!valid() || hint!==this.pending || !rows)return;
        const match=matchPlayer(rows,identity);
        if(!match){
          if(this.basic){
            if(Date.now()-this.basic.last>=30000)this.finishBasic('Left scoreboard');
          }
          return;
        }
        if(!this.basic){
          if(!hint || Date.now()-hint.at>150000 || match.seconds>(Date.now()-hint.at)/1000+25)return;
          this.basic=new BasicSession(owner,target,'roster');
          this.pending=undefined;
        }
        const b=this.basic;
        b.source='roster';
        b.observe(fresh??{...target,level:null});
        b.updateBoard(rows,identity);
        this.saveBasic(b);
        return;
      }
      if (!ip && !manual) {
        this.signal=!verified?'unavailable':inGame?'hidden':'idle';
        if (verified && this.basic) this.finishBasic(inGame?'Server no longer visible':'Disconnected');
        return;
      }
      if (manual && verified && profile.gameid && !inGame) { this.finishBasic('Game changed'); return; }
      const server=await this.providers.find(ip || this.basic!.server.ip, owner);
      if (!valid()) return;
      if (!server) { this.signal='unknown'; return; }
      if (this.basic && this.basic.server.map!==server.map) {
        this.finishBasic('Map changed'); this.nextBasic=0; return;
      }
      const b=this.basic??=new BasicSession(owner,server,'steam');
      this.nextBasic=Date.now()+15000;
      if (ip) b.source='steam';
      b.observe(server);
      if (this.pending?.ip===server.ip) this.pending=undefined;
      this.signal='recording';
      this.saveBasic(b);
      if (server.provider==='CYBERSHOKE') {
        const rows=await this.providers.scoreboard(server).catch(()=>null);
        if (!valid() || this.basic!==b || !rows) return;
        b.updateBoard(rows,identity);
        this.saveBasic(b);
      }
    } finally { this.polling=false; }
  }

  control(input:{id?:string; action?:string; name?:string; at?:number; kills?:number; deaths?:number; headshots?:number|null}) {
    this.expire();
    const owner=this.owner(), b=this.basic, hint=this.pending;
    if (!owner || !input || typeof input.id!=='string') throw new BadRequestException('Link Steam and choose a session.');
    if (input.action==='timer' && (this.active || b)) throw new BadRequestException('Finish the current session first.');
    if (input.action==='timer' && this.received && Date.now()-this.received<=timeout)
      throw new BadRequestException('GSI is active. Check My sessions before starting a timer.');
    if (input.action==='timer' && this.providers.club(owner).some(row=>row.ip===input.id)) {
      this.generation++;
      this.basic=new BasicSession(owner,{ip:input.id,provider:'CYBERSHOKE',city:'',level:null,map:''},'confirmed',true);
      this.pending=undefined;
      this.nextBasic=0;
      this.signal='recording';
    } else if (input.action==='start' && hint?.server && hint.id===input.id && !this.active && !b) {
      this.generation++;
      this.basic=new BasicSession(owner,hint.server,'confirmed');
      this.pending=undefined;
      this.nextBasic=0;
      this.signal='recording';
    } else if (input.action==='stop' && b?.id===input.id) {
      this.stoppedIp=b.server.ip;
      b.last=Date.now();
      this.finishBasic('Stopped manually'); this.signal='stopped';
    } else if (input.action==='identify' && b?.id===input.id && typeof input.name==='string' && typeof input.at==='number') {
      if (!b.select(input.name,input.at)) throw new BadRequestException('Roster changed. Choose your row again.');
      this.saveBasic(b);
    } else if (input.action==='score' && input.id!==b?.id && input.id!==this.active?.id) {
      const row=this.db.connection.prepare('SELECT snapshot FROM dm_sessions WHERE owner=? AND id=?').get(owner,input.id) as {snapshot:string}|undefined;
      const saved=row && JSON.parse(row.snapshot);
      const kills=count(input.kills), deaths=count(input.deaths), headshots=count(input.headshots);
      if (saved?.tracking!=='basic' || kills===null || deaths===null || kills>99999 || deaths>99999 ||
          (input.headshots!=null && (headshots===null || headshots>kills)))
        throw new BadRequestException('Check your kills, deaths and headshots.');
      Object.assign(saved,{kills,deaths,headshots,statsSource:'manual',scoreAt:null,scoreSeconds:null,partial:true});
      this.db.connection.prepare('UPDATE dm_sessions SET snapshot=? WHERE owner=? AND id=?').run(JSON.stringify(saved),owner,input.id);
    } else throw new BadRequestException('This session has changed. Refresh and try again.');
    return this.history();
  }

  private matchHint(s:Candidate) {
    const hint=this.pending;
    if (!hint?.server || s.server || s.resolving || s.owner!==hint.owner || hint.previous===s.id ||
      hint.server.map!==mapKey(s.map) || Date.now()-hint.at>150_000 ||
      s.started<hint.at-3000 || /competitive|premier|wingman|retake/i.test(s.mode)) return;
    this.bind(s,hint.server,'finder');
  }

  private checkPublic(ip?:string):asserts ip is string {
    if (!validAddress(ip)) throw new BadRequestException('Enter a public IPv4 address with port.');
    const [a,b]=ip.split(':')[0].split('.').map(Number);
    if (!a || a===10 || a===127 || a>=224 || (a===192 && b===168) || (a===172 && b>=16 && b<=31) ||
        (a===169 && b===254) || (a===100 && b>=64 && b<=127)) throw new BadRequestException('Only public server addresses are supported.');
  }

  // Only prefill the local form. Contact CYBERSHOKE after explicit confirmation.
  async currentServer() {
    const owner=this.owner();
    if (!owner || !this.settings.getSteamApiKey()) throw new BadRequestException('Link Steam and set a Steam Web API key first.');
    if (Date.now()-this.lastAddressCheck<15000) throw new BadRequestException('Wait 15 seconds before checking again.');
    this.lastAddressCheck=Date.now();
    const profile=await this.steam.getPlayerSummary(owner).catch(()=>null);
    if (owner!==this.owner() || profile?.steamid!==owner || String(profile.gameid)!=='730' || !profile.gameserverip)
      throw new BadRequestException('Steam did not show a CS2 address. Paste the address from CYBERSHOKE.');
    this.checkPublic(profile.gameserverip);
    return {ip:profile.gameserverip as string};
  }

  club(input:{ip?:string;tier?:string}) {
    const owner=this.owner(),ip=input?.ip,tier=input?.tier;
    if (!owner) throw new BadRequestException('Link Steam to save servers.');
    this.checkPublic(ip);
    if (tier==='remove') this.db.connection.prepare('DELETE FROM dm_club WHERE owner=? AND ip=?').run(owner,ip);
    else {
      if (tier!=='PRO' && tier!=='Private') throw new BadRequestException('Choose a server type.');
      const entries=this.providers.club(owner);
      if (entries.length>=12 && !entries.some(entry=>entry.ip===ip)) throw new BadRequestException('Remove a saved address first (12 maximum).');
      this.db.connection.prepare('INSERT INTO dm_club(owner,ip,tier) VALUES(?,?,?) ON CONFLICT(owner,ip) DO UPDATE SET tier=excluded.tier').run(owner,ip,tier);
    }
    return this.history();
  }

  private bind(s:Candidate, server:DmServer, source:Source) {
    if (s!==this.active || this.owner()!==s.owner) return;
    s.server=server;
    if (s.source!=='steam') s.source=source;
    if (this.pending?.ip===server.ip) this.pending=undefined;
    if (server.level!=null && (!s.levelCount || Date.now()-s.sampledAt>=50_000)) {
      s.levelSum+=server.level;
      s.levelCount++;
      s.sampledAt=Date.now();
    }
    this.save(s);
  }

  // When GSI is active it owns the scoreboard and Steam checks.
  private async resolve(s:Candidate) {
    const now=Date.now();
    if (s.resolving || now<s.nextSteam) return;
    s.nextSteam=now+(s.server ? 30_000 : 18_000);
    s.resolving=true;
    try {
      let ip:string|undefined;
      if (this.settings.getSteamApiKey() && now>=this.nextProfile) {
        this.nextProfile=now+15_000;
        const profile=await this.steam.getPlayerSummary(s.owner).catch(()=>null);
        if (s!==this.active || this.owner()!==s.owner) return;
        if (profile?.steamid===s.owner && String(profile.gameid)==='730' && validAddress(profile.gameserverip)) {
          ip=profile.gameserverip;
        }
      }
      // Discard a failed join hint before it can assign a different server's counters.
      if (ip && this.pending && this.pending.previous!==s.id && this.pending.ip!==ip)
        this.pending=undefined;
      if (ip && s.server && s.server.ip!==ip) {
        this.finish('Server changed');
        return;
      }
      const hint=this.pending;
      const address=ip || s.server?.ip || (hint?.previous!==s.id ? hint?.ip : undefined);
      if (!address) return;
      const server=await this.providers.find(address,s.owner);
      if (s!==this.active || !server || mapKey(s.map)!==server.map) return;
      if (!ip && !s.server) {
        if (hint && hint===this.pending) hint.server=server;
        return;
      }
      this.bind(s,server,ip?'steam':'finder');
    } finally {
      s.resolving=false;
      if (s===this.active) this.matchHint(s);
    }
  }

  // One bounded, ID-only roster sample when the server does not publish an average.
  private async enrich(s:Candidate, state:GsiState) {
    if (!s.server || s.levelCount || s.enriching || s.nextRoster>Date.now() ||
        !this.settings.getFaceitApiKey()) return;
    const ids=[...new Set(state.roster.filter(p=>p.team && /^765611\d{11}$/.test(p.steamId)).map(p=>p.steamId))];
    if (ids.length<3 || !ids.includes(s.owner)) return;
    s.nextRoster=Date.now()+180_000;
    s.enriching=true;
    try {
      const levels:number[]=[];
      for (const id of ids.slice(0,32)) {
        if (s!==this.active || this.owner()!==s.owner || s.levelCount) return;
        let item=this.levelCache.get(id);
        if (!item || item.until<Date.now()) {
          const player=await this.faceit.getPlayerBySteamId(id);
          const n=count(player?.games?.cs2?.skill_level);
          const level=player?.games?.cs2?.game_player_id===id && n && n<=10 ? n : null;
          if (this.levelCache.size>=512) this.levelCache.clear();
          item={level,until:Date.now()+1800_000};
          this.levelCache.set(id,item);
          await new Promise(resolve=>setTimeout(resolve,300));
        }
        if (item.level) levels.push(item.level);
      }
      if (s===this.active && levels.length>=2) {
        s.rosterAvg=levels.reduce((a,b)=>a+b,0)/levels.length;
        s.rated=levels.length; s.rosterSize=ids.length;
        this.save(s);
      }
    } finally { s.enriching=false; }
  }

  ingest(state:GsiState, sender:unknown, headshots:unknown, activity:unknown) {
    this.expire();
    this.generation++;
    const now=this.received=Date.now();
    const owner=this.owner(), p=state.localPlayer, m=state.map;
    const wasPractice=!!this.active?.server;
    if (!owner || sender!==owner) {
      this.finishBasic('Account changed');
      this.finish('Account changed');
      this.status=owner?'different-account':'unlinked';
      return false;
    }
    if (!m.name || activity==='menu') {
      this.finishBasic('Disconnected');
      this.finish('Disconnected');
      this.status='ready';
      return wasPractice;
    }
    if (this.basic && (this.basic.server.map!==mapKey(m.name) || /competitive|premier|wingman|retake/i.test(m.mode||'')))
      this.finishBasic('Map changed');
    if (this.active && (this.active.map!==m.name || this.active.mode!==m.mode)) this.finish('Map changed');
    const over=m.phase==='gameover';
    const kills=count(p?.kills), deaths=count(p?.deaths), hs=count(headshots);
    if (!p || p.steamId!==owner || kills==null || deaths==null || !p.team || activity==='spectating') {
      if (over || activity==='spectating') this.finishBasic(over?'Game over':'Spectating');
      if (over) this.finish('Game over');
      this.status='waiting-player';
      return wasPractice;
    }
    let s=this.active;
    if (s && (kills<s.kills || deaths<s.deaths)) {
      this.finish('Score reset');
      s=undefined;
    }
    if (!s) {
      if (over || !m.mode) return wasPractice;
      s=this.active={id:randomUUID(),owner,map:m.name,mode:m.mode,started:now,last:now,
        samples:0,kills,deaths,assists:null,score:null,hs:hs!=null && hs<=kills?hs:null,
        lastHS:hs,partial:kills>0 || deaths>0,rounds:m.round,
        levelSum:0,levelCount:0,sampledAt:0,nextSteam:0,nextRoster:0,resolving:false,enriching:false};
      const b=this.basic;
      if (b) {
        Object.assign(s,{id:b.id,started:b.started,samples:1,server:b.server,source:b.source==='steam'?'steam':'finder',
          sampledAt:b.sampledAt,levelCount:b.levelCount,levelSum:b.levelSum,partial:true});
        this.basic=undefined;
      }
    } else {
      if (hs!=null && s.lastHS!=null && s.hs!=null) {
        const reset=hs<s.lastHS || (m.round!=null && s.rounds!=null && m.round>s.rounds);
        const delta=reset?hs:hs-s.lastHS;
        // Don't count unchanged counters twice, or turn missing observations into headshots.
        if (delta<=kills-s.kills && delta+s.hs<=kills) s.hs+=delta;
        else if (delta>0 && hs!==s.lastHS) s.hs=null;
      } else if (kills>s.kills) s.hs=null;
      s.lastHS=hs; s.rounds=m.round;
    }
    s.samples++; s.last=now; s.kills=kills; s.deaths=deaths;
    s.assists=count(p.assists)??s.assists; s.score=count(p.score)??s.score;
    this.status='checking';
    if (!this.settings.getSteamApiKey()) this.matchHint(s);
    if (over) {
      this.finish('Game over');
      return !!s.server;
    }
    if (s.server || this.pending || !/competitive|premier|wingman|retake/i.test(s.mode))
      void this.resolve(s).catch(()=>{});
    if (s.server) {
      this.save(s);
      void this.enrich(s,state).catch(()=>{});
    }
    return !!s.server;
  }

  private finish(reason:string) {
    const s=this.active;
    this.active=undefined;
    this.status='ready';
    if (!s?.server) return;
    s.end=reason;
    this.save(s);
  }

  private snapshot(s:Candidate) {
    return {id:s.id,started:s.started,ended:s.last,reason:s.end||'Tracker stopped',
      map:s.map,provider:s.server!.provider,city:s.server!.city,source:s.source,partial:s.partial,tracking:'gsi',statsSource:'gsi',
      kills:s.kills,deaths:s.deaths,assists:s.assists,score:s.score,headshots:s.hs,
      faceit:s.levelCount?s.levelSum/s.levelCount:s.rosterAvg??null,
      samples:s.levelCount,rated:s.rated,rosterSize:s.rosterSize};
  }

  private save(s:Candidate) {
    // Avoid synchronous writes for every GSI health/money packet. Always flush on end.
    if (!s.server || s.samples<2 || s.last<=s.started) return;
    if (!s.end && s.lastSave && s.last-s.lastSave<3000) return;
    this.db.connection.prepare(
      'INSERT INTO dm_sessions(id,owner,started,snapshot) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET snapshot=excluded.snapshot'
    ).run(s.id,s.owner,s.started,JSON.stringify(this.snapshot(s)));
    s.lastSave=s.last;
  }

  history() {
    this.expire();
    const owner=this.owner();
    if (!owner) return {status:'unlinked',history:[]};
    const s=this.active;
    const active=s?.server ? this.snapshot(s) : this.basic?.snapshot()??null;
    const rows=this.db.connection.prepare('SELECT snapshot FROM dm_sessions WHERE owner=? AND id<>? ORDER BY started DESC LIMIT 100')
      .all(owner,active?.id || '') as {snapshot:string}[];
    const status=active?'tracking':this.pending?'joining':Date.now()-this.received>timeout?'waiting':this.status;
    const hint=this.pending;
    return {status, steamId:owner, steamKey:!!this.settings.getSteamApiKey(),active,signal:this.signal,club:this.providers.club(owner),
      choices:this.basic?.choices(), pending:hint?.server && !this.active && !this.basic ?
        {id:hint.id,map:hint.server.map,provider:hint.server.provider}:undefined,
      history:rows.map(r=>JSON.parse(r.snapshot))};
  }
}

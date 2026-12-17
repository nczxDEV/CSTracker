import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service';
import { LinkedAccountsService } from '../auth/linked-accounts.service';
import { SettingsService } from '../settings/settings.service';
import { SteamClient } from '../players/clients/steam.client';
import { FaceitClient } from '../players/clients/faceit.client';
import { DmProviders, DmServer, mapKey, validAddress } from './dm-providers';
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
type Join = {ip:string; owner:string; at:number; previous?:string; server?:DmServer};

@Injectable()
export class DmSessions implements OnModuleInit, OnModuleDestroy {
  private active?: Candidate;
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
    this.timer = setInterval(()=>this.expire(),5000);
    this.timer.unref();
  }
  onModuleDestroy() { clearInterval(this.timer); }
  private owner() { return this.accounts.getPublicView('steam')?.providerUserId; }
  private expire() {
    const now = Date.now();
    if (this.active && now-this.active.last > timeout) this.finish('Signal ended');
    if (this.pending && now-this.pending.at > 150_000) this.pending=undefined;
    if (this.active || this.pending) {
      const owner=this.owner();
      if (this.active && this.active.owner!==owner) this.finish('Account changed');
      if (this.pending?.owner!==owner) this.pending=undefined;
    }
  }

  // A Finder request is only a short-lived hint. No rows until the local game supplies stats.
  join(ip?:string) {
    this.expire();
    const owner=this.owner();
    if (!owner || !validAddress(ip)) return {armed:false};
    const hint:Join={ip,owner,at:Date.now(),previous:this.active?.id};
    this.pending=hint;
    void this.providers.find(ip).then(server=>{
      if (this.pending!==hint || owner!==this.owner()) return;
      hint.server=server;
      if (this.active) this.matchHint(this.active);
    }).catch(()=>{});
    return {armed:true};
  }

  private matchHint(s:Candidate) {
    const hint=this.pending;
    if (!hint?.server || s.server || s.resolving || s.owner!==hint.owner || hint.previous===s.id ||
      hint.server.map!==mapKey(s.map) || Date.now()-hint.at>150_000 ||
      s.started<hint.at-3000 || /competitive|premier|wingman|retake/i.test(s.mode)) return;
    this.bind(s,hint.server,'finder');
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

  // Independent of the Finder window. Check Steam only while local CS2 packets arrive.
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
      const server=await this.providers.find(address);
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
    const now=this.received=Date.now();
    const owner=this.owner(), p=state.localPlayer, m=state.map;
    const wasPractice=!!this.active?.server;
    if (!owner || sender!==owner) {
      this.finish('Account changed');
      this.status=owner?'different-account':'unlinked';
      return false;
    }
    if (!m.name || activity==='menu') {
      this.finish('Disconnected');
      this.status='ready';
      return wasPractice;
    }
    if (this.active && (this.active.map!==m.name || this.active.mode!==m.mode)) this.finish('Map changed');
    const over=m.phase==='gameover';
    const kills=count(p?.kills), deaths=count(p?.deaths), hs=count(headshots);
    if (!p || p.steamId!==owner || kills==null || deaths==null || !p.team || activity==='spectating') {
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
      map:s.map,provider:s.server!.provider,city:s.server!.city,source:s.source,partial:s.partial,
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
    const active=s?.server ? this.snapshot(s) : null;
    const rows=this.db.connection.prepare('SELECT snapshot FROM dm_sessions WHERE owner=? AND id<>? ORDER BY started DESC LIMIT 100')
      .all(owner,active?.id || '') as {snapshot:string}[];
    const status=active?'tracking':this.pending?'joining':Date.now()-this.received>timeout?'waiting':this.status;
    return {status, steamKey:!!this.settings.getSteamApiKey(),active,history:rows.map(r=>JSON.parse(r.snapshot))};
  }
}

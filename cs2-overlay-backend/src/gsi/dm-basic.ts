import { randomUUID } from 'node:crypto';
import { BoardRow, DmServer } from './dm-providers';

type Score = { kills:number; deaths:number; headshots:number|null };
export type BasicSource = 'steam' | 'confirmed' | 'roster';
export type Identity = {id:string;name?:string|null;avatar?:string};
export function matchPlayer(rows:BoardRow[], identity:Identity) {
  const exact=rows.filter(r=>r.steamId===identity.id);
  if(exact.length)return exact.length===1?exact[0]:undefined;
  if(!identity.name || !identity.avatar)return;
  const candidates=rows.filter(r=>!r.steamId && r.avatar===identity.avatar && r.name.trim()===identity.name!.trim());
  return candidates.length===1?candidates[0]:undefined;
}

function continuous(previous:BoardRow, next:BoardRow, elapsedMs:number) {
  const delta=next.seconds-previous.seconds;
  return next.kills>=previous.kills && next.deaths>=previous.deaths &&
    delta>=0 && Math.abs(delta-elapsedMs/1000)<=25;
}

// Live-only data such as addresses and roster names never go into the snapshot.
export class BasicSession {
  readonly id = randomUUID();
  readonly started = Date.now();
  last = this.started;
  levelSum = 0;
  levelCount = 0;
  sampledAt = 0;
  private selected?: BoardRow;
  private board: BoardRow[] = [];
  private boardAt = 0;
  private previousBoard?: { at:number; rows:BoardRow[] };
  private score?: Score;
  private scoreAt?: number;
  private scoreSeconds?: number;
  private lost = false;
  private method?:'id'|'profile'|'manual';

  constructor(readonly owner:string, public server:DmServer, public source:BasicSource, readonly manualOnly=false) {
    this.observe(server);
  }

  observe(server:DmServer) {
    this.last = Date.now();
    this.server = server;
    if (server.level != null && (!this.levelCount || this.last-this.sampledAt >= 50000)) {
      this.levelSum += server.level;
      this.levelCount++;
      this.sampledAt = this.last;
    }
  }

  updateBoard(rows:BoardRow[],identity?:Identity) {
    const at = Date.now();
    const previous = this.selected;
    this.previousBoard = {at:this.boardAt,rows:this.board};
    this.board = rows;
    this.boardAt = at;
    const auto=identity && matchPlayer(rows,identity);
    if (!previous) {
      if(auto && !this.lost)this.select(auto.name,at,true);
      return;
    }
    const next = rows.find(row=>row.name === previous.name);
    // A nickname is not a permanent ID. Never follow it across a disconnect/reset.
    if (!next || (this.method!=='manual' && next!==auto) || !continuous(previous,next,at-this.scoreAt!)) {
      this.selected = undefined;
      this.lost = true;
      return;
    }
    this.select(next.name,at,this.method!=='manual');
  }

  select(name:string, at:number, automatic=false) {
    const row = this.board.find(p=>p.name===name);
    if (!row || Date.now()-at>45000) return false;
    // The Finder refreshes independently. Accept a click from the preceding
    // snapshot only when the exact, unique row is continuous across the refresh.
    if (at!==this.boardAt) {
      const before=this.previousBoard;
      const prev=before?.at===at && before.rows.find(p=>p.name===name);
      if (!prev || !continuous(prev,row,this.boardAt-at)) return false;
    }
    this.selected = row;
    this.method=automatic?(row.steamId?'id':'profile'):'manual';
    this.lost = false;
    this.score = {kills:row.kills,deaths:row.deaths,headshots:row.hs};
    this.scoreAt = this.boardAt;
    this.scoreSeconds = row.seconds;
    return true;
  }

  choices() {
    return { at:this.boardAt, names:Date.now()-this.boardAt<=45000 ? this.board.map(p=>p.name) : [],
      selected:this.selected?.name, method:this.method, lost:this.lost };
  }

  snapshot(reason = 'Tracker stopped') {
    return {id:this.id,started:this.started,ended:this.last,reason,
      map:this.manualOnly?'unknown':'de_'+this.server.map,provider:this.server.provider,city:this.server.city,
      manualOnly:this.manualOnly,matchMethod:this.method,
      source:this.source,tracking:'basic',statsSource:this.score?'provider':null,
      kills:this.score?.kills??null,deaths:this.score?.deaths??null,headshots:this.score?.headshots??null,
      assists:null,score:null,scoreAt:this.scoreAt,scoreSeconds:this.scoreSeconds,
      partial:!!this.score,faceit:this.levelCount?this.levelSum/this.levelCount:null,samples:this.levelCount};
  }
}

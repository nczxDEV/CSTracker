import { Injectable } from '@nestjs/common';
import axios from 'axios';
import { DatabaseService } from '../database/database.service';

export type DmServer = {
  ip: string;
  provider: 'CYBERSHOKE' | 'PRACC' | 'WarmupServer';
  map: string;
  city: string;
  level: number | null;
};

export const mapKey = (name: unknown): string => typeof name === 'string'
  ? name.toLowerCase().split('/').pop()!.replace(/^de_/, '').replace(/_fps$/, '').trim() : '';

export function validAddress(ip: unknown): ip is string {
  if (typeof ip !== 'string' || !/^\d{1,3}(?:\.\d{1,3}){3}:\d{1,5}$/.test(ip)) return false;
  const [host,port] = ip.split(':');
  return +port > 0 && +port <= 65535 && host.split('.').every(n => +n <= 255);
}

const feeds = {
  CYBERSHOKE: 'https://cybershoke.net/api/api/v2/main/data',
  WarmupServer: 'https://warmupserver.net/api/servercards/query.php',
  PRACC: 'https://pracc.com/api/csgo/deathmatch/servers'
};

// Reduce public catalogs to server metadata. Never store player names or connect to a supplied address.
export function readServers(provider: DmServer['provider'], data: any): DmServer[] {
  const rows: DmServer[] = [];
  function add(ip: unknown, map: unknown, city: unknown, level?: unknown) {
    if (!validAddress(ip) || !mapKey(map)) return;
    rows.push({ip,provider,map:mapKey(map),city:typeof city === 'string' ? city.slice(0,60) : '',
      level:typeof level === 'number' && level >= 1 && level <= 10 ? level : null});
  }
  if (provider === 'PRACC' && Array.isArray(data)) {
    for (const s of data) if (s?.Game === 'cs2' && /^dm;/.test(s.Mode)) add(s.Address,s.MapName,s.Region);
  } else if (provider === 'WarmupServer' && Array.isArray(data?.cards)) {
    for (const s of data.cards) {
      if (/^(aim-dm|headshot only|multicfg|nosound|pistols only|rifles only|dm|deathmatch)$/i.test(s?.mode))
        add(s.ip,s.map,s.city);
    }
  } else if (provider === 'CYBERSHOKE') {
    const modules = data?.data?.modules;
    const modes = modules?.servers?.data?.servers?.['2'];
    for (const key of ['DM','MULTICFGDM','PISTOLDM','HSDM','AWPDM','AIMDM','PRODM','DMPRO','PRIVATEDM','DMPRIVATE']) {
      for (const group of Object.values(modes?.[key] || {})) {
        if (!Array.isArray(group)) continue;
        for (const s of group) {
          if (!s) continue;
          const cities = modules?.servers_locations?.data;
          const city = Array.isArray(cities) && cities.find(c=>c?.location === s.location)?.city;
          add(s.ip+':'+s.port,s.map,city || s.location,s.faceit_avg);
        }
      }
    }
  }
  return rows;
}

@Injectable()
export class DmProviders {
  constructor(private db:DatabaseService) {}
  private cache = new Map<string,DmServer>();
  private until = 0;
  private pending?: Promise<void>;

  async scoreboard(server:DmServer) {
    if (server.provider !== 'CYBERSHOKE' || !validAddress(server.ip)) return [];
    const data=await this.details(server.ip);
    return data ? readScoreboard(server,data) : null;
  }
  private lastDetail?:{ip:string;at:number;request:Promise<any>};
  private details(address:string) {
    if (this.lastDetail?.ip===address && Date.now()-this.lastDetail.at<10000) return this.lastDetail.request;
    const [ip,port] = address.split(':');
    const request=axios.post('https://cybershoke.net/api/servers/data',
      {ip,port:Number(port)}, {timeout:5000, maxContentLength:512*1024, maxRedirects:0, signal:AbortSignal.timeout(6000)})
      .then(response=>response.data).catch(()=>null);
    this.lastDetail={ip:address,at:Date.now(),request};
    return request;
  }
  club(owner:string) {
    return this.db.connection.prepare('SELECT ip,tier FROM dm_club WHERE owner=?').all(owner) as {ip:string;tier:string}[];
  }
  async find(ip:string, owner:string):Promise<DmServer|undefined> {
    if (!validAddress(ip)) return;
    if (Date.now() >= this.until) {
      this.pending ??= this.refresh().finally(()=>{ this.pending=undefined; });
      await this.pending;
    }
    const found=this.cache.get(ip);
    if (found || !this.club(owner).some(entry=>entry.ip===ip)) return found;
    const data=await this.details(ip);
    const server=data?.data?.server;
    if (!server || server.ip+':'+server.port!==ip || !isCyberDm(server.mode) || !mapKey(server.map)) return;
    const levels=(Array.isArray(data.data.players?.list)?data.data.players.list:[])
      .map((row:any)=>row?.faceit_level).filter((n:any)=>Number.isInteger(n)&&n>=1&&n<=10);
    return {ip,provider:'CYBERSHOKE',city:'',map:mapKey(server.map),
      level:levels.length>=2?levels.reduce((a:number,b:number)=>a+b,0)/levels.length:null};
  }

  private async refresh() {
    const entries = await Promise.all((Object.keys(feeds) as DmServer['provider'][]).map(async provider=>{
      try {
        const {data} = await axios.get(feeds[provider],{
          timeout:6500, maxRedirects:0, maxContentLength:12*1024*1024,
          responseType:'json', signal:AbortSignal.timeout(8000)
        });
        return readServers(provider,data);
      } catch { return []; }
    }));
    this.cache = new Map(entries.flat().map(s=>[s.ip,s]));
    this.until = Date.now()+45_000;
  }
}

export function isCyberDm(mode:unknown) {
  return typeof mode==='string' && /^(DM|MULTICFGDM|PISTOLDM|HSDM|AWPDM|AIMDM|PRODM|DMPRO|PRIVATEDM|DMPRIVATE)$/i.test(mode);
}

// Only keep names long enough to let the player identify their own row.
export type BoardRow = { name:string; kills:number; deaths:number; hs:number|null; seconds:number; avatar?:string; steamId?:string };
export function avatarKey(url:unknown) {
  if(typeof url!=='string') return;
  const hash=/^https:\/\/avatars(?:\.[a-z]+)?\.(?:steamstatic\.com|steamcommunity\.com)\/([a-f0-9]{40})(?:_full|_medium)?\.jpg(?:\?.*)?$/i.exec(url)?.[1]?.toLowerCase();
  if(hash && hash!=='fef49e7fa7e1997310d705b2a6158ff8dc1cdfeb' && !/^0+$/.test(hash))return hash;
}
export function readScoreboard(server:DmServer, data:any):BoardRow[] {
  const info=data?.data?.server, rows=data?.data?.players?.list;
  if (!info || info.ip+':'+info.port !== server.ip || mapKey(info.map)!==server.map || !Array.isArray(rows)) return [];
  const integer=(n:unknown)=>typeof n==='number' && Number.isSafeInteger(n) && n>=0;
  const result:BoardRow[]=[];
  for (const p of rows.slice(0,128)) {
    if (typeof p?.name!=='string' || !p.name.trim() || p.name.length>128 ||
        !integer(p.kills) || !integer(p.deaths) || !integer(p.time)) continue;
    const id=p.steamid64??p.steamid??p.steam_id;
    result.push({name:p.name,kills:p.kills,deaths:p.deaths,seconds:p.time,avatar:avatarKey(p.avatar),
      steamId:typeof id==='string' && /^765611\d{11}$/.test(id)?id:undefined,
      hs:integer(p.headshots)&&p.headshots<=p.kills?p.headshots:null});
  }
  return result.filter(p=>rows.filter(r=>r?.name===p.name).length===1);
}

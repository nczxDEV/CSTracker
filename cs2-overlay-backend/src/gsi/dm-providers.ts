import { Injectable } from '@nestjs/common';
import axios from 'axios';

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
    for (const key of ['DM','MULTICFGDM','PISTOLDM','HSDM','AWPDM','AIMDM']) {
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
  private cache = new Map<string,DmServer>();
  private until = 0;
  private pending?: Promise<void>;
  async find(ip:string):Promise<DmServer|undefined> {
    if (!validAddress(ip)) return;
    if (Date.now() >= this.until) {
      this.pending ??= this.refresh().finally(()=>{ this.pending=undefined; });
      await this.pending;
    }
    return this.cache.get(ip);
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

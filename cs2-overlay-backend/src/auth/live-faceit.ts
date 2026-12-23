import { FaceitClient } from '../players/clients/faceit.client';

export type LiveResult = {
  status: 'unlinked' | 'missing-key' | 'unavailable' | 'waiting' | 'live';
  playerId?: string;
  matchId?: string;
};

// History is only a discovery hint. Confirm status and membership independently.
export async function findLiveMatch(client: FaceitClient, playerId: string): Promise<LiveResult> {
  const history = await client.getPlayerHistory(playerId, 5);
  if (!Array.isArray(history?.items)) return {status:'unavailable'};
  const now = Date.now()/1000;
  const candidate = history.items.find((row: any) =>
    /^1-[a-f0-9-]{36}$/i.test(row?.match_id) && !Number(row.finished_at) &&
    !row.results?.winner && (!row.started_at || Math.abs(now-Number(row.started_at)) < 14400));
  if (!candidate) return {status:'waiting'};
  const match = await client.getMatchDetails(candidate.match_id);
  if (!match) return {status:'unavailable'};
  if (match.match_id !== candidate.match_id || match.game !== 'cs2' ||
      match.status !== 'ONGOING' || Number(match.finished_at) > 0) return {status:'waiting'};
  const member = ['faction1','faction2'].some(side => {
    const roster = match.teams?.[side]?.roster;
    return Array.isArray(roster) && roster.some(p => p?.player_id === playerId);
  });
  return member ? {status:'live', playerId, matchId:match.match_id} : {status:'waiting'};
}

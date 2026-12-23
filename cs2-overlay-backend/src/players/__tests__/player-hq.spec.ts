import { PlayersController } from '../players.controller';
import { PlayersService } from '../players.service';

const id = 'a0b0c0d0-1111-2222-3333-a0b0c0d01111';
function setup() {
  const client = {
    getPlayerById: jest.fn().mockResolvedValue({player_id:id, games:{cs2:{faceit_elo:1925,skill_level:9}}}),
    getPlayerHistory: jest.fn().mockResolvedValue({items:[{
      match_id:'abc', results:{winner:'faction2'}, teams:{
        faction1:{players:[{player_id:'enemy', nickname:'away'}]},
        faction2:{players:[{player_id:id, nickname:'self'}, {player_id:'mate',nickname:'duo'},
          {player_id:'mate',nickname:'duo'}, null, {nickname:'no id'}]},
      }
    }]}),
    getRecentMatchStats: jest.fn().mockResolvedValue({items:[
      {stats:{'Match Id':'different', Kills:'1'}}, {stats:{'Match Id':'abc', Kills:'20',ADR:'80.2', Map:'de_nuke'}}
    ]})
  };
  const elo = {record:jest.fn(), history:jest.fn().mockReturnValue([{elo:1925}])};
  const service = new PlayersService(client as any, ...Array(6).fill(null) as [any,any,any,any,any,any]);
  return {client, elo, api:new PlayersController(service, elo as any)};
}

describe('Player HQ data', () => {
  it('reuses the verified profile and joins one stats page by exact match ID', async () => {
    const {client, elo, api} = setup();
    const result = await api.playerHQ(id);
    expect(client.getPlayerById).toHaveBeenCalledTimes(1);
    expect(client.getPlayerHistory).toHaveBeenCalledWith(id,100);
    expect(client.getRecentMatchStats).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({playerId:id, elo:1925, level:9, history:[{elo:1925}],
      matches:[{kills:20, adr:80.2, result:'W', map:'de_nuke', teammateProfiles:[{id:'mate',name:'duo'}]}]});
    expect(elo.record).toHaveBeenCalledWith(id,1925);
    await api.faceitMatchHistory(id);
    expect(client.getPlayerHistory).toHaveBeenLastCalledWith(id,20);
  });
  it('rejects mismatched identities and unavailable history without recording a snapshot', async () => {
    const {client, elo, api} = setup();
    client.getPlayerById.mockResolvedValueOnce({player_id:'other'});
    await expect(api.playerHQ(id)).rejects.toThrow('verified');
    expect(client.getPlayerHistory).not.toHaveBeenCalled();
    client.getPlayerHistory.mockResolvedValueOnce(null);
    await expect(api.playerHQ(id)).rejects.toThrow('unavailable');
    expect(elo.record).not.toHaveBeenCalled();
  });
  it('preserves unknown stats and results instead of interpreting them as a loss', async () => {
    const {client, api} = setup();
    client.getPlayerHistory.mockResolvedValueOnce({items:[{match_id:'abc',results:{winner:'draw'},
      teams:{a:{players:[{player_id:id}]},b:{players:[]}}}]});
    client.getRecentMatchStats.mockResolvedValueOnce(null);
    expect((await api.playerHQ(id)).matches[0]).toMatchObject({result:null, kills:null, adr:null});
  });
});

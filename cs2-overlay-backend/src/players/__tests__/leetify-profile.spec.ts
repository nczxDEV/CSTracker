import { of } from 'rxjs';
import { LeetifyClient } from '../clients/leetify.client';

function client(data: object, key = 'fixture') {
  const get = jest.fn(() => of({ data }));
  const service = new LeetifyClient({ get } as any, {
    getLeetifyApiKey: () => key,
    getLeetifyApiBaseUrl: () => 'https://example.invalid',
  } as any);
  return { service, get };
}

it('reads v3 ranks and distinguishes percentages from ratios and missing values', async () => {
  const { service } = client({
    steam64_id: '123', ranks: { leetify: 2.12 }, winrate: 0.52,
    rating: { aim: 0, clutch: -0.003 },
    stats: { spray_accuracy: 0.9, trade_kills_success_percentage: 43.1, preaim: '', reaction_time_ms: 410 },
    recent_matches: [{ map_name: 'de_nuke', outcome: 'win', leetify_rating: 0 }],
  });
  expect(await service.getFullProfile('123')).toMatchObject({
    rating: { overall: 2.12, aim: 0, clutch: -0.003, utility: null },
    stats: { sprayAccuracy: 0.9, trades: 43.1, preaimDegrees: null, reactionTimeMs: 410 },
    winratePercent: 52, recentMatches: [{ mapName: 'de_nuke', outcome: 'win', leetifyRating: 0 }],
  });
});

it('does not request without a key or return a private or different Steam profile', async () => {
  const { service, get } = client({}, '');
  expect(await service.getFullProfile('123')).toBeNull();
  expect(get).not.toHaveBeenCalled();
  for (const data of [{}, {steam64_id:'456'}, {steam64_id:'123',privacy_mode:'private'}]) {
    expect(await client(data).service.getFullProfile('123')).toBeNull();
  }
});

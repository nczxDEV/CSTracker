const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { search, matchRows, toggleSize } = require('../src/launcher-extras.js');

const snapshot = {
  profiles: { me: { records: [
    { identifier: 'ME', map: 'de_ancient', externalId: 'match-123', score: '13:9', label: 'team_Blue', teammates: ['xadez'] },
    { identifier: 'other', externalId: 'not-mine' }
  ] } }
};

test('search resolves active account, map, score, teammate, demo and explicit player lookups', () => {
  const rows = [
    { kind: 'Page', title: 'Demo Analyzer' },
    { kind: 'Demo', title: 'scrim.dem', info: 'de_ancient', keywords: 'xadez' },
    ...matchRows(snapshot, 'ME')
  ];
  assert.equal(rows.length, 3);
  assert.deepEqual(matchRows(snapshot, ''), []);
  assert.deepEqual(matchRows(snapshot, 'other'), []);
  assert.deepEqual(search(rows, ''), [rows[0]]);
  assert.equal(search(rows, 'ANCIENT Xadez demo')[0], rows[1]);
  assert.equal(search(rows, '13:9 ancient')[0].matchId, 'match-123');
  assert.equal(search(rows, 'match-123')[0].identifier, 'ME');
  assert.equal(search(rows, 'drunk-noinfo')[0].player, 'drunk-noinfo');
  assert.equal(search(rows, 'steam:76561198000000000')[0].kind, 'Player');
  assert.equal(search(rows, '<img >').length, 0);
  const history = [...Array(100).fill(rows[2]), rows[1]];
  assert.ok(search(history, 'ancient').includes(rows[1]));
});

test('compact mode keeps logical restore dimensions, preserves maximization and recovers on failure', async () => {
  const calls = [];
  let maximized = true;
  const win = {
    isMaximized: async () => maximized,
    unmaximize: async () => { maximized = false; calls.push('restore'); },
    maximize: async () => { maximized = true; calls.push('maximize'); },
    scaleFactor: async () => 1.5,
    innerSize: async () => ({ toLogical: dpi => ({ width: 1770 / dpi, height: 1290 / dpi }) }),
    setSize: async size => calls.push([size.width, size.height])
  };
  const api = {
    getCurrentWindow: () => win,
    LogicalSize: class { constructor(width, height) { this.width = width; this.height = height; } }
  };
  const original = await toggleSize(api, null);
  assert.equal(await toggleSize(api, original), null);
  assert.deepEqual(calls, ['restore', [540, 680], [1180, 860], 'maximize']);
  win.setSize = async () => { throw Error('permission denied'); };
  await assert.rejects(() => toggleSize(api, null), /permission denied/);
  assert.equal(maximized, true);
});

test('Ctrl+K respects overlays, navigates pages, resolves saved players and forwards exact IDs to native handlers', async () => {
  const nodes = {}, calls = [];
  let keydown, blocked = true;
  class Element {
    constructor(id) {
      this.id = id;
      this.dataset = {};
      this.children = [];
      this.value = '';
      this.classList = { toggle() {} };
    }
    querySelector() { return this; }
    querySelectorAll() { return this.children; }
    getClientRects() { return []; }
    setAttribute() {}
    removeAttribute() {}
    append(node) { this.children.push(node); }
    replaceChildren() { this.children = []; }
    scrollIntoView() {}
    showModal() { this.open = true; }
    close() { this.open = false; }
    click() { calls.push([this.id]); }
  }
  for (const [, id] of fs.readFileSync('src/launcher.html','utf8').matchAll(/id="([^"]+)"/g)) nodes[id] = new Element(id);
  const overview = new Element('overview');
  overview.textContent = 'Overview';
  nodes['launcher-menu-pages'].append(overview);
  const context = {
    document: {
      body: new Element('body'), getElementById: id => nodes[id], querySelector: () => blocked,
      querySelectorAll: () => [], createElement: id => new Element(id),
      addEventListener: (key, fn) => { if (key === 'keydown') keydown = fn; }
    },
    localStorage: { getItem: key => key === 'cstracker-player-hq-v1' ? JSON.stringify(snapshot) : null },
    CSTrackerAccountStatus: { faceit: { providerUserId: 'me' } },
    SavedPlayersClient: { listSavedPlayers: async () => [{ identifier: 'McMacsu' }] },
    __TAURI__: { core: { invoke: async (name, value) => {
      calls.push([name, value]);
      if (name === 'list_past_demos') return [{ fileName: 'ancient.dem', id: 'real-id', players: ['McMacsu'] }];
    } } },
    activateTab: id => calls.push([id]), addEventListener: () => {}
  };
  context.window = context;
  vm.runInNewContext(fs.readFileSync('src/launcher-extras.js', 'utf8'), context);
  const ctrlK = () => keydown({ key: 'k', ctrlKey: true, preventDefault() {} });
  ctrlK();
  assert.ok(!nodes['quick-search'].open);
  blocked = false;
  const query = nodes['quick-query'];
  for (const term of ['overview', 'McMacsu', 'demo McMacsu', 'match ancient']) {
    ctrlK();
    assert.ok(nodes['quick-search'].open);
    query.value = term;
    query.oninput();
    await new Promise(resolve => setImmediate(resolve));
    query.onkeydown({ key: 'Enter', preventDefault() {} });
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(!nodes['quick-search'].open);
  }
  assert.ok(calls.some(([name]) => name === 'overview'));
  assert.equal(nodes['ps-nickname-input'].value, 'McMacsu');
  assert.ok(calls.some(([name, arg]) => name === 'open_player_hq_demo' && arg.id === 'real-id'));
  assert.ok(calls.some(([name, arg]) => name === 'open_match_summary_window' && arg.matchId === 'match-123' && arg.identifier === 'me'));
});

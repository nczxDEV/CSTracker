const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function boot(initial = {}) {
  const handlers = {}, calls = [];
  let saved = initial;
  const canvas = {style:{}}, backdrop = {style:{}};
  const root = {dataset:{}, classList:{toggle:(key,flag) => root[key] = flag},
    style:{setProperty:(key,value) => root.style[key] = value}};
  const document = {documentElement:root, body:{classList:{toggle:(key,flag) => root[key] = flag}},
    querySelector:key=>key.includes('canvas') ? canvas : backdrop,
    addEventListener:(key,fn)=>handlers[key]=fn};
  class SceneBackground {
    static modes = ['sakura', 'galaxy-live'];
    start(opts) { this.running = true; calls.push(['start',opts]); }
    stop() { this.running = false; calls.push(['stop']); }
    updateOptions(opts) { calls.push(['update',opts]); }
  }
  const window = {SceneBackground, localStorage:{getItem:()=>JSON.stringify(saved)},
    addEventListener:(key,fn)=>handlers[key]=fn};
  vm.runInNewContext(fs.readFileSync('src/settings-store.js','utf8'),{document,window,console});
  return {root, calls, canvas, backdrop,
    update(next) { saved={...saved,...next}; handlers.storage({key:'cs2-overlay-settings'}); },
    hide(value) { document.hidden=value; handlers.visibilitychange(); }};
}

test('existing Galaxy profiles use the new renderer and retain their speed', () => {
  const b=boot({backgroundMode:'galaxy',galaxySpeed:1.6});
  assert.equal(b.root.dataset.background,'galaxy-live');
  assert.equal(b.calls[0][1].speed,1.6);
  assert.equal(b.root.dataset.font,'theme');
  b.update({fontStyle:'default',textSize:'large',panelOpacity:.7,uiTheme:'glass'});
  assert.equal(b.root.dataset.font,'default');
  assert.equal(b.root.dataset.textSize,'large');
  assert.equal(b.root.style['--panel-opacity'],.7);
  assert.equal(b.root['theme-glass'],true);
  assert.equal(b.calls.filter(([name])=>name==='start').length,1);
});

test('theme fonts follow the scene and explicit styles persist across scene changes', () => {
  const b=boot();
  assert.equal(b.root.dataset.font,'default');
  assert.equal(b.root.themed,false);
  b.update({backgroundMode:'sakura',sceneMotion:'still',sceneSpeed:0});
  assert.equal(b.root.themed,true);
  assert.equal(b.calls[0][1].speed,0);
  assert.equal(b.calls[0][1].motion,'still');
  b.update({fontStyle:'minimal',backgroundMode:'galaxy-live'});
  assert.equal(b.root.dataset.font,'minimal');
  b.update({backgroundMode:'default'});
  assert.equal(b.root.dataset.font,'minimal');
  assert.equal(b.root.themed,false);
  assert.equal(b.canvas.style.display,'none');
});

test('hidden windows stop drawing and resume only the newest selection', () => {
  const b=boot({backgroundMode:'sakura'});
  b.hide(true);
  b.update({backgroundMode:'galaxy-live'});
  assert.deepEqual(b.calls.map(c=>c[0]),['start','stop']);
  b.hide(false);
  assert.equal(b.calls.at(-1)[1].mode,'galaxy-live');
  b.update({backgroundMode:'solid',solidColor:'#123456'});
  assert.equal(b.backdrop.style.background,'#123456');
  assert.equal(b.calls.at(-1)[0],'stop');
});

test('all windows load the shared renderer and appearance stylesheet', () => {
  for (const page of ['launcher','demo-analyzer','deathmatch','match-summary']) {
    const html = fs.readFileSync('src/'+page+'.html','utf8');
    assert.match(html,/class="app-scene"/);
    assert.match(html,/href="appearance.css"/);
    assert.match(html,/galaxy-bg\.js[\s\S]*settings-store\.js/);
  }
});

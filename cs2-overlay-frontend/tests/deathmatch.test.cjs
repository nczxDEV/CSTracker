const {test}=require('node:test');
const assert=require('node:assert/strict');
const {modeOf}=require('../src/deathmatch-model.js');
const fs=require('node:fs'),vm=require('node:vm');
function bootFinder(count=1,failProbe=false) {
  const elements={}, timers=[], intervals=[], events={}, calls=[];
  class Element {
    constructor(){this.value='';this.children=[];this.checked=false;this.style={setProperty:(k,v)=>this.style[k]=v,getPropertyValue:k=>this.style[k]};this.classList={add(){},toggle(){}};this.handlers={};this.dataset={};}
    append(...nodes){this.children.push(...nodes)}
    replaceChildren(...nodes){this.children=nodes}
    setAttribute(k,v){this[k]=v} contains(){return false} matches(){return false}
    addEventListener(k,f){this.handlers[k]=f}
    showModal(){this.open=true}
    createTHead(){const e=new Element();this.append(e);return e}
    createTBody(){const e=new Element();this.append(e);return e}
    insertRow(){const e=new Element();this.append(e);return e}
  }
  const headers=['server','provider','faceit','players','ping'].map(sort=>{const el=new Element();el.dataset.sort=sort;return el});
  const document={hidden:false,documentElement:new Element(),getElementById:id=>elements[id]??=new Element(),
    createElement:()=>new Element(),createTextNode:t=>t,querySelectorAll:s=>s==='.columns [data-sort]'?headers:[],addEventListener:(k,f)=>events[k]=f};
  let settings={uiTheme:'glass',panelOpacity:.6,backgroundMode:'gradient'};
  const cards=[{ip:'8.8.8.8:27015',provider:'pracc',mode:'Multi-CFG',map:'de_mirage',region:'Europe',lines:['Multi-CFG'],live:{freshness:'fresh',age_seconds:0,server_current_users:8},slots_configured:24}];
  while(cards.length<count)cards.push({...cards[0],ip:'8.8.4.'+cards.length+':27015'});
  document.body=new Element();
  document.body.classList.toggle=(name,on)=>calls.push([name,on]);
  document.querySelector=s=>s.includes('app-scene')?document.getElementById('dm-background'):document.getElementById('dm-backdrop');
  const context={document,console,Option:class extends Element {constructor(t,v){super();this.value=v}},
    localStorage:{getItem:()=>JSON.stringify(settings)},setTimeout:(f,ms)=>{timers.push({f,ms});return timers.length},clearTimeout(){},setInterval:(f,ms)=>intervals.push({f,ms}),
    addEventListener:(k,f)=>events[k]=f,SceneBackground:{modes:[]},
    DeathmatchModel:{modeOf},__TAURI__:{core:{invoke:async(command)=>{calls.push([command]);if(command==='dm_catalog')return{cards};if(command==='dm_probe'&&failProbe)throw Error('No response');if(command==='dm_probe')return{ping:25,players:8,bots:0,slots:24,map:'de_mirage'};if(command==='dm_players')return[{name:'Player'},{name:''}];}}}};
  context.window=context;
  vm.runInNewContext(fs.readFileSync('src/settings-store.js','utf8'),context);
  events.settings=next=>{settings=next;events.storage({key:'cs2-overlay-settings'})};
  vm.runInNewContext(fs.readFileSync('src/deathmatch.js','utf8'),context);
  return {elements,timers,intervals,events,calls,document,cards,headers};
}
async function settle(){for(let i=0;i<20;i++)await Promise.resolve()}
test('header buttons sort both ways, keep unknowns last and sync the sort menu',async()=>{
  const b=bootFinder(3);await settle();
  const [a,c,d]=b.cards;
  a.live={...a.live,server_current_users:0};c.live={...c.live,server_current_users:12};d.live=null;
  a.lines=['#10 DM'];c.lines=['#2 DM'];d.lines=['#1 DM'];
  a.faceit_avg=3;c.faceit_avg=9;d.provider='cybershoke';
  const [server,provider,faceit,players,ping]=b.headers;
  const rows=()=>b.elements.grid.children.map(e=>e.dataset.ip);
  for(const header of [players,faceit]){
    header.handlers.click();assert.deepEqual(rows(),[c.ip,a.ip,d.ip]);
    assert.equal(header.dataset.direction,'descending');
    header.handlers.click();assert.deepEqual(rows(),[a.ip,c.ip,d.ip]);
    assert.equal(header.dataset.direction,'ascending');
    assert.equal(b.elements.sort.value,header.dataset.sort+'-reverse');
  }
  server.handlers.click();assert.deepEqual(rows(),[d.ip,c.ip,a.ip]);
  server.handlers.click();assert.deepEqual(rows(),[a.ip,c.ip,d.ip]);
  provider.handlers.click();assert.equal(rows()[0],d.ip);
  provider.handlers.click();assert.equal(rows()[2],d.ip);
  ping.handlers.click();assert.equal(ping.dataset.direction,'ascending');
  ping.handlers.click();assert.equal(ping.dataset.direction,'descending');
  b.elements.sort.value='best';b.elements.sort.handlers.input();
  assert(b.headers.every(h=>h['aria-pressed']==='false'));
});
test('finder applies Appearance and automatically measures ping, stopping when hidden',async()=>{
  const b=bootFinder();await settle();
  assert.equal(b.elements.grid.children.length,1);
  assert(b.calls.some(c=>c[0]==='theme-glass'&&c[1]));
  assert.match(b.elements['dm-backdrop'].style.background,/linear-gradient/);
  b.timers.find(t=>t.ms===500).f();await settle();
  assert(b.calls.some(c=>c[0]==='dm_probe'));
  assert(!b.elements.measure);
  b.events.settings({uiTheme:'hud',panelOpacity:.3,backgroundMode:'solid'});
  assert(b.calls.some(c=>c[0]==='theme-glass'&&!c[1]));
  assert.equal(b.document.documentElement.style['--panel-opacity'],.3);
  const count=b.calls.length;b.document.hidden=true;
  b.intervals.find(t=>t.ms===30000).f();await settle();assert.equal(b.calls.length,count);
});
test('PRACC roster retains names and explicitly reports missing FACEIT levels',async()=>{
  const b=bootFinder();await settle();
  const tile=b.elements.grid.children[0];
  await tile.children[1].children[1].children[0].onclick();
  assert.equal(b.elements['detail-provider'].textContent,'PRACC');
  const table=b.elements.players.children[0],rows=table.children[1].children;
  assert.equal(rows[0].children[0].textContent,'Player');
  assert.equal(rows[0].children[1].textContent,'Unavailable');
  assert.equal(rows[1].children[0].textContent,'Name unavailable');
});
test('provider categories distinguish rotating CFG from guns and specialist DM',()=>{
  for(const [mode,expected] of [['Multi-CFG','cfg'],['MULTICFGDM','cfg'],['All Weapons','guns'],
    ['DM','guns'],['PISTOLDM','pistol'],['HSDM','hs'],['Headshot only','hs'],['AWPDM','awp'],['AIMDM','aim']]) {
    assert.equal(modeOf({mode}),expected,mode);
  }
  assert.equal(modeOf({lines:['Frankfurt','Rifles']}),'guns');
  assert.equal(modeOf({mode:'Experimental'}),'unknown');
  assert.equal(modeOf({mode:'Multi-CFG',lines:['Pistol phase']}),'cfg');
});

test('automatic ping continues beyond the first batch and terminates failed queries',async()=>{
 const b=bootFinder(25,true);await settle();b.timers[0].f();await settle();
 assert.equal(b.calls.filter(c=>c[0]==='dm_probe').length,24);
 assert.equal(b.elements.grid.children[0].children[0].children[1].textContent,'No response');
 b.timers[b.timers.length-1].f();await settle();
 assert.equal(b.calls.filter(c=>c[0]==='dm_probe').length,25);
 assert.equal(b.elements.grid.children[24].children[0].children[1].textContent,'No response');
});

test('finder resolves loading rows, updates the map preview and restores the default map',async()=>{
  const b=bootFinder();
  const {grid,map,matches}=b.elements;
  assert.equal(grid['aria-busy'],'true');
  assert.equal(grid.children[0].className,'loading-row');
  await settle();
  assert.equal(grid['aria-busy'],'false');
  assert.equal(matches.textContent,'1');
  map.value='de_mirage';
  map.handlers.input();
  assert.equal(b.elements['overview-map'].src,'assets/demo-radars/radars/de_mirage.png');
  map.value='../../unsupported';
  map.handlers.input();
  assert.equal(matches.textContent,'0');
  assert.equal(b.elements['overview-map'].src,'assets/demo-radars/radars/de_ancient.png');
});

test('favorite, roster and FACEIT level remain available from the server row',async()=>{
  const b=bootFinder();
  Object.assign(b.cards[0],{provider:'cybershoke',faceit_avg:8,city:'Frankfurt'});
  await settle();
  const {grid,search,favorites}=b.elements;
  search.value='Frankfurt';
  search.handlers.input();
  const [top,main,footer]=grid.children[0].children;
  assert.equal(top.children[0].children[1],'CYBERSHOKE');
  assert.equal(main.children[2].children[0].src,'assets/faceit-levels/level8.png');
  footer.children[1].onclick();
  favorites.checked=true;
  favorites.handlers.input();
  assert.equal(grid.children[0].children[2].children[1]['aria-pressed'],'true');
  const pending=grid.children[0].children[1].children[1].children[0].onclick();
  const {players}=b.elements;
  assert.equal(players['aria-busy'],'true');
  await pending;
  assert.equal(players['aria-busy'],'false');
});

test('quick join with zero candidates releases the busy state and permits another attempt',async()=>{
  const b=bootFinder();
  Object.assign(b.cards[0],{provider:'cybershoke'});
  b.cards[0].live.server_current_users=24;
  await settle();
  await b.elements.find.onclick();
  assert.equal(b.elements.find.disabled,false);
  assert.equal(b.elements.refresh.disabled,false);
  assert(!b.calls.some(c=>c[0]==='dm_join'));
});

test('restricted CYBERSHOKE cards are listed but never automatically joined',async()=>{
  const b=bootFinder(2);
  Object.assign(b.cards[0],{provider:'cybershoke',mode:'PRODM',tier:'PRO',lines:['#1 PRODM']});
  Object.assign(b.cards[1],{provider:'cybershoke',mode:'DM',tier:'Private',lines:['#2 DM']});
  await settle();
  assert.equal(modeOf(b.cards[0]),'guns');
  assert.equal(b.elements.matches.textContent,'2');
  assert.equal(b.elements.find.disabled,true);
  await b.elements.find.onclick();
  assert(!b.calls.some(c=>c[0]==='dm_join'));
});

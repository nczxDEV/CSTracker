const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('edge sidebar keeps all pages, DM windows, logo and account access',()=>{
 const html=fs.readFileSync('src/launcher.html','utf8');const nav=html.match(/<nav[^>]*id="launcher-nav"[\s\S]*?<\/nav>/)[0];
 const targets=[...nav.matchAll(/data-tab-target="([^"]+)"/g)].map(m=>m[1]);
 for(const id of ['tab-player-hq','tab-overview','tab-appearance','tab-setup','tab-saved','tab-player-summary','tab-time-performance','tab-dodge-or-play','tab-account']){assert(targets.includes(id));assert(html.includes(`id="${id}"`));}
 assert(html.includes('src="assets/logo-mark-hd.png"'));assert(html.includes('id="account-avatar-btn"'));
 assert(nav.includes('id="open-dm-sessions"'));assert(nav.includes('id="compact-window"'));assert(!nav.includes('id="quick-open"'));assert(!html.includes('class="launcher-header"'));
 assert.equal(targets.length,9);
 assert(nav.includes('id="open-demo-studio"'));
 assert(!html.includes('tab-demo-analyzer'));
 assert(!html.includes('Settings are applied live'));assert(!nav.includes('command-shortcuts'));assert(!nav.includes('command-breadcrumb'));
});
test('edge and workspace reverse on one timeline and focus returns on Escape',()=>{
 let tick,now=0;
 function el(){
   return {classList:{contains:()=>false},handlers:{},addEventListener(k,f){this.handlers[k]=f},setAttribute(k,v){this[k]=v},
     style:{setProperty(k,v){this[k]=+v}},contains(t){return t===this},focus(){this.focused=true}};
 }
 const nodes={},get=id=>nodes[id]??=el(),doc=Object.assign(el(),{getElementById:get,documentElement:el()});
 const edge=get('launcher-menu-toggle'),menu=get('launcher-menu'),nav=get('launcher-nav');
 menu.offsetWidth=214;
 menu.querySelectorAll=()=>[{dataset:{tabTarget:'tab-player-hq'},querySelector:()=>({textContent:'Player HQ'})}];
 const context={window:el(),document:doc,performance:{now:()=>now},clearTimeout,requestAnimationFrame:cb=>{tick=cb;return 1}};
 vm.runInNewContext(fs.readFileSync('src/launcher-navigation.js','utf8'),context);
 const move=x=>doc.handlers.pointermove({pointerType:'mouse',clientX:x,target:edge});
 const step=ms=>{now+=ms;tick(now);assert.equal(nav.style['--side-slide'],get('launcher-workspace').style['--side-slide']);return nav.style['--side-slide']};
 move(1);assert.equal(step(270),0.5);move(400);assert.equal(step(270),0);
 move(5);assert.equal(step(540),1);
 const button={closest:()=>button};
 menu.matches=()=>true;
 context.window.LauncherNavigation.sync('tab-player-hq');
 menu.handlers.click({target:button,detail:1,pointerType:'mouse'});
 doc.handlers.focusin({target:get('launcher')});
 context.window.handlers.blur();
 assert.equal(edge['aria-expanded'],'true');
 assert.equal(menu.inert,false);
 move(214);assert.equal(step(540),0);
 move(5);assert.equal(step(540),1);
 menu.handlers.click({target:button,detail:1,pointerType:'touch'});
 assert.equal(step(540),0);
 move(5);assert.equal(step(540),1);
 doc.activeElement=menu;doc.handlers.keydown({key:'Escape',preventDefault(){}});
 assert(edge.focused);assert.equal(step(540),0);assert(menu.inert);
 context.window.LauncherNavigation.sync('tab-player-hq');
 assert.equal(get('launcher-current-page').textContent,'Player HQ');
});
test('player search resolves profile links without mixing sources and ignores missing stats',()=>{
 const {identifier,summarize}=require('../src/player-insights.js');
 assert.equal(identifier('https://steamcommunity.com/id/abc/'),'steam:abc');
 assert.equal(identifier('https://www.faceit.com/en/players/McMacsu'),'faceit:McMacsu');
 assert.equal(identifier('https://example.com/id/abc'),'');
 const rows=summarize([{trades:0},{trades:3},{trades:null}]);
 assert.deepEqual(rows.find(s=>s.label==='Trade kills'),{label:'Trade kills',count:2,total:3});
 assert.equal(rows.find(s=>s.label==='Kills').total,null);
});

test('Demo Studio opens once without changing the current page',async()=>{
 let click,resolve,calls=[];
 const button={addEventListener:(name,fn)=>{if(name==='click')click=fn}};
 const window={__TAURI__:{core:{invoke:key=>{calls.push(key);return new Promise(done=>resolve=done)}}}};
 vm.runInNewContext(fs.readFileSync('src/demo-launcher.js','utf8'),{window,document:{getElementById:id=>id==='open-demo-studio'?button:null}});
 const pending=click();await click();resolve();await pending;
 assert.deepEqual(calls,['open_demo_analyzer']);
});

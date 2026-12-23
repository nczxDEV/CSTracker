const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function boot(fetch){
  const nodes={},events={};
  const node=()=>({style:{},classList:{add(){},remove(){}},after(){},addEventListener(key,fn){this[key]=fn;}});
  const context={document:{createElement:node,getElementById:id=>nodes[id]??=node()},fetch,AbortSignal,
    setTimeout(){},clearTimeout(){},addEventListener:(k,f)=>events[k]=f,dispatchEvent(){},CustomEvent:class{},console};
  context.window=context;
  vm.runInNewContext(fs.readFileSync('src/account.js','utf8'),context);
  return {nodes,events,ready:context.CSTrackerAccountReady,context};
}
const linked={steam:{providerUserId:'76561198000000000'},faceit:null};
const reply=body=>({ok:true,json:async()=>body});
test('empty Steam objects and orphan FACEIT data do not block sign-in',async()=>{
  const b=boot(async()=>reply({steam:{},faceit:{providerUserId:'old',extra:{identitySource:'steam-data-api'}}}));
  const status=await b.ready;
  assert.equal(status.steam,null);assert.equal(status.faceit,null);
  assert.equal(b.nodes['steam-login-btn'].style.display,'');
});
test('Steam ID remains visible without a key and late reads cannot undo disconnect',async()=>{
  let resolve;
  const b=boot(async(url,opts)=>opts.method==='DELETE'?reply({steam:null,faceit:null}):reply(linked));
  await b.ready;
  assert.match(b.nodes['linked-account-name-steam'].textContent,/76561198000000000/);
  assert.equal(b.nodes['steam-unlink-btn'].style.display,'');
  const original=b.context.fetch;
  b.context.fetch=()=>new Promise(r=>resolve=r);
  const stale=b.events.focus();
  b.context.fetch=original;
  await b.nodes['steam-unlink-btn'].click();
  resolve(reply(linked));await stale;
  assert.equal(b.context.CSTrackerAccountStatus.steam,null);
  assert.equal(b.nodes['steam-login-btn'].style.display,'');
});
test('Steam discovery never hides available OAuth or reports direct sign-in', async()=>{
 const faceit={providerUserId:'player',displayName:'Player',extra:{identitySource:'steam-data-api',steamId:linked.steam.providerUserId}};
 for(const enabled of [true,false]){
  const b=boot(async()=>reply({...linked,faceit,capabilities:{faceit:enabled}}));
  await b.ready;
  assert.equal(b.nodes['faceit-login-btn'].style.display,'');
  assert.equal(b.nodes['faceit-login-btn'].disabled,!enabled);
  assert.equal(b.nodes['faceit-unlink-btn'].style.display,'none');
 }
});

const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
test('saved key masks are never submitted as credentials; typed keys remain masked in the field',()=>{
 const context={window:{}};vm.runInNewContext(fs.readFileSync('src/api-key-fields.js','utf8'),context);const fields=context.window.ApiKeyFields;
 const events={},field={value:'',dataset:{},addEventListener:(k,f)=>events[k]=f};fields.sync(field,true);assert.equal(field.type,'password');assert(field.value);assert.equal(fields.value(field),undefined);
 events.focus();field.value='new-test-key';events.input();fields.sync(field,true);assert.equal(field.value,'new-test-key');assert.equal(fields.value(field),'new-test-key');
 field.value='';events.blur();assert.equal(fields.value(field),undefined);assert(field.value);
});
function onboarding(saved={}){
 const els={},steps=[],skips=[];let removed=false;
 function el(id){return els[id]??=( {handlers:{},classList:{add(){},remove(){},toggle(){}},addEventListener(k,f){this.handlers[k]=f;},remove(){removed=true;}});}
 skips.push(el('skip'));
 Object.assign(el('onboarding-overlay'),{hidden:true,append(frame){this.frame=frame},showModal(){this.open=true},close(){this.open=false},replaceChildren(){this.frame=null}});
 const context={document:{createElement:()=>({}),getElementById:el,querySelectorAll:q=>q.includes('skip-setup')?skips:steps},localStorage:{getItem:k=>saved[k]??null,setItem:(k,v)=>saved[k]=v,removeItem:k=>delete saved[k]},setTimeout:()=>1,AbortSignal,CustomEvent:class{constructor(type,init){this.type=type;this.detail=init.detail;}},fetch:async()=>({ok:true,json:async()=>({faceitConfigured:true,steamConfigured:true})}),dispatchEvent:()=>{},activateTab:()=>{}};context.window=context;vm.runInNewContext(fs.readFileSync('src/onboarding.js','utf8'),vm.createContext(context));return{context,els,saved,skips};
}
test('a signed-in account resolving after the welcome keeps setup hidden',async()=>{
 for (const provider of ['steam','faceit']) {
  const b=onboarding();
  let resolveAccount;
  b.context.CSTrackerAccountReady=new Promise(resolve=>{resolveAccount=resolve;});
  b.context.fetch=()=>assert.fail('Setup must not check API keys for a signed-in account');
  const completion=b.context.OnboardingWizard.checkAndShow();
  assert.equal(b.els['onboarding-overlay'].hidden,true);
  resolveAccount({[provider]:{providerUserId:'linked-account'}});
  assert.equal(await completion,true);
  assert.equal(b.els['onboarding-overlay'].hidden,true);
 }
});

test('first launch uses one wizard, completion persists across restart',async()=>{
 const b=onboarding({'cstracker-setup-skipped':'true'});
 const wizard=b.context.OnboardingWizard;
 const completion=wizard.checkAndShow();
 assert.equal(completion,wizard.checkAndShow());
 await new Promise(r=>setImmediate(r));
 const dialog=b.els['onboarding-overlay'];
 assert.equal(dialog.open,true);
 assert.equal(dialog.frame.src,'setup.html');
 wizard.reveal();
 wizard.finish();
 wizard.finish();
 assert.equal(await completion,true);
 assert.equal(dialog.open,false);
 assert.equal(dialog.frame,null);
 const restart=onboarding(b.saved);
 assert.equal(await restart.context.OnboardingWizard.checkAndShow(),true);
 assert.equal(restart.els['onboarding-overlay'].hidden,true);
});

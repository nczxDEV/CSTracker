const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

test('HQ and Account share a request, ignore old identities and refresh after key setup', async () => {
  const events = {}, requests = [], elements = {};
  const getElementById = id => elements[id] ||= {
    style:{}, querySelector:()=>null, addEventListener(){},
  };
  const window = {addEventListener:(name,fn)=>events[name]=fn};
  vm.runInNewContext(fs.readFileSync('src/leetify-panel.js','utf8'), {
    window,document:{getElementById}, setTimeout,clearTimeout,AbortController,
    fetch:()=>new Promise(resolve=>requests.push(data=>resolve({ok:!data.error,json:async()=>data}))),
  });
  const sync = id => {
    window.CSTrackerAccountStatus = id ? {steam:{providerUserId:id}} : {};
    events['cstracker-account-status']({detail:window.CSTrackerAccountStatus});
  };
  const flush = ()=>new Promise(resolve=>setImmediate(resolve));
  const panel = getElementById('hq-leetify');
  sync('1'); sync('1');
  assert.equal(requests.length,1);
  sync('2');
  requests[1]({error:'LEETIFY_KEY_REQUIRED'});
  await flush();
  assert.match(panel.innerHTML,/API settings/);
  events['cstracker-leetify-key-saved']();
  requests[2]({steamId64:'2',name:'<test>',rating:{aim:0,overall:2.12}});
  await flush();
  requests[0]({steamId64:'1',name:'old'});
  await flush();
  assert.match(panel.innerHTML,/&lt;test&gt;/);
  assert.match(panel.innerHTML,/\+2\.12/);
  assert.match(panel.innerHTML,/<strong>0<\/strong>/);
  assert.equal(panel.innerHTML,getElementById('my-leetify-stats-root').innerHTML);
  sync(null);
  assert.equal(panel.hidden,true);
  assert.equal(panel.innerHTML,'');
});

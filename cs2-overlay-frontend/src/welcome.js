/* Local identity presentation only. Provider tokens stay in the backend. */
(() => {
  const overlay=document.getElementById('welcome-overlay');if(!overlay)return;
  const cacheKey='cstracker-welcome-profile-v1',store=window.OverlaySettingsStore;
  const toggle=document.getElementById('welcome-animation-toggle');
  const feedback=document.getElementById('welcome-setting-status');
  const design=document.getElementById('welcome-design');
  const normalizeDesign=value=>['aurora','glass','hairline'].includes(value)?value:'aurora';
  const { roleForName, renderRole, faceitLevel }=window.CSTrackerIdentity;
  let currentStatus=null,hasStatus=false,started=false,finish=null,previewPlaying=false;
  const enabled=()=>store.loadSettings().welcomeAnimation!==false;
  function fromStatus(status){
    const primary=status?.faceit?.providerUserId?status.faceit:status?.steam;
    if(!primary?.providerUserId)return null;
    const safeAvatar=url=>typeof url==='string'&&/^https:\/\//i.test(url)?url:null;
    return {
      provider:primary.provider||'',
      id:String(primary.providerUserId),
      steamId:status.steam?.providerUserId||null,
      name:String(primary.displayName||'Player').slice(0,100),
      avatar:safeAvatar(status.steam?.avatarUrl)||safeAvatar(primary.avatarUrl),
      level:faceitLevel(status.faceit?.extra?.level),
    };
  }
  function readCached(){try{const p=JSON.parse(localStorage.getItem(cacheKey));return p&&typeof p.id==='string'&&typeof p.name==='string'?p:null;}catch{return null;}}
  function acceptStatus(status){
    const before=fromStatus(currentStatus),next=fromStatus(status);
    currentStatus=status;hasStatus=true;
    try{if(next)localStorage.setItem(cacheKey,JSON.stringify(next));else localStorage.removeItem(cacheKey);}catch{/* Presentation caching must never block login. */}
    // Startup plays from a profile snapshot. The first live status can arrive
    // mid-animation and must not dismiss it. Preview still follows account changes.
    if(previewPlaying&&(before?.id!==next?.id||before?.provider!==next?.provider||before?.steamId!==next?.steamId))finish?.();
  }
  window.addEventListener('cstracker-account-status',event=>acceptStatus(event.detail));
  if(window.CSTrackerAccountStatus)acceptStatus(window.CSTrackerAccountStatus);
  async function specialAccount(id){
    if(!id || !window.crypto?.subtle)return false;
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id));
    const digest=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
    if(digest==='4dfb59a2e7fbc6738587da4b2bf34cf5cac1491b2621a79aab32d2b177ef4e1b')return 'bean';
    return digest==='0073a3575e15906b6fb3241b46d6ff073bbfc555a52a47a7bab13268e820bb3d';
  }
  function show(profile,revealApp=()=>{},offline=false,preview=false,special=false){
    if(!profile){revealApp();return Promise.resolve(false);}
    if(finish)finish();
    const avatar=document.getElementById('welcome-avatar'),name=document.getElementById('welcome-name');
    const variant=normalizeDesign(store.loadSettings().welcomeDesign);
    overlay.dataset.design=variant;
    overlay.dataset.special=String(!!special);
    overlay.dataset.bonus=special==='bean'?'bean':'';
    name.textContent=profile.name;
    renderRole(document.getElementById('welcome-role'),roleForName(profile.name));
    const level=faceitLevel(profile.level);
    const icon=document.getElementById('welcome-level');
    icon.src=level?`assets/faceit-levels/level${level}.png`:'assets/faceit-levels/unranked.png';
    document.getElementById('welcome-level-label').textContent=level?`FACEIT level ${level}`:'FACEIT level unavailable';
    document.getElementById('welcome-source').textContent=special==='bean'?'Bug hunter deployed. Please do not eat the bugs.':special?'Your job is very important. Take care!':offline?'Saved profile · offline':'Your Player HQ is ready.';
    const fallback=profile.name.trim().slice(0,2).toUpperCase()||'?';avatar.textContent=fallback;
    if(profile.avatar&&/^https:\/\//i.test(profile.avatar)){
      const image=document.createElement('img');image.alt=`${profile.name}'s profile photo`;image.src=profile.avatar;image.referrerPolicy='no-referrer';
      image.onerror=()=>{if(avatar.contains(image))avatar.textContent=fallback;};avatar.replaceChildren(image);
    }
    const launcher=document.getElementById('launcher'),previousFocus=document.activeElement,wasInert=launcher?.inert;
    if(launcher)launcher.inert=true;
    overlay.hidden=false;overlay.classList.remove('welcome-playing');void overlay.offsetWidth;overlay.classList.add('welcome-playing');
    revealApp();overlay.focus({preventScroll:true});
    return new Promise(resolve=>{
      let timer;
      const keydown=event=>{if(event.key==='Escape'){event.preventDefault();done();}else if(event.key==='Tab'){event.preventDefault();overlay.focus();}};
      const done=()=>{
        if(finish!==done)return;
        clearTimeout(timer);finish=null;previewPlaying=false;overlay.hidden=true;overlay.classList.remove('welcome-playing');
        if(launcher)launcher.inert=wasInert;
        document.removeEventListener('keydown',keydown);
        if(previousFocus&&document.contains(previousFocus))previousFocus.focus?.({preventScroll:true});
        resolve(true);
      };
      finish=done;previewPlaying=preview;document.addEventListener('keydown',keydown);timer=setTimeout(done,special?5300:3800);
    });
  }

  async function start(revealApp){
    if(started){revealApp();return false;}started=true;
    try{
      if(window.__TAURI__?.core?.invoke){
        const first=await window.__TAURI__.core.invoke('claim_startup_welcome');
        if(!first){revealApp();return false;}
      }
      if(!enabled()){revealApp();return false;}
      // Start immediately with the locally saved identity when available.
      const cached=readCached();
      if(cached&&!hasStatus&&!cached.steamId)return await show(cached,revealApp,true);
      if(cached?.steamId&&!hasStatus&&!(await specialAccount(cached.steamId)))return await show(cached,revealApp,true);
      // Bounded startup status check; a failed backend never traps the user.
      if(window.CSTrackerAccountReady)await window.CSTrackerAccountReady;
      const profile=hasStatus?fromStatus(currentStatus):readCached();
      if(!enabled()){revealApp();return false;}
      const special=hasStatus && !!profile?.steamId && await specialAccount(profile.steamId);
      return await show(profile,revealApp,!hasStatus,false,special);
    }catch{revealApp();return false;}
  }
  window.addEventListener('cstracker-steam-linked',async()=>{
    const profile=fromStatus(currentStatus);
    if(!enabled()||!profile?.steamId)return;
    const bonus=await specialAccount(profile.steamId).catch(()=>false);
    if(bonus==='bean'&&enabled()&&fromStatus(currentStatus)?.steamId===profile.steamId)
      show(profile,undefined,false,true,bonus);
  });
  toggle.checked=enabled();
  toggle.addEventListener('change',()=>{
    try{store.saveSettings({...store.loadSettings(),welcomeAnimation:toggle.checked});feedback.textContent=toggle.checked?'Welcome enabled for the next full launch.':'Welcome disabled. CS Tracker will open directly.';if(!toggle.checked)finish?.();}
    catch{toggle.checked=enabled();feedback.textContent='Could not save this preference. Please retry.';}
  });
  design.value=normalizeDesign(store.loadSettings().welcomeDesign);
  design.addEventListener('change',()=>{
    try{
      store.saveSettings({...store.loadSettings(),welcomeDesign:normalizeDesign(design.value)});
      feedback.textContent='Welcome screen design saved.';
    }catch{
      design.value=normalizeDesign(store.loadSettings().welcomeDesign);
      feedback.textContent='Could not save this design. Please retry.';
    }
  });
  store.onSettingsUpdated(settings=>{
    toggle.checked=settings.welcomeAnimation!==false;
    design.value=normalizeDesign(settings.welcomeDesign);
    if(!toggle.checked)finish?.();
  });
  document.getElementById('welcome-preview-btn').addEventListener('click',()=>{
    const profile=hasStatus?fromStatus(currentStatus):readCached();
    if(!profile){feedback.textContent='Connect FACEIT or Steam in Account to preview your personal welcome.';return;}
    show(profile,()=>{},!hasStatus,true);
  });
  window.WelcomeExperience={start};
})();


function StudioCinema({draw,mapPoint,onFloor,jump,pause}){
  const $=id=>document.getElementById(id), model=StudioModel, voice=StudioVoice();
  const bar=$('cine-controls'), matrix=$('cine-matrix'), stage=$('cine-stage');
  const invoke=(key,args={})=>window.__TAURI__.core.invoke(key,args);
  const el=(tag,text,cls='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=text;return e;};
  let demo,round,roster,index,library=[],mode='radar',scene,engine,issue='',reference,request=0;
  const empty=[];
  let ghostSource="",ghostNumber=null,ghostPlayer="";
  let ids=[],player='',opponent='',ghostId='',offset=0,heatLayer,heatFloor;
  function open(summary){
    ghostSource="";ghostNumber=null;ghostPlayer="";ghostId="";offset=0;
    demo=summary;round=null;index=null;library=[];issue='';player='';ids=[];opponent='';
    request++;reference=null;heatLayer=null;voice.toggle(false);setMode('radar');
    invoke('studio_index').then(data=>{
      if(demo!==summary||summary.libraryId!==data.id)return;
      index=data;
      if(round&&['heat','matrix'].includes(mode))controls();
      draw();
    }).catch(()=>{if(summary===demo){issue='Match index unavailable';if(round)controls();}});
    invoke('list_past_demos').then(data=>{
      if(demo!==summary)return;
      library=data.filter(d=>d.mapName===demo.mapName&&d.id!==demo.libraryId);
      if(mode==='ghost'&&round)controls();
    }).catch(()=>{});
  }
  function openRound(r,players){
    round=r;roster=new Map([...players].filter(([id,p])=>id&&p.name&&p.name!=='Unknown'));
    ids=ids.filter(id=>roster.has(id));
    if(!ids.length){
      const picks=['counter-terrorist','terrorist'].map(side=>[...roster.values()].find(p=>p.side===side)?.id);
      ids=picks.filter(Boolean);
      if(!ids.length)ids=[...roster.keys()].slice(0,2);
    }
    if(!player&&mode!=='heat')player=ids[0]||'';
    voice.open(r,roster);scene?.reset();controls();
  }
  const three=()=>['orbit','pov','director'].includes(mode);
  function setMode(next){
    mode=next;
    if(next==='matrix')pause();
    $('demo-workspace').dataset.view=mode;
    for(const b of $('cine-modes').children)b.setAttribute('aria-pressed',String(b.dataset.view===mode));
    stage.hidden=!three();matrix.hidden=mode!=='matrix';
    if(three()&&!scene){
      engine??=new Promise((resolve,reject)=>{
        const script=document.createElement('script');script.src='vendor/three-0.180.0.js';
        script.onload=resolve;script.onerror=reject;document.head.append(script);
      });
      engine.then(()=>{
        scene??=StudioScene($('cine-webgl'),$('cine-labels'),mapPoint,draw);
        draw();
      }).catch(()=>{setMode('radar');note('3D requires WebGL 2. Radar is still available.');});
    }
    if(round){controls();draw();}else bar.hidden=true;
  }
  for(const b of $('cine-modes').children)b.onclick=()=>setMode(b.dataset.view);
  function note(text){
    bar.hidden=false;const item=el('span',text);bar.append(item);return item;
  }
  function select(label,entries,value,change){
    const wrapper=el('label',label),s=el('select','');
    s.setAttribute('aria-label',label);
    for(const [id,name] of entries)s.add(new Option(name,id));
    if(entries.some(([id])=>String(id)===String(value)))s.value=value;
    s.onchange=()=>change(s.value);
    wrapper.append(s);bar.append(wrapper);return s;
  }
  function controls(){
    request++;reference=null;heatLayer=null;bar.replaceChildren();matrix.replaceChildren();
    bar.hidden=mode==='radar';
    const names=[...roster].map(([id,p])=>[id,p.name]);
    if(three()){
      if(mode==='pov'){
        for(let i=0;i<4;i++){
          select('POV '+(i+1),[['','Off'],...names],ids[i]||'',value=>{
            const previous=ids.indexOf(value);
            if(value&&previous>=0)ids[previous]=ids[i];
            ids[i]=value;ids=ids.filter(Boolean);
            if(!ids.length&&names.length)ids=[names[0][0]];
            controls();draw();
          });
        }
      }
      note((mode==='director'?'Auto-follow kills and C4':mode==='orbit'?'Drag to orbit · Shift + drag to pan · Scroll to zoom · Select a player to follow':'Synced cameras')+' · Radar reconstruction · Approximate cover'+(round.flashes==null?' / Re-import for flash timers':'')+(mode==='pov'&&round.frames[0]?.players[0]?.pitch==null?' · No pitch in this cache':''));
    }
    if(mode==='heat'||mode==='matrix'){
      if(!index){note(issue||'Reading all rounds…');return;}
      const people=Object.entries(index.names);
      if(!(mode==='heat'&&player==='')&&!index.names[player])player=people[0]?.[0];
      if(mode==='heat')people.unshift(['','All players']);
      select('Player',people,player,id=>{player=id;opponent='';heatLayer=null;if(mode==='matrix')controls();draw();});
      if(mode==='matrix')showMatrix();
      else note('All rounds · Current floor ·').id='heat-count';
    }
    if(mode==='ghost')ghostControls();
  }
  function showMatrix(){
    const rows=model.duels(index.kills,player);
    const chosen=rows.find(r=>r.id===opponent)||rows[0];
    note('All rounds · Select a duel to review the 3 seconds before contact');
    matrix.append(el('h3',(index.names[player]||'Player')+'  /  Head to head'));
    if(!chosen){matrix.append(el('p','No recorded opponent duels.'));return;}
    const table=el('div','','duel-table');
    for(const row of rows){
      const b=el('button','');
      b.setAttribute('aria-pressed',String(row===chosen));
      const track=el('i','');track.style.setProperty('--wins',100*row.wins/row.events.length+'%');
      b.append(el('strong',index.names[row.id]||row.id),track,el('span',row.wins+' K   /   '+row.losses+' D'));
      b.onclick=()=>{opponent=row.id;controls();};table.append(b);
    }
    matrix.append(table,el('h4','VS  '+(index.names[chosen.id]||chosen.id)));
    for(const {event:e,number} of chosen.events){
      const win=e.actorId===player;
      const b=el('button','R'+number+'  ·  '+(win?'Kill':'Death')+'  ·  '+(e.action||'Review'),win?'won':'lost');
      b.onclick=()=>{setMode('radar');jump(number,e.tick-3*demo.tickRate);};
      matrix.append(b);
    }
  }
  function ghostControls(){
    const local=select('Live',[...roster].map(([id,p])=>[id,p.name]),ghostPlayer||player,id=>{ghostPlayer=id;draw();});
    local.id='ghost-live';
    const source=select('Compare',[['','This demo'],...library.map(d=>[d.id,d.fileName])],ghostSource,id=>{ghostSource=id;ghostNumber=null;ghostId='';fill();});
    const rounds=select('Round',[],null,id=>{ghostNumber=Number(id);load();});
    const target=select('Ghost',[],null,id=>{ghostId=id;draw();});
    const adjust=el('input','');adjust.type='number';adjust.step='.1';adjust.min='-120';adjust.max='120';adjust.value=offset;
    adjust.oninput=()=>{offset=Math.max(-120,Math.min(120,Number(adjust.value)||0));draw();};
    const label=el('label','Offset (s)');label.append(adjust);bar.append(label);
    const status=note('');
    function fill(){
      const count=library.find(d=>d.id===source.value)?.rounds;
      const numbers=count?Array.from({length:count},(_,i)=>i+1):demo.rounds.map(r=>r.number);
      rounds.replaceChildren(...numbers.map(n=>new Option('R'+n,n)));
      rounds.value=String(ghostNumber??numbers.find(n=>n!==round.summary.number)??numbers[0]);
      load();
    }
    async function load(){
      const token=++request;
      reference=null;target.replaceChildren();status.textContent='Loading reference…';draw();
      const number=Number(rounds.value);
      try{
        const r=source.value?await invoke('studio_reference',{id:source.value,number,map:demo.mapName}):
          {...await invoke('get_cs2_demo_round',{number}),rate:demo.tickRate};
        if(token!==request)return;
        const people=new Map();
        for(const f of r.frames)for(const p of f.players)if(p.name!=='Unknown')people.set(p.id,p.name);
        if(!people.size)throw Error();
        for(const [id,name] of people)target.add(new Option(name,id));
        if(people.has(ghostId))target.value=ghostId;
        else if(people.has(local.value))target.value=local.value;
        ghostId=target.value;reference=r;
        status.textContent='Solid = live · Dashed = ghost · '+(r.summary.liveTick!=null&&round.summary.liveTick!=null?'Freeze end sync':'Round start sync');
        draw();
      }catch{if(token===request)status.textContent='Reference unavailable. Choose another round.';}
    }
    fill();
  }
  function trail(ctx,r,t,id,color,dashed,zoom){
    if(t==null)return;
    const pair=DemoMath.framePair(r.frames,t);
    if(!pair)return;
    ctx.save();ctx.strokeStyle=color;ctx.lineWidth=3/zoom;ctx.beginPath();
    if(dashed)ctx.setLineDash([8/zoom,5/zoom]);
    let q;
    for(let i=0;i<=pair.index;i++){
      const p=r.frames[i].players.find(p=>p.id===id);
      if(!p||!onFloor(p)||p.health<=0){q=null;continue;}
      const point=mapPoint(p.x,p.y);
      if(q)ctx.lineTo(point.x,point.y);else ctx.moveTo(point.x,point.y);
      q=point;
    }
    ctx.stroke();ctx.setLineDash([]);
    if(q&&dashed){
      ctx.beginPath();ctx.arc(q.x,q.y,15/zoom,0,Math.PI*2);ctx.stroke();ctx.fillStyle=color;
      ctx.font='bold '+14/zoom+'px Segoe UI';ctx.fillText('GHOST',q.x+17/zoom,q.y);
    }
    ctx.restore();
  }
  function heat({ctx,lowerLevel}){
    if(!index)return;
    if(!heatLayer||heatFloor!==lowerLevel){
      heatFloor=lowerLevel;heatLayer=el('canvas','');heatLayer.width=heatLayer.height=1024;
      const c=heatLayer.getContext('2d'),spots=model.deaths(index.kills,player).filter(k=>onFloor(k.event));
      for(const {event:e} of spots){
        const {x,y}=mapPoint(e.x,e.y),g=c.createRadialGradient(x,y,0,x,y,44);
        g.addColorStop(0,'#ffec92');g.addColorStop(.21,'#ff6848bb');g.addColorStop(.6,'#ed246f70');g.addColorStop(1,'#ed246f00');
        c.globalCompositeOperation='lighter';c.fillStyle=g;c.fillRect(x-44,y-44,88,88);
      }
      $('heat-count').textContent=spots.length+' mapped deaths · All rounds · Current floor';
    }
    ctx.drawImage(heatLayer,0,0);
  }
  function paint(frame){
    if(!round)return;
    const {ctx,tick,zoom,playing,speed,scale,image}=frame;
    if(playing)voice.sync(tick,demo.tickRate,speed);
    if(!scale||!image){stage.hidden=true;return;}
    stage.hidden=!three();
    if(mode==='heat')heat(frame);
    if(mode==='ghost'&&reference){
      const t=model.referenceTick(tick,round.summary,demo.tickRate,reference,offset);
      trail(ctx,round,tick,$('ghost-live').value,'#74caff',false,zoom);
      trail(ctx,reference,t,ghostId,'#e690ff',true,zoom);
    }
    if(three()&&scene){
      const shot=mode==='director'?model.director(round.events,tick,demo.tickRate):null;
      frame.rate=demo.tickRate;
      try{scene.render(frame,index?.terrain||empty,mode,ids,shot,onFloor);}
      catch(error){
        console.warn('3D view unavailable',error);
        mode='radar';stage.hidden=true;
        queueMicrotask(()=>{setMode('radar');note('3D unavailable for this recording.');});
      }
    }
  }
  return {open,openRound,paint,silence:voice.stop,reset:()=>scene?.reset(),radar:()=>setMode('radar')};
}

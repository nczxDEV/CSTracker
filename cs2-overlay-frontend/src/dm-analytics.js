(() => {
  const dash='—';
  const dayKey=t=>{ const d=new Date(t); return new Date(d.getFullYear(),d.getMonth(),d.getDate()).getTime(); };
  const shift=(day,n)=>{const d=new Date(day);return d.setDate(d.getDate()+n);};
  const source=r=>r.statsSource || (r.tracking==='basic'?'timer':'gsi');
  const ratio=(n,d)=>d>0?n/d:null;
  const fixed=n=>n==null?dash:n.toFixed(2);
  const pct=n=>n==null?dash:Math.round(n*100)+'%';
  const clock=ms=>{const m=Math.floor(ms/60000);return m>=60?Math.floor(m/60)+'h '+m%60+'m':m?m+'m':Math.floor(ms/1000)+'s';};
  const mapName=r=>r.map.split('/').pop().replace(/^de_/,'').replace(/_fps$/,'').replace(/_/g,' ').replace(/^./,c=>c.toUpperCase());
  const bucket=r=>Number.isFinite(r.faceit)&&r.faceit>=1&&r.faceit<=10?Math.round(r.faceit):null;
  function summary(rows) {
    let ms=0,kills=0,deaths=0,hs=0,hsKills=0,count=0,rateKills=0,rateMs=0;
    for (const r of rows) {
      const elapsed=Math.max(0,r.ended-r.started);
      ms+=elapsed;
      if (!Number.isFinite(r.kills)||!Number.isFinite(r.deaths)) continue;
      count++; kills+=r.kills; deaths+=r.deaths;
      if (Number.isFinite(r.headshots)) {hs+=r.headshots;hsKills+=r.kills;}
      const time=source(r)==='provider'?r.scoreSeconds*1000:source(r)==='gsi'&&!r.partial?elapsed:0;
      if (time>=1000) {rateKills+=r.kills;rateMs+=time;}
    }
    return {ms,kills:count?kills:null,deaths:count?deaths:null,hs:hsKills?hs:null,hsKills,
      count,kd:ratio(kills,deaths),hsRate:ratio(hs,hsKills),kpm:ratio(rateKills*60000,rateMs)};
  }
  function select(rows,{days,provider,map,origin},today=Date.now()) {
    const start=shift(dayKey(today),1-days);
    return rows.filter(r=>r.started>=start&&r.started<=today&&(!provider||r.provider===provider)
      &&(!map||mapName(r)===map)&&(!origin||origin===source(r)));
  }
  if (typeof module!=='undefined') {module.exports={summary,select,bucket,dayKey,shift,source};return;}
  const $=id=>document.getElementById(id);
  const shortDate=new Intl.DateTimeFormat('en',{month:'short',day:'numeric'});
  const shortTime=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit'});
  const el=(tag,text='',cls='')=>{
    const node=document.createElement(tag);node.className=cls;node.textContent=text;return node;
  };
  const svg=(tag,attr={})=>{
    const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attr))node.setAttribute(key,value);
    return node;
  };
  const panel=(name,note,cls='')=>{
    const box=el('article','','training-card '+cls);
    const head=el('header');
    head.append(el('h3',name),el('small',note));
    box.append(head);
    return box;
  };
  const label=r=>shortDate.format(r.started)+' · '+shortTime.format(r.started)+' · '+mapName(r);
  let pickedDay=null,pickedLevel=null,sort='started',direction=-1,lastKey='',records=[],open;
  function curve(rows) {
    const points=rows.filter(r=>r.deaths>0 && r.kills!=null).slice().reverse();
    const card=panel('K/D trend',points.length+' scored sessions with deaths','training-trend');
    if (!points.length) {
      card.append(el('p','Save a session with kills and deaths to plot K/D.'));return card;
    }
    const graph=svg('svg',{viewBox:'0 0 640 202',role:'group','aria-label':'K/D by session, oldest to newest'});
    const values=points.map(r=>r.kills/r.deaths);
    const top=Math.max(1.5,Math.ceil(Math.max(...values)*2)/2);
    const x=i=>points.length===1?334:44+i*574/(points.length-1);
    const y=n=>171-148*n/top;
    const text=(x,y,s,anchor='end')=>{
      const t=svg('text',{x,y,'text-anchor':anchor});t.textContent=s;graph.append(t);
    };
    const gradient=svg('linearGradient',{id:'kd-fill',x1:0,x2:0,y1:0,y2:1});
    for(const [offset,opacity] of [[0,.32],[1,0]])gradient.append(svg('stop',{offset,'stop-color':'currentColor','stop-opacity':opacity}));
    graph.append(gradient);
    for(const n of [0,1,top]) {
      graph.append(svg('line',{x1:44,x2:618,y1:y(n),y2:y(n),'stroke-dasharray':n===1?'5 5':'none'}));
      text(35,y(n)+4,n.toFixed(1));
    }
    text(44,196,shortDate.format(points[0].started),'start');
    if (points.length>1) text(618,196,shortDate.format(points.at(-1).started));
    const path='M'+values.map((n,i)=>x(i)+','+y(n)).join(' L');
    if(points.length>1)graph.append(svg('path',{d:path+' V171 H44 Z',fill:'url(#kd-fill)',stroke:'none'}),
      svg('path',{d:path,stroke:'currentColor','stroke-width':2.5,fill:'none'}));
    const info=el('button','','trend-info');
    function preview(i) {
      info.textContent=label(points[i])+'   ·   '+fixed(values[i])+' K/D   ↗';
      info.onclick=()=>open(points[i].id);
    }
    values.forEach((v,i)=>{
      const dot=svg('circle',{cx:x(i),cy:y(v),r:points.length>45?3:4.5,tabindex:0,role:'button',
        'aria-label':label(points[i])+' K/D '+fixed(v)});
      dot.onfocus=dot.onmouseenter=()=>preview(i);
      dot.onclick=()=>open(points[i].id);
      dot.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();dot.onclick();}};
      graph.append(dot);
    });
    preview(values.length-1);
    card.append(graph,info);return card;
  }
  function calendar(rows,days,today) {
    const card=panel('Training calendar',shortDate.format(shift(today,1-days))+' – '+shortDate.format(today));
    const grid=el('div','','training-days'+(days>30?' dense':''));
    for(const s of ['M','T','W','T','F','S','S'])grid.append(el('span',s));
    const first=shift(today,1-days);
    for(let i=0;i<days;i++){
      const d=shift(first,i);
      const subset=rows.filter(r=>dayKey(r.started)===d), stats=summary(subset);
      const cell=el('button',String(new Date(d).getDate()));
      if(!i)cell.style.gridColumnStart=(new Date(d).getDay()+6)%7+1;
      cell.disabled=!subset.length;
      cell.title=shortDate.format(d)+' · '+subset.length+' sessions · '+clock(stats.ms)+' · '+fixed(stats.kd)+' K/D';
      cell.setAttribute('aria-label',cell.title);
      cell.setAttribute('aria-pressed',String(d===pickedDay));
      cell.dataset.heat=!subset.length?'off':stats.kd==null?'time':stats.kd<1?'low':stats.kd<1.5?'mid':'high';
      cell.onclick=()=>{pickedDay=pickedDay===d?null:d;pickedLevel=null;showSelection();};
      grid.append(cell);
    }
    const legend=el('div','','training-legend');
    for (const [heat,label] of [['time','No K/D'],['low','< 1'],['mid','1–1.49'],['high','1.5+']]) {
      const item=el('span',label);item.dataset.heat=heat;legend.append(item);
    }
    card.append(grid,legend);
    return card;
  }
  function levels(rows) {
    const unknown=rows.filter(r=>bucket(r)==null).length;
    const card=panel('Performance by lobby level','Rounded FACEIT average · '+unknown+' unrated');
    const groups=Array.from({length:10},(_,i)=>{
      const list=rows.filter(r=>bucket(r)===i+1);
      return {...summary(list),sessions:list.length};
    });
    const grid=el('div','','training-levels');
    const max=Math.max(1,...groups.map(g=>g.kd||0));
    groups.forEach((g,i)=>{
      const item=el('button');
      item.disabled=!g.sessions;
      item.setAttribute('aria-pressed',String(pickedLevel===i+1));
      item.title='Level '+(i+1)+' · '+g.count+' of '+g.sessions+' sessions scored';
      const icon=el('img');icon.alt='Level '+(i+1);icon.src='assets/faceit-levels/level'+(i+1)+'.png';
      item.append(icon,el('b',fixed(g.kd)+(g.kd!=null?' K/D':'')),el('small',g.sessions+' session'+(g.sessions===1?'':'s')));
      item.style.setProperty('--level-fill',100*(g.kd||0)/max+'%');
      item.onclick=()=>{pickedLevel=pickedLevel===i+1?null:i+1;pickedDay=null;showSelection();};
      grid.append(item);
    });
    card.append(grid);return card;
  }
  function showSelection() {
    draw();
    const table=$('training-content').querySelector('.training-table');
    table?.scrollIntoView({block:'nearest'});
    table?.querySelector('button')?.focus({preventScroll:true});
  }
  function ledger(rows) {
    const list=rows.filter(r=>(pickedDay===null||dayKey(r.started)===pickedDay)&&(pickedLevel===null||bucket(r)===pickedLevel));
    const filter=pickedDay!==null?shortDate.format(pickedDay):pickedLevel?'Level '+pickedLevel:'';
    const card=panel('Session stats'+(filter?' · '+filter:''),list.length+' sessions','training-table');
    if(filter){
      const reset=el('button','Clear selection','reset-training');
      reset.onclick=()=>{pickedDay=pickedLevel=null;draw();};card.firstChild.append(reset);
    }
    const names={gsi:'GSI',provider:'Server row',manual:'Manual',timer:'Time only'};
    const columns=[['Date','started'],['Map','map'],['Provider','provider'],['Time','ms'],['Kills','kills'],['Deaths','deaths'],
      ['Assists','assists'],['K/D','kd'],['HS','hs'],['HS %','hsRate'],['K/min','kpm'],['FACEIT','faceit'],['Score','score'],['Source','origin']];
    const table=el('table'),header=table.createTHead().insertRow(),body=table.createTBody();
    for(const [title,key] of columns){
      const th=el('th'),button=el('button',title+(key===sort?direction===1?' ↑':' ↓':''));
      if(key===sort)th.setAttribute('aria-sort',direction===1?'ascending':'descending');
      button.onclick=()=>{
        direction=sort===key?-direction:['map','provider','origin'].includes(key)?1:-1;sort=key;
        const replacement=ledger(rows);
        const offset=table.parentNode.scrollLeft;
        card.replaceWith(replacement);
        replacement.querySelector('.training-scroll').scrollLeft=offset;
        replacement.querySelector('th[aria-sort] button').focus({preventScroll:true});
      };
      th.append(button);header.append(th);
    }
    const items=list.map(r=>({...r,...summary([r]),hs:r.headshots,origin:names[source(r)],map:mapName(r)}));
    items.sort((a,b)=>{
      const x=a[sort],y=b[sort];
      if(x==null||y==null)return Number(x==null)-Number(y==null);
      return direction*(typeof x==='string'?x.localeCompare(y):x-y);
    });
    for(const r of items){
      const tr=body.insertRow(),link=el('button',shortDate.format(r.started)+' · '+shortTime.format(r.started));
      link.title='Open session recap';link.onclick=()=>open(r.id);
      tr.insertCell().append(link);
      for(const value of [r.map,r.provider,(r.tracking==='basic'?'≈ ':'')+clock(r.ms),r.kills,r.deaths,r.assists,fixed(r.kd),r.hs,pct(r.hsRate),fixed(r.kpm),r.faceit?.toFixed(1),r.score,r.origin])
        tr.insertCell().textContent=value??dash;
    }
    const wrap=el('div','','training-scroll');wrap.append(table);
    card.append(wrap);return card;
  }
  function draw(){
    const today=dayKey(Date.now()),days=Number($('training-period').value);
    const rows=select(records,{days,provider:$('training-provider').value,map:$('training-map').value,origin:$('training-source').value});
    const s=summary(rows), content=$('training-content');
    $('training-sample').textContent=rows.length+' completed · '+s.count+' with scores · Latest 100 saved sessions';
    content.replaceChildren();
    if(!rows.length){
      const empty=panel('No sessions in this selection','');
      empty.append(el('p',records.length?'Change the date, map, provider or source to include more sessions.':
        'Start a deathmatch and check My sessions. Completed practice sessions will appear here.'));
      const action=el('button',records.length?'Reset filters':'My sessions','dm-btn');
      action.onclick=()=>{
        if(!records.length)return $('dm-history').click();
        for(const key of filters)$(key).selectedIndex=0;
        $('training-period').value='90';pickedDay=pickedLevel=null;draw();
      };
      empty.append(action);content.append(empty);return;
    }
    const stats=el('div','','training-overview');
    for (const [title,value,sub] of [['Overall K/D',fixed(s.kd),s.count+' scored'],['Time trained',clock(s.ms),rows.some(r=>r.tracking==='basic')?'Includes estimates':'Observed'],
      ['Kills',s.kills??dash,(s.deaths??dash)+' deaths'],['Headshots',pct(s.hsRate),s.hsKills+' kills with HS data'],
      ['Kills / min',fixed(s.kpm),'Timed scores only']]){
      const cell=el('div');cell.append(el('span',title),el('strong',value),el('small',sub));stats.append(cell);
    }
    const plots=el('div','','training-plots');plots.append(curve(rows),calendar(rows,days,today));
    const table=ledger(rows);
    content.append(stats,plots,levels(rows),table,
      el('p','Pick a day or lobby level to filter the table. Click a date to open the recap. K/D uses total kills divided by total deaths. No deaths or missing data are shown as —. K/min uses complete GSI timings or the selected server row’s clock. Manual scores count toward K/D and HS.','training-note'));
  }
  const filters=['training-period','training-provider','training-map','training-source'];
  for(const key of filters)$(key).onchange=()=>{pickedDay=pickedLevel=null;draw();};
  window.DmAnalytics={render(data,callback){
    open=callback;
    const key=dayKey(Date.now())+JSON.stringify(data.history);
    if(key===lastKey)return;
    lastKey=key;records=data.history;
    const maps=[...new Set(records.map(mapName))].sort(),selectMap=$('training-map'),old=selectMap.value;
    selectMap.replaceChildren(new Option('All maps',''),...maps.map(m=>new Option(m,m)));
    if(maps.includes(old))selectMap.value=old;
    pickedDay=pickedLevel=null;
    draw();
  }};
})();

// Map artwork is prepared only once per loaded floor. All overlay positions use
// the same 1024-unit radar coordinates as the bundled maps and hover callouts.
(() => {
  const tau = 2 * Math.PI;
  const theme = getComputedStyle(document.documentElement);
  const colors = {ct: theme.getPropertyValue("--ct").trim(), t: theme.getPropertyValue("--t").trim(), focus: "#bb99ff", bomb: "#ffda64"};
  function prepare(image) {
    const tile = document.createElement("canvas");
    const w = tile.width = image?.naturalWidth || 1024, h = tile.height = image?.naturalHeight || 1024;
    const ctx = tile.getContext("2d");
    if (!image) return tile;
    const art = document.createElement("canvas");
    art.width = w; art.height = h;
    const a = art.getContext("2d");
    a.drawImage(image,0,0);
    try {
      const pixels = a.getImageData(0,0,w,h), p = pixels.data;
      const row = w * 4;
      let left=w, top=h, right=0, bottom=0;
      for (let i=0; i<p.length; i+=4) {
        if (!p[i+3]) continue;
        const x=(i/4)%w, y=Math.floor(i/row);
        if (p[i+3]>95 && x>3 && y>3 && x<w-4 && y<h-4) {
          left=Math.min(left,x);right=Math.max(right,x);
          top=Math.min(top,y);bottom=Math.max(bottom,y);
        }
        const edge = p[i-1]<100 || p[i+7]<100 || p[i-row+3]<100 || p[i+row+3]<100;
        const lum = p[i]*.26+p[i+1]*.6+p[i+2]*.14;
        const v = edge ? 64 : lum * .24;
        // Keep the site's original linework visible even on darker map variants.
        const site = p[i] > 142 && p[i] > p[i+1]*1.45 && p[i] > p[i+2]*1.6;
        p[i] = site ? 209 : 36+v;
        p[i+1] = site ? 158 : 33+v;
        p[i+2] = site ? 87 : 51+v*1.32;
      }
      a.putImageData(pixels,0,0);
      if (right>left && bottom>top) tile.bounds={left,right,top,bottom};
    } catch { ctx.filter = "grayscale(1) brightness(.75)"; }
    ctx.drawImage(art,0,0);
    return tile;
  }
  function circle(ctx,p,r,fill,stroke,width=2) {
    ctx.beginPath(); ctx.arc(p.x,p.y,r,0,tau);
    if (fill) {ctx.fillStyle=fill;ctx.fill();}
    if (stroke) {ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke();}
  }
  function sites(ctx,zones,project,onFloor) {
    ctx.save();ctx.textAlign="center";ctx.textBaseline="middle";
    ctx.font="800 25px Inter, Segoe UI, sans-serif";
    const shown = new Set();
    for (const zone of zones) {
      const letter = zone.Name?.match(/^Bombsite([AB])$/i)?.[1];
      const a = zone.MinBound, b = zone.MaxBound;
      if (!letter || shown.has(letter) || !a || !b || !onFloor({z:(a.Z+b.Z)/2})) continue;
      const p=project((a.X+b.X)/2,(a.Y+b.Y)/2);
      if (!p) continue;
      ctx.fillStyle="#f1ca85ab";ctx.fillText(letter,p.x,p.y);
      shown.add(letter);
    }
    ctx.restore();
  }
  function actors(ctx,{players,frames,tick,rate,selected,project,onFloor,zoom,names,trails,cones,objective}) {
    const scale=Math.max(1,Math.min(1.65,620/(ctx.canvas.clientHeight||620)))/Math.pow(zoom,.8);
    const dots=players.filter(p=>p.health>0).map(p=>({
      player:p, point:project(p.x,p.y), dim:!onFloor(p),
      color:p.id===selected?colors.focus:p.side==="counter-terrorist"?colors.ct:colors.t
    })).filter(d=>d.point).sort((a,b)=>Number(b.dim)-Number(a.dim) ||
      Number(a.player.id===selected)-Number(b.player.id===selected));
    ctx.save();ctx.lineJoin="round";ctx.lineCap="round";
    if (trails && dots.length) {
      const last = window.DemoMath.framePair(frames,tick)?.index ?? -1;
      for (const {player:p,point,color,dim} of dots) {
        if (dim) continue;
        const focused = p.id === selected;
        let prev=point;
        ctx.beginPath();ctx.moveTo(point.x,point.y);
        for (let i=last;i>=0 && frames[i].tick>=tick-rate*(focused?5:2.4);i--) {
          const sample=frames[i].players.find(row=>row.id===p.id);
          if (!sample || !onFloor(sample) || sample.health<=0) break;
          const q=project(sample.x,sample.y);
          if (!q || Math.hypot(q.x-prev.x,q.y-prev.y)>65) break;
          ctx.lineTo(q.x,q.y);prev=q;
        }
        ctx.strokeStyle=color+(focused?"f2":"a8");ctx.lineWidth=(focused?3.5:2.4)*scale;ctx.stroke();
      }
    }
    const labels=[];
    for (const {player:p,point:q,color,dim} of dots) {
      const focus = p.id===selected, carrier = p.id===objective.carrierId;
      const r=(focus?15:12)*scale;
      ctx.globalAlpha=dim ? .4 : 1;
      const angle=-p.yaw*Math.PI/180;
      if (cones) {
        ctx.beginPath();ctx.moveTo(q.x,q.y);
        ctx.arc(q.x,q.y,r*3.1,angle-.37,angle+.37);ctx.closePath();
        ctx.fillStyle=color+"44";ctx.fill();
      }
      ctx.save();ctx.shadowBlur=focus?18:9;ctx.shadowColor=color+"99";
      circle(ctx,q,r,"#101a23",color,2.4*scale);
      circle(ctx,q,r*.65,color);
      ctx.restore();
      ctx.strokeStyle="#f4fbff";ctx.lineWidth=2.8*scale;
      ctx.beginPath();ctx.moveTo(q.x+Math.cos(angle)*r,q.y+Math.sin(angle)*r);
      ctx.lineTo(q.x+Math.cos(angle)*(r+11*scale),q.y+Math.sin(angle)*(r+11*scale));ctx.stroke();
      if (carrier) circle(ctx,q,r+5*scale,null,colors.bomb,2*scale);
      if (names || carrier) labels.push({q,dim,carrier,focus,text:(carrier?"C4  ":"")+(names?p.name.slice(0,15):"")});
    }
    // Prioritise the carrier and selected player when the team clusters in spawn.
    const boxes=[];
    ctx.textAlign="center";ctx.textBaseline="middle";
    ctx.font="bold "+(18*scale)+"px Segoe UI, sans-serif";
    for (const label of labels.reverse().sort((a,b)=>Number(b.carrier)-Number(a.carrier))) {
      const {q,carrier,focus,dim,text}=label;
      const w=ctx.measureText(text).width+11*scale,h=23*scale;
      const x=q.x-w/2;
      let y;
      for (const dy of [-34,34,-59,59]) {
        const top=q.y+dy*scale-h/2;
        if (boxes.some(b=>x<b.x+b.w && x+w>b.x && top<b.y+h && top+h>b.y) ||
            dots.some(d=>Math.abs(d.point.x-q.x)<w/2+12*scale && Math.abs(d.point.y-top-h/2)<h)) continue;
        y=top;break;
      }
      if (y==null) y=q.y-34*scale-h/2;
      boxes.push({x,y,w});
      ctx.globalAlpha=dim ? .58 : 1;
      ctx.fillStyle=carrier?colors.bomb:"#0b1319ce";
      ctx.beginPath();ctx.roundRect(x,y,w,h,4*scale);ctx.fill();
      ctx.fillStyle=carrier?"#171a20":focus?colors.focus:"#ffffff";
      ctx.fillText(text,q.x,y+h/2);
    }
    ctx.restore();
  }
  function marker(ctx,state,project,onFloor,zoom,seconds) {
    const p=state.position;
    if (!p || state.carrierId || !onFloor(p)) return;
    const q=project(p.x,p.y);
    if (!q) return;
    const color=state.phase==="Defused"?colors.focus:state.phase==="Dropped"?colors.bomb:"#ff735c";
    const pulse=seconds%1;
    const scale = Math.max(1, Math.min(1.7,630/(ctx.canvas.clientHeight||630)))/zoom;
    ctx.save();ctx.translate(q.x,q.y);ctx.scale(scale,scale);
    const origin={x:0,y:0};
    if (!["Defused","Exploded"].includes(state.phase)) {
      ctx.globalAlpha=.85*(1-pulse);
      circle(ctx,origin,12+26*pulse,null,color,3);
    }
    ctx.globalAlpha=1;
    if(state.approximate)ctx.setLineDash([4,4]);
    circle(ctx,origin,12,"#0c161b",color,3);
    ctx.setLineDash([]);circle(ctx,origin,5,color);
    ctx.beginPath();ctx.moveTo(8,10);ctx.lineTo(22,28);ctx.lineTo(31,28);
    ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke();
    const label=(state.approximate?"~ ":"")+"C4"+(state.site?" · "+state.site:"");
    ctx.font="bold 17px Segoe UI";ctx.textAlign="left";ctx.textBaseline="middle";
    ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(30,15,ctx.measureText(label).width+16,26,5);ctx.fill();
    ctx.fillStyle="#0d1318";ctx.fillText(label,38,28);
    ctx.restore();
  }
  window.DemoRadar={prepare,sites,actors,marker};
})();

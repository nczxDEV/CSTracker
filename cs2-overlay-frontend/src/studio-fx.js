const StudioFX=(()=>{
  function flashes(events,tick,rate){
    const active=new Map();
    for(const [start,id,duration] of events||[]){
      const left=duration-(tick-start)/rate;
      if(start<=tick && left>0)active.set(id,left);
    }
    return active;
  }
  function color(kind){
    return ({smoke:'#9ad5ff',flashbang:'#fff399',he:'#ff932d',molotov:'#ff3535',incendiary:'#ff3535',decoy:'#68efd1'})[kind]||'#cb93ff';
  }
  function area(c,p,r,smoke,t){
    c.save();c.translate(p.x,p.y);c.scale(r,r);
    for(let i=0;i<19;i++){
      const a=i*2.4+.05*Math.sin(t*2+i),d=.78*Math.sqrt(i/18);
      const x=d*Math.cos(a),y=d*Math.sin(a),s=.37+.05*Math.sin(i+t*(smoke?2:11));
      const g=c.createRadialGradient(x,y,0,x,y,s);
      g.addColorStop(0,smoke?'#cedaebad':'#fff496');
      g.addColorStop(.48,smoke?'#889db77c':'#ff8200df');
      g.addColorStop(1,smoke?'#7a91ad00':'#ff2a0000');
      c.fillStyle=g;c.fillRect(x-s,y-s,2*s,2*s);
      if(!smoke){
        const f=(t*1.6+i*.37)%1;
        c.fillStyle='rgba(255,235,142,'+(1-f)+')';c.fillRect(x+.09*Math.sin(i+t*6),y-f*.66,.055,.09);
      }
    }
    c.restore();
  }
  function effects(T,scene,sphere,box){
    const matrix=new T.Matrix4(),up=new T.Vector3(0,1,0),tint=new T.Color();
    function pool(shape,opacity,size){
      const mesh=new T.InstancedMesh(shape,new T.MeshBasicMaterial({transparent:opacity<1,opacity,depthWrite:opacity===1}),size);
      mesh.frustumCulled=false;mesh.count=0;scene.add(mesh);
      return mesh;
    }
    const clouds=pool(sphere,.36,512),fire=pool(sphere,.82,1024),lines=pool(box,1,4096);
    function add(mesh,col){
      if(mesh.count>=mesh.instanceMatrix.count)return;
      mesh.setMatrixAt(mesh.count,matrix);mesh.setColorAt(mesh.count++,tint.set(col));
    }
    function ball(mesh,col,x,y,z,w,h){
      matrix.makeScale(w,h,w).setPosition(x,y,z);add(mesh,col);
    }
    return (frame,pos,onFloor,scale)=>{
      const {tick,rate}=frame;
      clouds.count=fire.count=lines.count=0;
      for(const a of frame.areas||[]){
        if(tick<a.startTick||tick>a.endTick||!onFloor(a))continue;
        const [x,y,z]=pos(a),smoke=a.kind==='smoke',r=(smoke?144:120)/scale,t=(tick-a.startTick)/rate;
        for(let i=0;i<32;i++){
          const angle=i*2.4+.07*Math.sin(t*2+i),d=r*Math.sqrt(i/32);
          const u=x+d*Math.cos(angle)*.8,v=z+d*Math.sin(angle)*.8;
          if(smoke){
            const s=r*(.44+.07*Math.sin(i+2*t));
            ball(clouds,i%2?0xa4b4c9:0x8293ae,u,y+r*(.43+.23*Math.cos(i*3)),v,s,s*1.3);
          }else{
            const h=r*(.17+.075*Math.sin(i+12*t)+.06*Math.sin(i*12+7*t));
            ball(fire,0xff4010,u,y+h,v,r*.24,h);
            ball(fire,i%3?0xffab22:0xffe785,u,y+h*1.65,v,r*.13,h*.81);
            if(i%3===0)ball(fire,0xffde74,u,y+r*((t+i*.13)%1),v,.39,.78);
          }
        }
      }
      for(const track of frame.grenades||[]){
        const pts=track.points;
        if(!pts.length||tick<pts[0].tick||tick>pts.at(-1).tick+.35*rate)continue;
        const col=color(track.kind);
        let a=new T.Vector3(...pos(pts[0]));
        for(let i=1;i<pts.length;i++){
          const prev=pts[i-1],next=pts[i],b=new T.Vector3(...pos(next));
          if(next.tick>tick)b.lerp(a,(next.tick-tick)/(next.tick-prev.tick));
          const len=a.distanceTo(b);
          if(len>.01&&onFloor(prev)){
            matrix.identity().lookAt(a,b,up).scale(new T.Vector3(1,1,len)).setPosition(a.lerp(b,.5));add(lines,col);
          }
          a=b;if(next.tick>=tick)break;
        }
        if(onFloor({z:a.y*scale}))ball(fire,col,a.x,a.y,a.z,1.8,1.8);
      }
      for(const mesh of [clouds,fire,lines]){
        mesh.visible=mesh.count>0;mesh.instanceMatrix.needsUpdate=true;
        if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
      }
    };
  }
  return {effects,area,color,flashes};
})();
if(typeof module!=='undefined')module.exports=StudioFX;

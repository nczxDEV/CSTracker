// Coordinates are radar pixels on X/Z, height is world Z divided by radar scale.
// The terrain follows recorded footsteps. Radar silhouettes are schematic walls.
function StudioScene(canvas,labels,project,redraw){
  const T=StudioThree, renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(48,1,.4,4000);
  scene.background=new T.Color(0x10101c);
  scene.fog=new T.FogExp2(0x121221,.00042);
  scene.add(new T.HemisphereLight(0xeaddff,0x554575,2.1));
  const key=new T.DirectionalLight(0xe1eaff,2.2);
  key.position.set(-500,800,400);scene.add(key);
  const grid=new T.GridHelper(1800,90,0x595174,0x26263b);
  grid.position.set(512,-180,512);scene.add(grid);
  const actors=new Map(),box=new T.BoxGeometry(),sphere=new T.SphereGeometry(1,12,10);
  const tint=c=>new T.MeshStandardMaterial({color:c,roughness:.72});
  const dark=tint(0x191c30),gold=new T.MeshBasicMaterial({color:0xffd055});
  const skins=[tint(0x4598ff),tint(0xff953d)],glow=[0x80ccff,0xffc15c].map(color=>new T.MeshBasicMaterial({color}));
  function part(parent,geometry,mat,x,y,z,w,h,d){
    const m=new T.Mesh(geometry,mat);m.position.set(x,y,z);m.scale.set(w,h,d);parent.add(m);return m;
  }
  const markers=document.createElement('div');
  markers.id='cine-markers';canvas.after(markers);
  const clouds=[],smoke=new T.MeshBasicMaterial({color:0xb6b8d5,transparent:true,opacity:.48,depthWrite:false});
  const fire=new T.MeshBasicMaterial({color:0xff6a20,transparent:true,opacity:.7,depthWrite:false});
  const bomb=part(scene,box,gold,0,0,0,5,4,4);
  function actor(id){
    if(actors.has(id))return actors.get(id);
    const group=new T.Group();scene.add(group);
    const torso=part(group,box,dark,0,8.5,0,4.2,5.5,5);
    const head=part(group,sphere,dark,0,13,0,2.1,2.3,2.1);
    const visor=part(group,box,dark,1.9,13,0,.7,1.1,3.4);
    const legs=[-1.45,1.45].map(z=>part(group,box,dark,0,3.5,z,2.4,6.8,2.2));
    part(group,box,dark,4.8,10.4,1.8,8,1.3,1.3);
    const tag=part(group,box,gold,0,18,0,2,2,2);
    const a={group,torso,head,visor,tag,legs};actors.set(id,a);return a;
  }
  let ground,walls,art,samples,drag,angle,tilt,distance,focus,lastShot;
  function reset(){angle=0;tilt=1.03;distance=1120;focus=null;lastShot=null;}
  reset();
  canvas.onpointerdown=e=>{
    drag=[e.clientX,e.clientY,e.shiftKey||e.button===2];
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.oncontextmenu=e=>e.preventDefault();
  canvas.onpointerup=canvas.onpointercancel=()=>drag=null;
  canvas.onpointermove=e=>{
    if(!drag)return;
    const dx=e.clientX-drag[0],dy=e.clientY-drag[1];
    if(drag[2]){
      focus??=[512,0,512];
      const k=distance/Math.max(1,canvas.clientHeight);
      focus[0]-=k*(dx*Math.cos(angle)+dy*Math.sin(angle));
      focus[2]-=k*(dy*Math.cos(angle)-dx*Math.sin(angle));
    }else{
      angle-=dx*.009;tilt=Math.min(1.55,Math.max(.09,tilt+dy*.007));
    }
    drag=[e.clientX,e.clientY,drag[2]];redraw();
  };
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();distance=Math.min(2000,Math.max(45,distance*Math.exp(Math.sign(e.deltaY)*.12)));redraw();
  },{passive:false});
  function terrain(image,points,scale,onFloor){
    if(art===image&&points===samples)return;
    art=image;samples=points;
    if(ground){
      scene.remove(ground,walls);ground.material.map.dispose();ground.geometry.dispose();
      ground.material.dispose();walls.material.dispose();walls.dispose();
    }
    const tex=new T.CanvasTexture(image);tex.colorSpace=T.SRGBColorSpace;
    const geo=new T.PlaneGeometry(1024,1024,128,128);geo.rotateX(-Math.PI/2);
    const heights=new Float32Array(129*129),weight=new Float32Array(heights.length);
    const z=[];
    for(const [x,y,h] of points){
      if(!onFloor({z:h*12}))continue;
      const p=project(x*48,y*48),ix=Math.round(p.x/8),iy=Math.round(p.y/8);
      z.push(h*12/scale);
      for(let j=Math.max(0,iy-6);j<=Math.min(128,iy+6);j++)
        for(let i=Math.max(0,ix-6);i<=Math.min(128,ix+6);i++){
          const idx=i+129*j,w=1/(1+(ix-i)**2+(iy-j)**2)**2;
          heights[idx]+=w*h*12/scale;weight[idx]+=w;
        }
    }
    const median=z.sort((a,b)=>a-b)[Math.floor(z.length/2)]||0;
    for(let i=0;i<heights.length;i++){
      heights[i]=weight[i]?heights[i]/weight[i]:median;
      geo.attributes.position.setY(i,heights[i]-.7);
    }
    ground=new T.Mesh(geo,new T.MeshBasicMaterial({map:tex,transparent:true,alphaTest:.16}));
    ground.position.set(512,0,512);scene.add(ground);
    const mask=document.createElement('canvas');mask.width=mask.height=128;
    const c=mask.getContext('2d');c.drawImage(image,0,0,128,128);
    const pixels=c.getImageData(0,0,128,128).data;
    const solid=(i,j)=>pixels[(j*128+i)*4+3]>88;
    walls=new T.InstancedMesh(box,tint(0x454161),128*128);
    const m=new T.Matrix4();let n=0;
    for(let j=1;j<127;j++)for(let i=1;i<127;i++){
      if(solid(i,j)||!(solid(i-1,j)||solid(i+1,j)||solid(i,j-1)||solid(i,j+1)))continue;
      walls.setMatrixAt(n++,m.makeScale(8,28,8).setPosition(i*8+4,heights[i+j*129]+7,j*8+4));
    }
    walls.count=n;scene.add(walls);
  }
  function render(frame,points,mode,ids,shot,onFloor){
    const {players,image,scale,tick,selectedPlayer}=frame;
    if(mode!=='director')lastShot=null;
    terrain(image,points,scale,onFloor);
    const width=canvas.clientWidth,height=canvas.clientHeight;
    if(!width||!height)return;
    if(canvas.width!==width||canvas.height!==height)renderer.setSize(width,height,false);
    for(const a of actors.values())a.group.visible=false;
    const pos=p=>{const q=project(p.x,p.y);return [q.x,(p.z||0)/scale,q.y];};
    for(const p of players){
      if(!onFloor(p)||p.health<=0)continue;
      const a=actor(p.id),team=Number(p.side==='terrorist');
      a.group.visible=true;a.group.position.set(...pos(p));
      a.group.rotation.y=p.yaw*Math.PI/180;
      a.torso.material=a.head.material=skins[team];a.visor.material=glow[team];
      a.tag.visible=frame.bomb.carrierId===p.id;
      const stride=Math.sin((p.x+p.y)*.035)*.28;
      a.legs[0].rotation.z=stride;a.legs[1].rotation.z=-stride;
    }
    const bp=frame.bomb.position;
    bomb.visible=!!bp&&!frame.bomb.carrierId&&onFloor(bp);
    if(bomb.visible){bomb.position.set(...pos(bp));bomb.position.y+=2;}
    for(const cloud of clouds)cloud.visible=false;
    let used=0;
    for(const a of frame.areas){
      if(a.startTick>tick||a.endTick<tick||!onFloor(a))continue;
      const cloud=clouds[used++]??part(scene,sphere,smoke,0,0,0,1,1,1);
      if(used>clouds.length)clouds.push(cloud);
      const isSmoke=a.kind==='smoke',radius=(isSmoke?140:115)/scale;
      cloud.material=isSmoke?smoke:fire;cloud.visible=true;
      cloud.position.set(...pos(a));cloud.position.y+=isSmoke?radius*.46:1;
      cloud.scale.set(radius,isSmoke?radius*.8:2,radius);
    }
    const views=mode==='pov'?ids:[null];
    markers.hidden=mode==='pov';
    if(!views.length){labels.textContent='No camera samples';renderer.setScissorTest(false);renderer.clear();return;}
    if(!labels.childElementCount)labels.textContent='';
    const cols=views.length>1?2:1,rows=views.length>2?2:1,w=Math.floor(width/cols),h=Math.floor(height/rows);
    renderer.setScissorTest(false);renderer.clear();renderer.setScissorTest(true);
    labels.className=mode;labels.style.gridTemplateColumns='repeat('+cols+',1fr)';
    labels.style.gridTemplateRows='repeat('+rows+',1fr)';
    if(labels.childElementCount!==views.length)labels.replaceChildren(...views.map(()=>document.createElement('div')));
    views.forEach((id,i)=>{
      const x=i%cols*w,y=height-(Math.floor(i/cols)+1)*h;
      const label=labels.children[i],p=players.find(p=>p.id===id);
      renderer.setViewport(x,y,w,h);renderer.setScissor(x,y,w,h);
      camera.aspect=w/h;
      let caption;
      if(id){
        const valid=p&&p.health>0&&onFloor(p);
        caption=(p?.name||'No sample')+(p?(p.health<=0?' · DEAD':!onFloor(p)?' · Other floor':' · '+p.health+' HP'):'');
        label.classList.toggle('inactive',!valid);label.textContent=caption;
        if(!valid)return;
        const yaw=p.yaw*Math.PI/180,pitch=(p.pitch||0)*Math.PI/180;
        camera.fov=78;camera.position.set(...pos(p));camera.position.y+=64/scale;
        camera.lookAt(camera.position.clone().add(new T.Vector3(Math.cos(yaw)*Math.cos(pitch),-Math.sin(pitch),-Math.sin(yaw)*Math.cos(pitch))));
        actor(id).group.visible=false;
      }else{
        label.classList.remove('inactive');
        const auto=mode==='director';
        const subject=players.find(q=>q.id===(auto?shot?.actorId:selectedPlayer)&&onFloor(q));
        const other=players.find(q=>q.id===shot?.targetId&&onFloor(q));
        let target=focus||(subject?pos(subject):[512,0,512]),d=distance,bearing=angle,elevation=tilt;
        if(auto){
          const a=subject&&pos(subject),b=other?pos(other):shot&&Number.isFinite(shot.x)&&onFloor(shot)?pos(shot):null;
          target=a&&b?a.map((v,k)=>(v+b[k])/2):a||b||[512,0,512];
          d=a&&b?Math.max(110,Math.hypot(a[0]-b[0],a[2]-b[2])*1.45):a||b?155:1050;
          bearing=tick*.00055;elevation=(a||b)? .85:1.15;
          const dt=lastShot?(tick-lastShot.tick)/frame.rate:0;
          if(frame.playing && dt>=0 && dt<.4){
            const blend=1-Math.exp(-dt*7);
            target=target.map((v,k)=>lastShot.target[k]+(v-lastShot.target[k])*blend);
            d=lastShot.d+blend*(d-lastShot.d);
            elevation=lastShot.elevation+blend*(elevation-lastShot.elevation);
          }
          lastShot={tick,target,d,elevation};
        }
        camera.fov=48;
        camera.position.set(target[0]+Math.sin(bearing)*d*Math.cos(elevation),target[1]+d*Math.sin(elevation),target[2]+Math.cos(bearing)*d*Math.cos(elevation));
        camera.lookAt(...target);
        caption=auto?(shot?[subject?.name,shot.action?.replaceAll('_',' '),other?.name].filter(Boolean).join('  /  '):'Round overview'):(subject&&!focus?'Following '+subject.name:'Free orbit');
        label.textContent=caption;
      }
      camera.updateProjectionMatrix();renderer.render(scene,camera);
      if(id)actor(id).group.visible=true;
      else{
        let count=0;
        const placed=[];
        const mark=(point,text,color,priority)=>{
          const v=new T.Vector3(...point);v.y+=17;v.project(camera);
          if(Math.abs(v.x)>.98||Math.abs(v.y)>.96||Math.abs(v.z)>1)return;
          const px=(v.x+1)*w/2,py=(1-v.y)*h/2;
          const tag=markers.children[count]||markers.appendChild(document.createElement('span'));
          count++;tag.textContent=text;tag.style.color=color;
          let top=py-16;
          for(let n=0;n<4&&placed.some(([x,y])=>Math.abs(x-px)<65&&Math.abs(top-y)<15);n++)top-=16;
          placed.push([px,top]);tag.style.left=px+'px';tag.style.top=top+'px';
          tag.className=priority?'priority':'';
        };
        for(const p of players){
          if(!actor(p.id).group.visible)continue;
          const c4=p.id===frame.bomb.carrierId;
          const priority=c4||p.id===selectedPlayer||p.id===shot?.actorId;
          mark(pos(p),(c4?'C4  ':'')+(frame.names||priority?p.name:'●'),c4?'#ffda64':p.side==='terrorist'?'#ffbd77':'#86c2ff',priority);
        }
        if(bomb.visible)mark(pos(bp),'C4','#ffda64',true);
        while(markers.childElementCount>count)markers.lastChild.remove();
      }
    });
  }
  return {render,reset};
}

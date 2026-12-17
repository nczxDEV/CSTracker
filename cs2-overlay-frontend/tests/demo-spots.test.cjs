const {test}=require('node:test');
const assert=require('node:assert/strict');
const {lookup,regions}=require('../src/demo-spots.js');
const {fitRadar,radarPointer}=require('../src/demo-math.js');

test('micro callouts resolve independently of window size, panning and zoom',()=>{
  for(const width of [640,1024,1800]){
    const {zoom,panX,panY}=fitRadar(width,1024,{left:109,right:935,top:157,bottom:872});
    const rect={left:151,top:50,width:width/2,height:512};
    for (const [x,y,label] of [[478,294,'Edward / Short Corner'],[580,644,'Sandwich'],[609,644,'Tetris'],[518,759,'Triple'],[608,801,'Ninja'],[497,783,'Firebox']]){
      const p=radarPointer(rect.left+((x-width/2)*zoom+panX+width/2)/2,rect.top+((y-512)*zoom+panY+512)/2,rect,width,1024,zoom,panX,panY);
      assert.equal(lookup('de_mirage',p.x,p.y),label);
    }
  }
});
test('every region is reachable and respects the selected floor and map',()=>{
  for(const [map,boxes] of Object.entries(regions)){
    for(const [label,l,t,r,b] of boxes){
      assert.ok(l>=0&&t>=0&&l<r&&t<b&&r<=1024&&b<=1024);
      // Narrow spots such as Default intentionally take priority in the centre of a larger train.
      const points=[.1,.5,.9];
      assert.ok(points.some(u=>points.some(v=>
        lookup(map.replace(/_lower$/,''),l+(r-l)*u,t+(b-t)*v,map.endsWith('_lower'))===label)),map+' '+label);
    }
  }
  assert.equal(lookup('de_nuke',586,540,true),'B Default');
  assert.equal(lookup('de_nuke',586,540,false),'A Default');
  assert.equal(lookup('de_vertigo',697,580,true),null);
  assert.equal(lookup('de_ancient_night',351,719),'Elbow');
  assert.equal(lookup('de_mirage',10,10),null);
  assert.equal(lookup('de_unknown',300,300),null);
});

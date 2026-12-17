import {PlayerObject} from 'skinview3d';
import {loadSkinToCanvas} from 'skinview-utils';
import {CanvasTexture,NearestFilter,SRGBColorSpace,Mesh,MeshBasicMaterial,PlaneGeometry,Group} from 'three';

function texture(canvas){
  const t=new CanvasTexture(canvas);
  t.magFilter=t.minFilter=NearestFilter;
  t.colorSpace=SRGBColorSpace;
  return t;
}
function heartMaterial(){
  const canvas=document.createElement('canvas');
  canvas.width=8;canvas.height=7;
  const ctx=canvas.getContext('2d');
  const palette=['','#811315','#a11b1b','#d12c2d','#f36b69','#ff8985'];
  ['03300330','35533221','35422221','32222211','03222110','00111100','00011000'].forEach((row,y)=>{
    [...row].forEach((c,x)=>{if(c!=='0'){ctx.fillStyle=palette[c];ctx.fillRect(x,y,1,1);}});
  });
  return new MeshBasicMaterial({map:texture(canvas),alphaTest:.5,toneMapped:false});
}
export function setPartner(viewer,account,outer=true){
  if(!viewer.pair){
    const group=new Group(),right=new PlayerObject();
    right.ears.visible=false;right.backEquipment=null;
    const material=heartMaterial(),geometry=new PlaneGeometry(8,7);
    const hearts=Array.from({length:8},()=>new Mesh(geometry,material));
    group.add(right,...hearts);group.visible=false;viewer.scene.add(group);
    viewer.pair={group,right,hearts};
  }
  const {right}=viewer.pair;
  const canvas=document.createElement('canvas');
  loadSkinToCanvas(canvas,account.image);
  right.skin.map?.dispose();right.skin.map=texture(canvas);
  right.skin.modelType=account.model;right.skin.setOuterLayerVisible(outer);
  right.cape.map?.dispose();right.cape.map=account.cape?texture(account.cape):null;
  right.backEquipment=account.cape?'cape':null;
}
export function posePair(viewer,phase){
  const {right,hearts}=viewer.pair;
  // Average the projected front widths of both arms. Leave a quarter between them.
  const armWidth=p=>p.skin.modelType==="slim"?3:4;
  const yaw=.43;
  const gap=(armWidth(viewer.playerObject)+armWidth(right))*Math.cos(yaw)/8;
  const halfWidth=p=>(4+armWidth(p))*Math.cos(yaw)+2*Math.sin(yaw);
  for(const [i,player] of [viewer.playerObject,right].entries()){
    const side=i?1:-1;
    player.position.set(side*(halfWidth(player)+gap/2),0,0);
    player.rotation.y=-side*yaw;
    player.skin.head.rotation.x=.065;
    // Side trails clear the hat before reaching the chin. The inner trails
    // start above the crown, where there is room even for two slim players.
    const paths=[[.09,-12,20],[.26,4,23],[.21,19.5,25],[.79,19.5,25]];
    paths.forEach(([offset,y0,y1],j)=>{
      const h=hearts[i*4+j],t=(phase+offset+i*.016)%1;
      const size=Math.min(1,t*9,(1-t)*9)*(.61+.2*t);
      h.scale.setScalar(size);
      const y=y0+(y1-y0)*t;
      const drift=Math.sin(t*Math.PI*2+j)*.65;
      const lift=Math.min(1,t/.50);
      const x=[2+8.6*lift*lift*(3-2*lift),10.8-t*.5,-3.3+1.2*t,2+2*t][j];
      h.position.set(player.position.x+side*(x+drift),y,j===0?6:1);
      h.quaternion.copy(viewer.camera.quaternion);
    });
  }
}

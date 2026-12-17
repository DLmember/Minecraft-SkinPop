import {PlayerObject} from 'skinview3d';
import {loadSkinToCanvas} from 'skinview-utils';
import {CanvasTexture,NearestFilter,SRGBColorSpace,Mesh,MeshBasicMaterial,PlaneGeometry,Group} from 'three';

function texture(canvas,colorSpace){
  const t=new CanvasTexture(canvas);
  t.magFilter=t.minFilter=NearestFilter;
  t.colorSpace=colorSpace;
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
  return new MeshBasicMaterial({map:texture(canvas,SRGBColorSpace),alphaTest:.5,toneMapped:false});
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
  // Match SkinViewer's texture handling on both sides of the scene.
  const colorSpace=viewer.playerObject.skin.map.colorSpace;
  right.skin.map?.dispose();right.skin.map=texture(canvas,colorSpace);
  right.skin.modelType=account.model;right.skin.setOuterLayerVisible(outer);
  right.cape.map?.dispose();right.cape.map=account.cape?texture(account.cape,colorSpace):null;
  right.backEquipment=account.cape?'cape':null;
}
export const isPair=id=>['hearts','hug','pat'].includes(id);
export function posePair(viewer,phase,id){
  const {right,hearts}=viewer.pair;
  right.skin.resetJoints();right.skin.head.position.set(0,0,0);
  if(right.cape.parent!==right.skin.body){right.skin.body.add(right.cape);right.cape.position.set(0,6,-2.35);}
  for(const heart of hearts)heart.visible=id==='hearts';
  if(id==='hug')return embrace(viewer.playerObject,right,phase);
  if(id==='pat')return pat(viewer.playerObject,right,phase);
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

function embrace(left,right,t){
  const angle=t*Math.PI*2;
  for(const [n,p] of [left,right].entries()){
    const side=n?1:-1,s=p.skin;
    p.position.set(side*2.95,0,side*2.55);
    p.rotation.y=-side*Math.PI/2;
    // Rest cheek to cheek on opposite shoulders; only the neck moves.
    const rub=Math.sin(angle+n*.65);
    s.head.position.set(2.18,.18*side*rub,.54);
    s.head.rotation.set(.13+.048*rub,.10+.035*Math.cos(angle+n*.65),-.045+.035*rub);
    s.body.rotation.x=.075;
    s.body.position.z=.65;
    for(const [k,arm] of [s.leftArm,s.rightArm].entries()){
      const high=k===0;
      arm.position.y=high?-2.4:-4.8;
      arm.rotation.set(high?-1.47:-1.13,high?-.32:-.42,0,'YXZ');
    }
  }
}

function pat(left,right,t){
  const beat=t*Math.PI*4, lift=(1-Math.cos(beat))*.5;
  const a=left.skin,b=right.skin;
  left.position.set(-6.6,-10,0);left.rotation.y=.54;
  for(const [leg,arm,side] of [[a.leftLeg,a.leftArm,1],[a.rightLeg,a.rightArm,-1]]){
    leg.rotation.set(-Math.PI/2,side*.34,0,'YXZ');
    arm.rotation.set(-.55,0,-side*.38,'XYZ');
  }
  a.head.rotation.set(-.57-.04*lift,.45,.035,'YXZ');
  a.head.position.z=1.4;
  right.position.set(8.8,0,0);right.rotation.y=-2.14;
  b.body.rotation.x=.46;b.body.position.set(0,-8.4,1.5);
  b.head.position.set(0,-1.8,2.4);b.head.rotation.set(.33,1.01,0);
  for(const leg of [b.leftLeg,b.rightLeg]){leg.rotation.x=-.18;leg.position.z=-.8;}
  for(const arm of [b.leftArm,b.rightArm]){arm.position.y=-4.4;arm.position.z=3.3;}
  b.rightArm.rotation.x=-.24;
  b.leftArm.rotation.set(-2.08-.095*lift,.31+.15*Math.sin(beat),0,'YXZ');
}

import { buildFurniture } from './furniture.js';
import * as T from './vendor/three.module.js';

export function showGrid(scene) {
  const grid=new T.Group();
  for(const major of [true,false]){
    const points=[];
    for(let i=-24;i<=24;i++){
      if ((i%4===0)!==major) continue;
      const k=i/4;
      points.push(k,0.044,-5,k,0.044,5);
      if(Math.abs(k)<=5)points.push(-6,0.044,k,6,0.044,k);
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
    grid.add(new T.LineSegments(geometry,new T.LineBasicMaterial({
      color:0xfffee1,opacity:major?0.53:0.20,transparent:true,depthWrite:false,
    })));
  }
  grid.renderOrder=1;
  scene.add(grid);
  return ()=>{scene.remove(grid);grid.children.forEach(g=>{g.geometry.dispose();g.material.dispose();});};
}

export function updatePositions(set,entries,owner) {
  for(const item of entries){
    if(owner && item.owner!==owner)continue;
    set.setPosition(item.id,item.x,item.z,item.ry);
    Object.assign(set.layout.find(t=>t.id===item.id),item);
  }
  set.root.updateMatrixWorld(true);
}

// Animate a whole assembly around its common floor anchor, including the desk lamp.
export function transitionItems(before,after) {
  const motions=[];
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  function collect(source,target,appearing) {
    for(const item of source.layout){
      const group=source.getItem(item.id);
      if(target.getItem(item.id)){
        if(!appearing)group.visible=false;
        continue;
      }
      const anchor=source.getItem(item.owner).position.clone();
      const offset=group.position.clone().sub(anchor);
      motions.push({group,anchor,offset,appearing});
    }
  }
  collect(before,after,false);
  collect(after,before,true);
  before.root.traverse(o=>{if(o.isLight)o.visible=false;});
  const start=performance.now();
  return now=>{
    const t=reduced?1:Math.min(1,Math.max(0,(now-start)/290));
    const out=1-Math.pow(1-t,3);
    const pop=1+2.15*Math.pow(t-1,3)+1.15*Math.pow(t-1,2);
    for(const {group,anchor,offset,appearing} of motions){
      const size=Math.max(0.001,appearing?pop:1-out);
      group.scale.setScalar(size);
      group.position.copy(anchor).addScaledVector(offset,size);
    }
    if(t===1)before.dispose();
    return t<1;
  };
}

// Rotate a desk and the objects on top as one piece. A pointer drag has
// already moved the model to its destination, so it never gets eased twice.
export function moveItems(set,entries){
  const moves=[];
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
    for(const target of entries.filter(t=>t.owner===t.id)){
      const group=set.getItem(target.id), {x,z}=group.position;
      const ry=group.rotation.y;
      const angle=Math.atan2(Math.sin(target.ry-ry),Math.cos(target.ry-ry));
      if(Math.hypot(target.x-x,target.z-z,angle)<0.00001) continue;
      const parts=entries.filter(p=>p.owner===target.id).map(part=>{
        const obj=set.getItem(part.id);
        return {obj,dx:obj.position.x-x,dz:obj.position.z-z,turn:part.ry-target.ry};
      });
      moves.push({x,z,ry,target,angle,parts});
    }
  }
  updatePositions(set,entries);
  if(!moves.length)return null;
  const start=performance.now();
  return now=>{
    const t=Math.min(1,Math.max(0,(now-start)/240));
    const k=t*t*(3-2*t);
    for(const {x,z,ry,target,angle,parts} of moves) {
      const a=angle*k,c=Math.cos(a),s=Math.sin(a);
      for(const {obj,dx,dz,turn} of parts){
        obj.position.x=x+(target.x-x)*k+c*dx+s*dz;
        obj.position.z=z+(target.z-z)*k+c*dz-s*dx;
        obj.rotation.y=ry+a+turn;
      }
    }
    if(t===1)updatePositions(set,entries);
    return t<1;
  };
}

// The preview lives outside the interactive room so it cannot capture clicks,
// block navigation or add a second light. Imported meshes can arrive later.
export function makePreview(scene,theme) {
  let set, outline;
  const painted=new WeakSet();
  function clear() {
    if(!set)return;
    scene.remove(outline);
    outline.dispose();
    set.dispose();
    set=outline=null;
  }
  function update(){
    if(!set?.root.visible)return;
    set.root.traverse(obj=>{
      if(painted.has(obj))return;
      painted.add(obj);
      if(obj.isLight) obj.visible=false;
      if(obj.isMesh){
        obj.castShadow=false;
        for(const mat of [obj.material].flat()){
          mat.transparent=true;
          mat.opacity=Math.min(0.56,mat.opacity);
          mat.depthWrite=false;
        }
      }
    });
    outline.update();
  }
  function show(entries,blocked){
    if(!entries){
      if(set) set.root.visible=outline.visible=false;
      return;
    }
    if(!set){
      set=buildFurniture(scene,theme,entries);
      outline=new T.BoxHelper(set.root,0xffce75);
      outline.material.depthTest=false;
      outline.material.transparent=true;
      outline.renderOrder=11;
      scene.add(outline);
    }
    set.root.visible=outline.visible=true;
    updatePositions(set,entries);
    outline.material.color.setHex(blocked?0xe05346:0xffce75);
    update();
  }
  return {show,update,clear};
}

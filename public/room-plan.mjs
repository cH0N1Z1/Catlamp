// Shared by browser and server. Plans contain only object IDs and transforms.
import { layoutFor, windowPlacement, FURNITURE_FOOTPRINTS } from './layouts.mjs';
import { models } from './settings.mjs';

const names = {
  bed:'小床', desk:'书桌与台灯', plant:'绿植', stool:'圆凳', armchair:'扶手椅',
  bookshelf:'书架', table:'茶几', telescope:'望远镜', floorLamp:'落地灯',
  box:'纸箱', rug:'地毯', cushion:'坐垫', recordPlayer:'唱片机', tv:'电视机',
  window:'窗户',
};
export function catalog(theme, files) {
  const list = layoutFor(theme).filter(t => !['deskDecor','lamp'].includes(t.type))
    .map(t => ({...t, label:names[t.type] + (t.id.endsWith('2')?' ②':'')}));
  const all = ['rain','lamp','stars'].flatMap(layoutFor);
  for (const type of ['bed','stool','table','armchair','bookshelf','telescope','cushion','plant']) {
    if (!list.some(t=>t.type===type)) list.push({...all.find(t=>t.type===type),label:names[type]});
  }
  if (!list.some(i=>i.type==='desk')) list.push({...all.find(t=>t.type==='desk'),label:names.desk});
  if (!list.some(i=>i.type==='floorLamp')) list.push({...all.find(t=>t.type==='floorLamp'),id:'floorLamp',label:names.floorLamp});
  // Functional furniture is ordinary furniture: always offered in the catalog.
  for (const type of ['recordPlayer','tv']) {
    if (!list.some(i=>i.type===type)) list.push({...all.find(t=>t.type===type),label:names[type]});
  }
  // The window is a wall piece too: placeable, movable, copyable, recyclable.
  if (!list.some(i=>i.type==='window')) list.push({...windowPlacement(theme),label:names.window});
  for (const file of files) {
    const size = Math.min(4,Math.max(0.3,Number(models[file]?.size)||1.4));
    list.push({ id:'model:'+file, type:'model', file, label:models[file]?.name||file.slice(0,-4),
      size, approach:[0,size/2+0.82], ry:0, fp:{ shape:'box', hx:size/2, hz:size/2 } });
  }
  return list;
}

export function originalPlan(theme) {
  const w = windowPlacement(theme);
  return [
    ...layoutFor(theme).filter(t=>!['deskDecor','lamp'].includes(t.type)).map(({id,x,z,ry})=>({id,x,z,ry})),
    { id: w.id, x: w.x, z: w.z, ry: w.ry },
  ];
}

export const isWallMounted = type => type === 'tv' || type === 'window';

// Wall-mounted pieces (TV and window) may slide along any wall. Which wall a facing implies.
function tvWall(ry) {
  const m = ((Math.round(ry/(Math.PI/2)) % 4) + 4) % 4;
  if (m === 0) return { axis:'z', v:-4.93, max:3.7 };
  if (m === 2) return { axis:'z', v:4.93, max:3.7 };
  if (m === 1) return { axis:'x', v:-5.93, max:2.7 };
  return { axis:'x', v:5.93, max:2.7 };
}
export { tvWall };
export const wallAlongMax = (type, wall) => (type === 'window' ? wall.max - 0.7 : wall.max);

export const baseId = id => id.replace(/^copy:[0-9]{1,3}:/,'');
export const snapped = n => Math.round(n*4)/4;
export function expandPlan(theme, plan, files) {
  const items = catalog(theme, files);
  const result = [];
  if (!Array.isArray(plan) || plan.length > 40) throw Error('家具清单格式有误或超过 40 件');
  const used = new Set();
  for (const piece of plan) {
    const {id,x,z,ry} = piece || {};
    if(typeof id!=='string') throw Error('无效家具编号');
    const base=baseId(id);
    const spec=items.find(t=>t.id===base);
    if (!spec || used.has(id) || ![x,z,ry].every(Number.isFinite) || Math.abs(ry)>7 ||
        Math.abs(x)>6 || Math.abs(z)>5) throw Error('家具缺失或位置无效，请重新布置');
    const original=spec.x===x && spec.z===z && id===base;
    if(!original && !isWallMounted(base) && (snapped(x)!==x || snapped(z)!==z)) throw Error('请按网格摆放');
    used.add(id);
    result.push({...spec,id,x,z,ry,owner:id});
    if (base === 'desk') {
      const source = layoutFor(theme).some(t=>t.id==='desk') ? layoutFor(theme) : layoutFor('rain');
      const desk = source.find(t=>t.id==='desk');
      for (const prop of source.filter(t=>['deskDecor','lamp'].includes(t.type))) {
        const dx=prop.x-desk.x, dz=prop.z-desk.z;
        const turn=ry-desk.ry, c=Math.cos(turn), s=Math.sin(turn);
        const part = id.slice(0,-4)+prop.id;
        const partId = prop.id==='lamp' && items.some(t=>t.id==='lamp')?part+'Desk':part;
        result.push({...prop,id:partId,owner:id,x:x+c*dx+s*dz,z:z+c*dz-s*dx,ry:prop.ry+turn});
      }
    }
  }
  return result;
}

// Editing bounds come from the exact same collision footprints that the cat
// uses, so the editor can never allow two pieces to overlap into one solid.
const wallFit = { tv:[2.3,0.06], window:[1.98,0.06] };
const editable = item => !['deskDecor','lamp','rug'].includes(item.type)
  && (item.type in FURNITURE_FOOTPRINTS || item.type in wallFit || item.type === 'model');
function bounds(item) {
  const fp = FURNITURE_FOOTPRINTS[item.type];
  const c = Math.cos(item.ry), s = Math.sin(item.ry);
  const ac = Math.abs(c), as = Math.abs(s);
  if (fp) {
    const ox = fp.cx || 0, oz = fp.cz || 0;
    const cx = item.x + ox * c + oz * s;
    const cz = item.z - ox * s + oz * c;
    const w = fp.shape === 'circle' ? fp.r : fp.hx * ac + fp.hz * as;
    const h = fp.shape === 'circle' ? fp.r : fp.hx * as + fp.hz * ac;
    return { ...item, cx, cz, w, h };
  }
  const [w0, h0] = wallFit[item.type] || [Number(item.size || 1.4) / 2, Number(item.size || 1.4) / 2];
  return { ...item, cx: item.x, cz: item.z, w: w0 * ac + h0 * as, h: w0 * as + h0 * ac };
}
export function validatePlan(theme, plan, files) {
  const originals = originalPlan(theme);
  const items = expandPlan(theme,plan,files).filter(editable).map(bounds);
  const changed = a => !originals.some(b=>a.id===b.id && a.x===b.x && a.z===b.z && a.ry===b.ry);
  for (const a of items.filter(changed)) {
    if (Math.abs(a.cx)+a.w > 6.001 || Math.abs(a.cz)+a.h > 5.001) throw Error(a.label+'超出地板了');

    // Wall-mounted pieces hang on one of the four wall lines and face into
    // the room, sliding along that wall only.
    if (isWallMounted(a.type)) {
      const wall = tvWall(a.ry);
      const along = wall.axis==='z' ? a.x : a.z;
      const fixed = wall.axis==='z' ? a.z : a.x;
      if (fixed !== wall.v || Math.abs(along) > wallAlongMax(a.type, wall))
        throw Error(a.label+'只能挂在墙上，拖到墙边即可');
    }

    for (const b of items) {
      // Rugs lie under furniture and wall-mounted pieces hang above it, so
      // neither takes part in floor collision checks.
      if (b===a || isWallMounted(a.type) || isWallMounted(b.type)) continue;
      if (Math.abs(a.cx-b.cx)<a.w+b.w-0.01 && Math.abs(a.cz-b.cz)<a.h+b.h-0.01)
        throw Error(a.label+'和'+b.label+'挤在一起了');
    }
  }
  return plan.map(({id,x,z,ry})=>({id,x,z,ry}));
}

import {originalPlan,catalog,expandPlan,validatePlan,baseId,snapped,tvWall,wallAlongMax,isWallMounted} from './room-plan.mjs';
import {walls,floors,finish} from './finishes.mjs';
import {windowPlacement} from './layouts.mjs';

const el=id=>document.getElementById(id);
const key=theme=>'lamp.plan.v1.'+theme;
const isWall=id=>!!id && isWallMounted(baseId(id));
// 电视与窗户挂墙摆放：墙决定朝向，不能自由旋转；所有家具都可添加和回收。
function wallSnap(p, floor, type = baseId(p.id)) {
  const walls=[
    {...tvWall(0), ry:0}, {...tvWall(Math.PI), ry:Math.PI},
    {...tvWall(Math.PI/2), ry:Math.PI/2}, {...tvWall(-Math.PI/2), ry:-Math.PI/2},
  ];
  let best=null, bd=Infinity;
  for(const w of walls) {
    const d=Math.abs((w.axis==='z'?floor.z:floor.x)-w.v);
    if(d<bd){bd=d;best=w;}
  }
  const max=wallAlongMax(type,best);
  const raw=best.axis==='z'?floor.x:floor.z;
  const along=Math.max(-max,Math.min(max,snapped(Math.max(-max,Math.min(max,raw)))));
  if(best.axis==='z'){p.x=along;p.z=best.v;}else{p.x=best.v;p.z=along;}
  p.ry=best.ry;
  return p;
}
const files=[];
export async function loadModels() {
  try {
    const res=await fetch('/api/models',{cache:'no-store'});
    if(!res.ok) return false;
    files.splice(0,files.length,...(await res.json()).files);
    return true;
  } catch { return false; }
}

function saved(theme) {
  let raw;
  try { raw=JSON.parse(localStorage.getItem(key(theme))); }
  catch { return null; }
  if (raw && !raw.v) {
    // Legacy save from before windows became furniture: restore the theme's window once.
    const pieces=raw.pieces??raw;
    if (Array.isArray(pieces) && !pieces.some(p=>baseId(p?.id)==='window')) {
      const w=windowPlacement(theme);
      pieces.push({id:w.id,x:w.x,z:w.z,ry:w.ry});
    }
    raw={v:2,pieces,decor:raw.decor};
    try { localStorage.setItem(key(theme),JSON.stringify(raw)); } catch {}
  }
  return raw;
}
export function savedDecor(theme) {return finish(saved(theme)?.decor);}
export function savedPlan(theme) {
  const raw=saved(theme);
  try { if(raw) return validatePlan(theme,raw.pieces??raw,files); }
  catch { /* Preserve the save if an imported file is missing. */ }
  return originalPlan(theme);
}
export function layout(theme,plan) {
  try {return expandPlan(theme,plan??savedPlan(theme),files);}
  catch {return expandPlan(theme,originalPlan(theme),files);}
}

export function setupEditor({getTheme,draw,mark,hint,validPaths,preview,decorate,grid,owner,ghost,saveShared}) {
  let theme,draft,selected,history,items,pending,drag,cursor;
  const picker=el('pieces');
  const note=text=>{el('edit-note').textContent=text;};
  const current=()=>draft.pieces.find(p=>p.id===selected);
  const spec=id=>items.find(i=>i.id===baseId(id));
  const byId=id=>draft.pieces.find(p=>p.id===id);
  const makeId=id=>{
    if (!byId(id)) return id;
    for (let n=2;n<=41;n++) if (!byId('copy:'+n+':'+id)) return 'copy:'+n+':'+id;
  };
  function select(id) {
    if(pending)ghost.clear();
    cursor=null;
    selected=id;
    pending=null;
    picker.value='';
    const piece=current();
    mark(piece?.id);
    el('undo').disabled=!history.length;
    // Any piece (including TV, window and record player) can be stored or copied.
    // Wall pieces get their facing from the wall they snap to, not from Q/E.
    el('turn').disabled=!piece || isWall(piece?.id);
    el('store').disabled=el('copy').disabled=!piece;
    note(piece?spec(id).label+' · 拖动摆放，Q / E 旋转':'拖动家具，或选家具后点地面');
  }
  function render() {
    draw(layout(theme,draft.pieces));
    decorate(draft.decor);
    for(const k of ['wall','floor']) el(k).value=draft.decor[k];
  }
  function commit(next,id) {
    try {validatePlan(theme,next.pieces,files);}
    catch(e) {note(e.message);return false;}
    history.push(draft);
    draft=next;
    render();
    select(id);
    return true;
  }
  function startAdd(base,ry) {
    if(draft.pieces.length>=40) return note('每间最多布置 40 件家具');
    select('');
    pending={id:makeId(base),ry:ry??0};
    picker.value=base;
    el('turn').disabled=isWall(base);
    note('点'+(isWall(base)?'墙边':'空地')+'放置'+spec(base).label+(isWall(base)?'':' · Q / E 旋转'));
    picker.blur();
  }
  const replacePiece=piece=>byId(piece.id)
    ? draft.pieces.map(p=>p.id===piece.id?piece:p) : [...draft.pieces,piece];
  function place(piece) {return commit({...draft,pieces:replacePiece(piece)},piece.id);}
  function hover(floor) {
    if(!pending)return;
    if(!floor || Math.abs(floor.x)>6 || Math.abs(floor.z)>5){
      cursor=null;
      ghost.show(null);
      return;
    }
    const piece=isWall(pending.id)
      ? wallSnap({...pending}, floor)
      : {...pending,x:snapped(floor.x),z:snapped(floor.z)};
    if(cursor && cursor.x===piece.x && cursor.z===piece.z && cursor.ry===piece.ry)return;
    cursor=piece;
    let error='';
    try {validatePlan(theme,replacePiece(piece),files);}
    catch(e){error=e.message;}
    ghost.show(expandPlan(theme,[piece],files),!!error);
    note(error || '放置'+spec(pending.id).label+' · Q / E 旋转');
  }
  function rotate(step) {
    const p=drag?.piece || pending || current();
    if(!p || isWall(p.id)) return;
    const ry=(p.ry+step*Math.PI/2)%(2*Math.PI);
    if(drag) {drag.piece.ry=ry;moveDrag(drag.last);}
    else if(pending) {pending.ry=ry;if(cursor)hover(cursor);else note('朝向已调整，点地面放置');}
    else place({...p,ry});
  }
  function moveDrag(floor) {
    if(!drag || !floor) return;
    drag.last={x:floor.x,z:floor.z};
    const p=drag.piece;
    if(isWall(p.id)) {
      // Slide along the nearest wall; the piece always faces the room.
      wallSnap(p, {x:floor.x+drag.dx, z:floor.z+drag.dz});
    } else {
      p.x=snapped(floor.x+drag.dx);
      p.z=snapped(floor.z+drag.dz);
    }
    const pieces=replacePiece(p);
    drag.error='';
    try {validatePlan(theme,pieces,files);}
    catch(e){drag.error=e.message;}
    if(Math.abs(p.x)<=6 && Math.abs(p.z)<=5)
      preview(expandPlan(theme,pieces,files),p.id,!!drag.error);
    note(drag.error || '松开放置 · Q / E 旋转');
  }
  function endDrag(cancel) {
    if(!drag)return;
    const {piece,error}=drag;
    drag=null;
    if(cancel || error){
      preview(layout(theme,draft.pieces),piece.id,false);
      select(piece.id);
      if(error)note(error+'，已放回原位');
    } else place(piece);
  }
  async function close(save) {
    endDrag(true);
    if(save){
      const problem=validPaths();
      if(problem)return note(problem);
      try {localStorage.setItem(key(theme),JSON.stringify({...draft,v:2}));}
      catch {return note('保存失败，请检查存储权限');}
      // Inside a room the layout is shared: push it to everyone (host only).
      if (saveShared) {
        try { await saveShared(draft.pieces, draft.decor); }
        catch (e) { return note((e && e.message) || '布置同步失败，本地已保存'); }
      }
    }
    ghost.clear();
    draft=pending=cursor=null;
    mark(null);
    grid(false);
    document.body.classList.remove('editing');
    el('editor').hidden=true;
    el('palettes').hidden=false;
    draw(layout(theme));
    decorate(savedDecor(theme));
    hint(save?'布置已保存，可以公开小屋了':'已回到上次保存的布置');
  }
  el('decorate').onclick=()=>{
    if(draft || el('decorate').hidden)return;
    el('social').hidden=el('study').hidden=true;
    for(const id of ['people','clock']) el(id).setAttribute('aria-expanded','false');
    theme=getTheme().id;
    draft={pieces:savedPlan(theme),decor:savedDecor(theme)};
    history=[];
    items=catalog(theme,files);
    picker.replaceChildren(new Option('＋ 添加家具',''),...items.filter(i=>!['bookshelf2','cushion2'].includes(i.id)).map(i=>new Option(i.label,i.id)));
    document.body.classList.add('editing');
    el('editor').hidden=false;
    el('palettes').hidden=true;
    grid(true);
    render();
    select('');
  };
  for(const [id,options] of [['wall',walls],['floor',floors]]) {
    const input=el(id);
    input.replaceChildren(...Object.entries(options).map(([k,v])=>new Option(v[0],k)));
    input.onchange=()=>{
      commit({...draft,decor:{...draft.decor,[id]:input.value}},selected);
      input.blur();
    };
  }
  picker.onchange=()=>picker.value?startAdd(picker.value):select('');
  el('copy').onclick=()=>startAdd(baseId(selected),current().ry);
  el('turn').onclick=()=>rotate(1);
  el('store').onclick=()=>commit({...draft,pieces:draft.pieces.filter(p=>p.id!==selected)},'');
  el('undo').onclick=()=>{
    if(!history.length)return;
    draft=history.pop();render();select('');
  };
  el('restore').onclick=()=>commit({pieces:originalPlan(theme),decor:finish()},'');
  el('cancel').onclick=()=>close(false);
  el('save').onclick=()=>close(true);
  window.addEventListener('keydown',e=>{
    if(!draft || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input,select,textarea'))return;
    if(e.key==='Escape') {
      if(drag)endDrag(true); else if(pending)select(''); else close(false);
    }
    if(!e.repeat && ['q','e'].includes(e.key.toLowerCase())) rotate(e.key.toLowerCase()==='q'?-1:1);
  });
  window.addEventListener('model-error',e=>draft?note(e.detail):hint(e.detail));
  return {
    get active(){return !!draft;},
    get adding(){return !!pending;},
    hover,
    get dragging(){return !!drag;},
    startDrag(id,floor) {
      if(!draft || !id || !floor || pending)return false;
      const p=byId(owner(id));
      if(!p)return false;
      select(p.id);
      drag={piece:{...p},last:{x:floor.x,z:floor.z},dx:p.x-floor.x,dz:p.z-floor.z};
      return true;
    },
    moveDrag,endDrag,
    tap(id,floor) {
      if(!draft)return;
      if(id && !pending)return select(owner(id));
      const p=pending||current();
      if(!p || !floor)return select('');
      const piece=isWall(p.id)
        ? wallSnap({...p}, floor)
        : {...p,x:snapped(floor.x),z:snapped(floor.z)};
      place(piece);
    }
  };
}

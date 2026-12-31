import { tagChoices } from './settings.mjs';
import { savedPlan, savedDecor } from './editor.js';
import { createAuth } from './auth.js';
const el = id => document.getElementById(id);
const node = (tag, text, cls = '') => {
  const item = document.createElement(tag);
  item.className = cls;
  item.textContent = text;
  return item;
};
async function request(url, data) {
  const res = await fetch('/api/' + url, data ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  } : { cache: 'no-store' });
  const result = await res.json();
  if (!res.ok) throw new Error(result.message || '小屋暂时无法连接');
  return result;
}

export function createLobby({ themes, getTheme, joinTheme, hint, focusEnd, onRoom, onChat, onPresence, onInteract, onMusic, onSelf }) {
  let stream, credentials, room, busy = false;
  let syncChain = Promise.resolve();
  let pendingPresence = null, presenceTimer = 0, lastPresenceSent = 0, lastInteractSent = 0;
  const feedback = message => { el('feedback').textContent = message; };
  const error = e => feedback(e instanceof TypeError ? '连接失败，请检查网络后重试。' : e.message);
  const act = (type, data = {}) => request('act', { ...credentials, type, ...data });
  for (const t of themes) el('theme').add(new Option(t.name, t.id));
  try { el('nickname').value = localStorage.getItem('lamp.name') || ''; } catch {}
  const auth = createAuth({
    onUser(user) {
      const nick = el('nickname');
      if (!nick) return;
      nick.readOnly = !!user;
      if (user) nick.value = user.nickname;
    },
  });

  const selected = new Set();
  let available = [];
  const normalize = t => t.toLowerCase();
  function showTab(host) {
    el('browse').hidden = host;
    el('create').hidden = !host;
    el('host-tab').setAttribute('aria-pressed',String(host));
    el('browse-tab').setAttribute('aria-pressed',String(!host));
    feedback('');
    if (!host) refresh();
  }
  el('host-tab').onclick = () => showTab(true);
  el('browse-tab').onclick = () => showTab(false);
  function choose(tag, toggle=true) {
    const match = [...selected].find(t=>normalize(t)===normalize(tag));
    if (match && toggle) selected.delete(match);
    else if (!match && selected.size >= 5) { feedback('最多选择 5 个标签'); return false; }
    else if (!match) selected.add(tag);
    feedback('');
    renderChoices();
    return true;
  }
  function renderChoices() {
    el('tag-count').textContent=selected.size+' / 5';
    el('tag-choices').replaceChildren(...[...new Set([...tagChoices,...selected])].map(t=>{
      const custom=!tagChoices.includes(t);
      const b=node('button',t+(custom?' ×':''));
      b.type='button';
      b.setAttribute('aria-pressed',String(selected.has(t)));
      b.onclick=()=>choose(t);
      return b;
    }));
  }
  renderChoices();
  function addTag() {
    const input=el('custom-tag');
    const value=input.value.trim().replace(/^#+/,'').replace(/\s+/g,' ').trim();
    if (!value) { feedback('请先写一个标签'); return false; }
    const preset=tagChoices.find(t=>normalize(t)===normalize(value));
    if (!choose(preset||value,false)) return false;
    input.value='';
    return true;
  }
  el('custom-tag').onkeydown=e=>{
    if (e.key==='Enter' && !e.isComposing) {e.preventDefault();addTag();}
  };
  el('add-tag').onclick=addTag;
  el('random').onclick=()=>enter({mode:'random',existingOnly:true,tag:el('filter').value});
  el('filter').onchange=renderList;
  function displayTags(tags) {
    const group=node('div','','chips');
    for (const tag of tags||[]) group.append(node('span','#'+tag));
    return group;
  }
  function renderList() {
    const tag=el('filter').value;
    const rooms=available.filter(r=>!tag || r.tags?.some(t=>normalize(t)===normalize(tag)));
    el('rooms').replaceChildren(...rooms.map(r => {
      const row=node('div','','row');
      row.dataset.room=r.id;
      const info=node('div',r.name);
      info.append(node('small',r.themeLabel+' · '+r.count+'/'+r.capacity+' 人'),displayTags(r.tags));
      const button=node('button',r.full?'已满':'加入');
      button.disabled=r.full;
      button.onclick=()=>enter({mode:'room',roomId:r.id});
      row.append(info,button);
      return row;
    }));
    if (!rooms.length) el('rooms').append(node('small',tag?'这个标签下还没有小屋。':'还没有人开房，试试「公开我的小屋」。'));
  }

  async function refresh() {
    el('refresh').disabled = true;
    feedback('');
    try {
      const { rooms } = await request('lobby');
      if (credentials) return;
      available=rooms;
      const tags=[...new Map([...tagChoices,...rooms.flatMap(r=>r.tags||[])].map(tag=>[normalize(tag),tag])).values()];
      const filter=el('filter'), current=filter.value;
      filter.replaceChildren(new Option('全部标签',''),...tags.map(t=>new Option(t,t)));
      filter.value=tags.includes(current)?current:'';
      renderList();
    } catch (e) { if (!credentials) error(e); }
    finally { el('refresh').disabled = false; }
  }

  function renderRoom(next) {
    room = next;
    onRoom?.(room);
    el('cat-name').dataset.player=room.players.find(p=>p.id===credentials.pid)?.name||'';
    el('room-title').textContent = room.name;
    el('room-tags').replaceChildren(displayTags(room.tags));
    const active = room.players.filter(p => p.focusing).length;
    el('count').textContent = room.themeLabel + ' · ' + active + '/' + room.players.length + ' 人专注';
    el('people-label').textContent = room.players.length + ' 人同房';
    el('members').replaceChildren(...room.players.map(p => {
      const row = node('div', '', 'row');
      row.append(node('span', p.name + (p.id === credentials.pid ? '（我）' : '')),
        node(p.focusing ? 'b' : 'span', p.focusing ? '专注中' : '在线'));
      return row;
    }));
  }

  function chat(m, history = false) {
    const list = el('messages');
    const line = node('p','',m.pid===credentials.pid?'mine':'peer');
    if(!history) line.classList.add('fresh');
    line.append(node('b', m.name + (m.pid === credentials.pid ? '（我）' : '')),
      node('time', new Date(m.ts).toTimeString().slice(0, 5)), document.createElement('br'), node('span',m.text,'bubble'));
    if (list.querySelector('small')) list.replaceChildren();
    list.append(line);
    while (list.childElementCount > 100) list.firstChild.remove();
    list.scrollTop = list.scrollHeight;
    if (!history) {
      onChat?.(m);
      if (el('social').hidden && m.pid !== credentials.pid) el('unread').hidden = false;
    }
  }

  // Queue focus changes so a delayed pause cannot overtake a resume.
  function syncFocus() {
    if (!room) return;
    const current = credentials;
    syncChain = syncChain.then(async () => {
      if (credentials !== current) return;
      const until = focusEnd();
      await act('focus', { on: until > Date.now(), until });
    }).catch(e => { if (credentials === current) error(e); });
  }

  // Coalesce movement updates: at most one presence POST every ~70ms.
  function reportPresence(presence) {
    if (!credentials || !room) return;
    pendingPresence = presence;
    if (presenceTimer) return;
    const wait = Math.max(0, 70 - (Date.now() - lastPresenceSent));
    presenceTimer = setTimeout(() => {
      presenceTimer = 0;
      const payload = pendingPresence;
      pendingPresence = null;
      if (!credentials || !payload) return;
      lastPresenceSent = Date.now();
      act('presence', { presence: payload }).catch(() => {});
    }, wait);
  }

  function reportInteract(data) {
    if (!credentials || !room) return;
    const now = Date.now();
    if (now - lastInteractSent < 140) return;
    lastInteractSent = now;
    act('interact', data).catch(() => {});
  }

  function disconnect(reason = '') {
    stream?.close();
    stream = credentials = room = null;
    clearTimeout(presenceTimer);
    presenceTimer = 0;
    pendingPresence = null;
    onSelf?.(null);
    onRoom?.(null);
    onMusic?.(null);
    el('cat-name').dataset.player='';
    try { sessionStorage.removeItem('lamp.room'); } catch {}
    joinTheme(null);
    el('joined').hidden = true;
    el('lobby').hidden = false;
    el('room-title').textContent = el('people-label').textContent = '一起自习';
    el('unread').hidden = true;
    el('message').value = '';
    el('messages').replaceChildren();
    el('members').replaceChildren();
    el('browse').hidden=false;
    el('create').hidden=true;
    if (!el('social').hidden) showTab(false);
    feedback(reason);
    if (reason && el('social').hidden) hint(reason);
  }

  function connect(session) {
    el('decorate').hidden=true;
    credentials = session;
    onSelf?.(credentials.pid);
    const { pid, token, roomId } = session;
    const source = new EventSource('/api/stream?' + new URLSearchParams({ room: roomId, pid, token }));
    stream = source;
    el('lobby').hidden = true;
    el('joined').hidden = false;
    el('room-title').textContent = '连接小屋中…';
    const on = (event, fn) => source.addEventListener(event, e => {
      if (stream === source) fn(JSON.parse(e.data));
    });
    on('state', ({ room: next, messages }) => {
      feedback('');
      if (!room) joinTheme(next.theme,next.plan,next.decor);
      renderRoom(next);
      syncFocus();
      el('messages').replaceChildren();
      if (!messages.length) el('messages').append(node('small', '还没有消息，和同房的伙伴打个招呼吧。'));
      messages.forEach(m => chat(m, true));
    });
    on('room', data => renderRoom(data.room));
    on('chat', m => chat(m));
    on('presence', data => onPresence?.(data.pid, data.presence));
    on('interact', data => onInteract?.(data));
    on('music', data => onMusic?.(data.music));
    on('bye', () => disconnect('已离开小屋，可重新加入。'));
    source.onerror = () => {
      if (stream !== source) return;
      // Navigating away can close the stream before pagehide. Keep the
      // session until the server explicitly rejects it or the user leaves.
      if (source.readyState === EventSource.CLOSED) {
        setTimeout(() => { if (stream === source) connect(session); }, 2000);
      }
      el('people-label').textContent = '重连中';
      feedback('连接中断，正在尝试重连…');
    };
  }

  async function enter(options) {
    if (busy || credentials) return;
    const name = el('nickname').value.trim();
    if (!name) {
      feedback('请先填写昵称。');
      return el('nickname').focus();
    }
    el('decorate').hidden = true;
    busy = true;
    feedback('正在进屋…');
    try {
      const entered = await request('enter', {
        name, avatar: 'cat', token: auth.token || '', ...options,
      });
      const session = { pid: entered.pid, roomId: entered.roomId, token: entered.token };
      try {
        localStorage.setItem('lamp.name', name);
        sessionStorage.setItem('lamp.room', JSON.stringify(session));
      } catch {}
      connect(session);
    } catch (e) { error(e); }
    finally { busy = false; el('decorate').hidden=!!credentials; }
  }

  window.addEventListener('pagehide', () => {
    stream?.close();
    stream = null;
  });
  window.addEventListener('pageshow', e => {
    if (e.persisted && credentials && !stream) connect(credentials);
  });
  el('refresh').onclick = refresh;
  el('create').onsubmit = e => {
    e.preventDefault();
    if (el('custom-tag').value.trim() && !addTag()) return;
    const theme=el('theme').value;
    enter({mode:'create',roomName:el('room-name').value,theme,tags:[...selected],plan:savedPlan(theme),decor:savedDecor(theme)});
  };
  el('leave').onclick = () => {
    act('leave').catch(() => {}); // SSE disconnect also expires an abandoned seat.
    disconnect();
  };
  el('send').onsubmit = async e => {
    e.preventDefault();
    const text = el('message').value.trim();
    if (!text || !room) return;
    const current = credentials;
    feedback('');
    try {
      await act('chat', { text });
      if (credentials === current && el('message').value.trim() === text) el('message').value = '';
    } catch (e) { if (credentials === current) error(e); }
  };
  try {
    const saved = JSON.parse(sessionStorage.getItem('lamp.room'));
    if (saved && performance.getEntriesByType('navigation')[0]?.type === 'reload') connect(saved);
  } catch {}
  const actMusic = (action, data = {}) => act('music', { action, ...data });

  return {
    syncFocus,
    reportPresence,
    reportInteract,
    actMusic,
    open() {
      el('unread').hidden = true;
      if (!credentials) {
        el('theme').value = getTheme().id;
        if (el('create').hidden) showTab(false);
      } else el('messages').scrollTop = el('messages').scrollHeight;
    },
  };
}

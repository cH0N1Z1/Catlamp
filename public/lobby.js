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

export function createLobby({ themes, getTheme, joinTheme, hint, focusEnd, onRoom, onChat, onPresence, onInteract, onMusic, onVideo, onFirework, onPlan, onSelf }) {
  let stream, credentials, room, busy = false;
  let syncChain = Promise.resolve();
  let pendingPresence = null, presenceTimer = 0, lastPresenceSent = 0, lastInteractSent = 0;
  let reconnectNoticeTimer = 0;
  const feedback = message => { el('feedback').textContent = message; };
  const error = e => feedback(e instanceof TypeError ? '连接失败，请检查网络后重试。' : e.message);
  const act = (type, data = {}) => request('act', { ...credentials, type, ...data });

  /* ---- silent hot update: reload once when the server has newer frontend assets ---- */
  let loadedVersion = '';
  let pendingReloadVersion = '';
  fetch('/api/version', { cache: 'no-store' })
    .then((r) => r.json())
    .then((d) => { if (d && d.version) loadedVersion = d.version; })
    .catch(() => {});
  function reloadForVersion(serverVersion) {
    if (!serverVersion || !loadedVersion || serverVersion === loadedVersion) return;
    if (document.visibilityState !== 'visible') { pendingReloadVersion = serverVersion; return; }
    let tried = '';
    try { tried = sessionStorage.getItem('lamp.reloadedFor') || ''; } catch (_) { /* noop */ }
    if (tried === serverVersion) return;
    try { sessionStorage.setItem('lamp.reloadedFor', serverVersion); } catch (_) { /* noop */ }
    location.reload();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && pendingReloadVersion) reloadForVersion(pendingReloadVersion);
  });

  /* ---- session persistence: refresh / closed tab / update can silently come back ---- */
  const SESSION_KEY = 'lamp.session';
  const CANDIDATE_KEY = 'lamp.session.last';
  const readJson = (storage, key) => { try { return JSON.parse(storage.getItem(key) || 'null'); } catch (_) { return null; } };
  function saveSession(session) {
    const record = { pid: session.pid, token: session.token, roomId: session.roomId, ts: Date.now() };
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(record)); } catch (_) { /* noop */ }
    try { localStorage.setItem(CANDIDATE_KEY, JSON.stringify(record)); } catch (_) { /* noop */ }
  }
  function clearSession() {
    try { sessionStorage.removeItem(SESSION_KEY); } catch (_) { /* noop */ }
    try { localStorage.removeItem(CANDIDATE_KEY); } catch (_) { /* noop */ }
  }
  const resumeProbe = 'BroadcastChannel' in window ? new BroadcastChannel('catlamp-session') : null;
  if (resumeProbe) resumeProbe.onmessage = (event) => {
    const msg = event.data;
    if (msg && msg.type === 'probe' && credentials && credentials.pid === msg.pid && credentials.roomId === msg.roomId) {
      resumeProbe.postMessage({ type: 'claim', pid: credentials.pid, roomId: credentials.roomId });
    }
  };
  async function tryResume(session) {
    if (!session || !session.roomId || !session.pid || !session.token) return false;
    try {
      await request('resume', { roomId: session.roomId, pid: session.pid, token: session.token });
      return true;
    } catch (_) { return false; }
  }
  async function probeOtherTab(candidate) {
    if (!resumeProbe) return true;
    let claimed = false;
    const onMsg = (event) => {
      const msg = event.data;
      if (msg && msg.type === 'claim' && msg.pid === candidate.pid && msg.roomId === candidate.roomId) claimed = true;
    };
    resumeProbe.addEventListener('message', onMsg);
    try {
      resumeProbe.postMessage({ type: 'probe', pid: candidate.pid, roomId: candidate.roomId });
      await new Promise((r) => setTimeout(r, 120));
    } finally {
      resumeProbe.removeEventListener('message', onMsg);
    }
    return claimed;
  }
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
    clearTimeout(reconnectNoticeTimer);
    presenceTimer = 0;
    reconnectNoticeTimer = 0;
    pendingPresence = null;
    onSelf?.(null);
    onRoom?.(null);
    onMusic?.(null);
    onVideo?.(null);
    el('cat-name').dataset.player='';
    clearSession();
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
    el('decorate').hidden = false; // joinTheme decides visibility for the room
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
    on('state', ({ room: next, messages, version }) => {
      clearTimeout(reconnectNoticeTimer);
      reconnectNoticeTimer = 0;
      feedback('');
      if (!room) joinTheme(next.theme,next.plan,next.decor);
      renderRoom(next);
      syncFocus();
      el('messages').replaceChildren();
      if (!messages.length) el('messages').append(node('small', '还没有消息，和同房的伙伴打个招呼吧。'));
      messages.forEach(m => chat(m, true));
      reloadForVersion(version);
    });
    on('room', data => renderRoom(data.room));
    on('plan', data => onPlan?.(data.plan ?? null, data.decor ?? null));
    on('chat', m => chat(m));
    on('presence', data => onPresence?.(data.pid, data.presence));
    on('interact', data => onInteract?.(data));
    on('music', data => onMusic?.(data.music));
    on('video', data => onVideo?.(data.video));
    on('firework', data => onFirework?.(data));
    on('bye', async () => {
      if (stream !== source) return;
      const mine = credentials;
      // The seat may have been swept while the tab was away; try to reclaim it silently.
      if (mine && await tryResume(mine)) {
        if (stream === source && credentials === mine) {
          source.close();
          connect(mine);
        }
        return;
      }
      if (stream === source) disconnect('小屋熄灯了，可以重新选一间再进来。');
    });
    source.onerror = () => {
      if (stream !== source) return;
      // Navigating away can close the stream before pagehide. Keep the
      // session until the server explicitly rejects it or the user leaves.
      if (source.readyState === EventSource.CLOSED) {
        setTimeout(() => { if (stream === source) connect(session); }, 1500);
      }
      // Short blips (hot restart / update) reconnect on their own without any UI noise.
      if (!reconnectNoticeTimer) {
        reconnectNoticeTimer = setTimeout(() => {
          reconnectNoticeTimer = 0;
          if (stream === source) el('people-label').textContent = '重连中';
        }, 5000);
      }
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
      try { localStorage.setItem('lamp.name', name); } catch {}
      saveSession(session);
      connect(session);
    } catch (e) { error(e); }
    finally { busy = false; el('decorate').hidden = false; }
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
  // Silent re-entry after reload / update / coming back to the site: put the
  // visitor straight back into their room with the same seat and state.
  (async () => {
    const tabSession = readJson(sessionStorage, SESSION_KEY);
    let candidate = tabSession;
    if (!candidate) {
      const last = readJson(localStorage, CANDIDATE_KEY);
      if (last && last.ts && Date.now() - last.ts < 30 * 60 * 1000) {
        // Another live tab (same browser) owns this session: never steal it.
        if (!(await probeOtherTab(last))) candidate = last;
      }
    }
    if (!candidate) return;
    const ok = await tryResume(candidate);
    if (ok) {
      if (!credentials && !busy) connect({ pid: candidate.pid, token: candidate.token, roomId: candidate.roomId });
      return;
    }
    // Ghost expired or room is gone: drop stale credentials silently.
    if (tabSession) {
      try { sessionStorage.removeItem(SESSION_KEY); } catch (_) { /* noop */ }
    }
    const last = readJson(localStorage, CANDIDATE_KEY);
    if (last && last.pid === candidate.pid && last.token === candidate.token) {
      try { localStorage.removeItem(CANDIDATE_KEY); } catch (_) { /* noop */ }
    }
  })();
  const actMusic = (action, data = {}) => act('music', { action, ...data });
  const actVideo = (action, data = {}) => act('video', { action, ...data });
  const actFirework = (data = {}) => act('firework', data);
  const actPlan = (plan, decor) => act('plan', { plan, decor });

  return {
    syncFocus,
    reportPresence,
    reportInteract,
    actMusic,
    actVideo,
    actFirework,
    actPlan,
    open() {
      el('unread').hidden = true;
      if (!credentials) {
        el('theme').value = getTheme().id;
        if (el('create').hidden) showTab(false);
      } else el('messages').scrollTop = el('messages').scrollHeight;
    },
  };
}

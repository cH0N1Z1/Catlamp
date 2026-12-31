/* ------------------------------------------------------------------ */
/*  Room record player (VRChat-style world player).                     */
/*  The record player is a piece of furniture: single-click opens this  */
/*  panel, double-click plays / pauses. Everyone in the room shares one */
/*  queue and one clock, so play / pause / seek / skip stay in sync.    */
/* ------------------------------------------------------------------ */

const el = (id) => document.getElementById(id);

function fmtTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '--:--';
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function setupMusic({ act }) {
  const audio = new Audio();
  audio.preload = 'auto';

  const readVolume = () => {
    try {
      const raw = localStorage.getItem('catlamp.music.volume');
      if (raw === null || raw === '') return 0.8;
      const v = Number(raw);
      return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.8;
    } catch (_) { return 0.8; }
  };
  let volume = readVolume();
  let muted = false;
  try { muted = localStorage.getItem('catlamp.music.muted') === '1'; } catch (_) { /* noop */ }
  audio.volume = volume;
  audio.muted = muted;

  let current = null;      // latest room music snapshot { list, index, current, playing, repeat, position }
  let receivedAt = 0;      // local time when the snapshot arrived
  let loadedTrackId = null;
  let erroredTrackId = null;
  let pendingSeek = null;
  let blocked = false;     // autoplay refused until a user gesture
  let mediaError = '';
  let busy = false;
  let seeking = false;
  let stalled = false;
  let playStartedAt = 0;
  let lastProgressAt = 0;
  let lastTime = -1;

  const titleEl = el('music-now-title');
  const byEl = el('music-now-by');
  const coverEl = el('music-cover');
  const seekEl = el('music-seek');
  const curEl = el('music-cur');
  const durEl = el('music-dur');
  const countEl = el('music-count');
  const listEl = el('music-list');
  const toggleBtn = el('music-toggle');
  const prevBtn = el('music-prev');
  const nextBtn = el('music-next');
  const repeatBtn = el('music-repeat');
  const muteBtn = el('music-mute');
  const volumeEl = el('music-volume');
  const volumeNumEl = el('music-volume-num');
  const form = el('music-form');
  const urlInput = el('music-url');
  const nameInput = el('music-name');
  const addPlayBtn = el('music-add-play');
  const feedback = el('music-feedback');
  const noteEl = el('music-note');

  const setFeedback = (text) => { feedback.textContent = text || ''; };
  const position = () => {
    const cur = current?.current;
    if (!cur) return 0;
    return current.position + (current.playing ? (Date.now() - receivedAt) / 1000 : 0);
  };

  function applyPosition(force = false) {
    if (!current?.current) return;
    const target = Math.max(0, position());
    if (audio.readyState < 1) { pendingSeek = target; return; }
    const max = Number.isFinite(audio.duration) ? Math.max(0, audio.duration - 0.15) : target;
    const clamped = Math.min(target, max);
    if (pendingSeek !== null || force || Math.abs(audio.currentTime - clamped) > 1.2) {
      try { audio.currentTime = clamped; } catch (_) { /* not seekable yet */ }
      pendingSeek = null;
    }
  }

  async function tryPlay() {
    if (!current?.current || !current.playing) return;
    applyPosition();
    try {
      await audio.play();
      blocked = false;
      if (erroredTrackId !== loadedTrackId) mediaError = '';
    } catch (err) {
      if (err && err.name === 'NotAllowedError') blocked = true;
      else if (err && err.name !== 'AbortError') {
        mediaError = '这个链接播放失败，换一个音频直链试试';
        erroredTrackId = loadedTrackId;
      }
    }
    render();
  }

  function apply(music) {
    current = music && Array.isArray(music.list) ? music : null;
    receivedAt = Date.now();
    setFeedback('');
    const track = current?.current || null;
    if (!track) {
      audio.pause();
      if (loadedTrackId !== null) {
        audio.removeAttribute('src');
        audio.load();
        loadedTrackId = null;
      }
      pendingSeek = null;
      mediaError = '';
      erroredTrackId = null;
      blocked = false;
      stalled = false;
      render();
      return;
    }
    if (loadedTrackId !== track.id) {
      loadedTrackId = track.id;
      mediaError = '';
      stalled = false;
      audio.src = track.url;
      pendingSeek = Math.max(0, position());
      audio.load();
    } else if (erroredTrackId !== loadedTrackId) {
      mediaError = '';
    }
    if (current.playing) {
      if (audio.readyState >= 1) tryPlay();
      else { pendingSeek = Math.max(0, position()); playStartedAt = Date.now(); }
      blocked = false;
    } else {
      audio.pause();
      applyPosition(true);
    }
    render();
  }

  function statusInfo() {
    if (!current?.current) return { text: '', cls: '' };
    if (mediaError) return { text: '无法播放', cls: 'err' };
    if (!current.playing) return { text: '已暂停', cls: '' };
    if (blocked) return { text: '等待点击收听', cls: 'warn' };
    if (stalled) return { text: '加载中…', cls: 'warn' };
    if (audio.readyState < 2) return { text: '缓冲中…', cls: 'warn' };
    return { text: '播放中', cls: '' };
  }

  function noteText() {
    if (mediaError) return mediaError;
    if (blocked) return '浏览器拦截了自动播放，点一下「点击收听」就能跟上大家。';
    if (stalled) return '音频加载有点慢或链接无响应：可以在浏览器里单独打开这个链接试试，播不了就换一个音频直链。';
    return '单击房间里的唱片机打开面板，双击播放或暂停；进度、队列和循环模式都同步给房间里的每个人。';
  }

  function render() {
    const music = current;
    const track = music?.current || null;
    const list = music?.list || [];
    const status = statusInfo();
    titleEl.textContent = track ? track.title : '还没有在播放';
    byEl.textContent = track
      ? `${track.by} 点播 · ${status.text}`
      : (list.length ? `队列里已有 ${list.length} 首，双击唱片机或点下面的歌名播放` : '在下面贴一个音频链接，或双击房间里的唱片机');
    byEl.className = status.cls;
    coverEl.classList.toggle('spinning', !!track && !!music.playing && !blocked);
    countEl.textContent = list.length ? `${list.length} / 30 首` : '';

    const empty = !list.length;
    toggleBtn.disabled = empty;
    prevBtn.disabled = empty;
    nextBtn.disabled = empty;
    repeatBtn.disabled = empty;
    toggleBtn.textContent = !track ? '播放' : (music.playing ? (blocked ? '点击收听' : '暂停') : '播放');
    const repeatOne = music?.repeat === 'one';
    repeatBtn.setAttribute('aria-pressed', String(repeatOne));
    repeatBtn.title = repeatOne ? '单曲循环（点击切换列表循环）' : '列表循环（点击切换单曲循环）';
    repeatBtn.textContent = repeatOne ? '🔂' : '🔁';

    const canSeek = !!track && Number.isFinite(audio.duration) && audio.duration > 0;
    seekEl.disabled = !canSeek;
    if (canSeek) seekEl.max = String(audio.duration);
    if (!seeking) {
      seekEl.value = canSeek ? String(Math.min(audio.currentTime, audio.duration)) : '0';
      curEl.textContent = fmtTime(canSeek ? audio.currentTime : 0);
      durEl.textContent = canSeek ? fmtTime(audio.duration) : '--:--';
    }

    listEl.replaceChildren(...list.map((t, i) => {
      const li = document.createElement('li');
      if (track && t.id === track.id) li.className = 'on';
      const pick = document.createElement('button');
      pick.type = 'button';
      pick.className = 'music-pick';
      pick.title = '播放这一首';
      const name = document.createElement('b');
      name.textContent = `${i + 1}. ${t.title}`;
      const owner = document.createElement('small');
      owner.textContent = t.by;
      pick.append(name, owner);
      pick.onclick = () => playTrack(t.id);
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'music-del';
      del.textContent = '×';
      del.setAttribute('aria-label', `移除 ${t.title}`);
      del.onclick = () => removeTrack(t.id);
      li.append(pick, del);
      return li;
    }));

    noteEl.textContent = noteText();
  }

  function paintVolume() {
    const shown = Math.round((muted ? 0 : volume) * 100);
    volumeEl.value = String(shown);
    volumeNumEl.textContent = String(shown);
    muteBtn.textContent = muted || volume === 0 ? '🔇' : (volume < 0.45 ? '🔉' : '🔊');
    muteBtn.setAttribute('aria-pressed', String(muted));
    muteBtn.title = muted ? '取消静音' : '静音';
  }

  function setVolume(v, persist = true) {
    volume = Math.max(0, Math.min(1, v));
    audio.volume = volume;
    if (persist) {
      try { localStorage.setItem('catlamp.music.volume', String(volume)); } catch (_) { /* noop */ }
    }
    paintVolume();
  }

  async function run(fn, silent = false) {
    if (busy) return;
    busy = true;
    if (!silent) setFeedback('');
    try { await fn(); }
    catch (err) { if (!silent) setFeedback((err && err.message) || '操作失败，稍后再试'); }
    finally { busy = false; }
  }

  function playTrack(id) {
    run(() => act('play', { id }));
  }
  function removeTrack(id) {
    run(() => act('remove', { id }));
  }

  // Called synchronously from a user gesture (double-click on the record
  // player) so the browser lets this tab start audio even after a relay.
  function resumeFromGesture() {
    if (!current?.current) return false;
    applyPosition();
    const result = audio.play();
    if (result && result.then) {
      result.then(() => { blocked = false; render(); }, () => { blocked = true; render(); });
    }
    blocked = false;
    render();
    return true;
  }

  function toggle() {
    if (!current || !current.list?.length) return;
    if (blocked && current.current && current.playing) { resumeFromGesture(); return; }
    run(() => act(current.playing ? 'pause' : 'play', {}));
  }

  audio.addEventListener('playing', () => {
    playStartedAt = Date.now();
    lastProgressAt = Date.now();
    stalled = false;
    render();
  });
  audio.addEventListener('timeupdate', () => {
    if (audio.currentTime !== lastTime) {
      lastTime = audio.currentTime;
      lastProgressAt = Date.now();
      if (stalled) { stalled = false; render(); }
    }
  });
  audio.addEventListener('loadedmetadata', () => {
    if (!current?.current) return;
    if (pendingSeek !== null) applyPosition(true);
    if (current.playing) tryPlay();
    render();
  });
  audio.addEventListener('canplay', () => {
    if (current?.playing && audio.paused && !blocked) tryPlay();
    render();
  });
  audio.addEventListener('error', () => {
    if (!current?.current) return;
    mediaError = '无法播放这个链接，换一个音频直链试试';
    erroredTrackId = loadedTrackId;
    blocked = false;
    render();
  });
  audio.addEventListener('ended', () => {
    const track = current?.current;
    if (!track || !current.playing) return;
    if (current.repeat === 'one') {
      run(() => act('play', { id: track.id }), true);
      return;
    }
    // Several tabs may report "ended" at once; the server ignores stale ones.
    run(() => act('next', { from: track.id }), true);
  });

  setInterval(() => {
    const track = current?.current;
    if (!track) return;
    if (current.playing && !audio.paused) applyPosition(false);
    // A tick that keeps running while audio never advances means the link is
    // stuck buffering; surface it instead of silently pretending to play.
    const now = Date.now();
    if (current.playing && !audio.paused && audio.readyState < 3
      && now - Math.max(lastProgressAt, playStartedAt) > 7000) {
      if (!stalled) { stalled = true; render(); }
    }
    if (!seeking && !seekEl.disabled) {
      const d = audio.duration;
      if (Number.isFinite(d) && d > 0) {
        seekEl.value = String(Math.min(audio.currentTime, d));
        curEl.textContent = fmtTime(audio.currentTime);
        durEl.textContent = fmtTime(d);
      }
    }
  }, 500);

  seekEl.addEventListener('input', () => {
    seeking = true;
    curEl.textContent = fmtTime(Number(seekEl.value));
  });
  seekEl.addEventListener('change', () => {
    seeking = false;
    const pos = Number(seekEl.value);
    if (!Number.isFinite(pos)) return;
    run(() => act('seek', { position: pos }));
  });

  toggleBtn.onclick = toggle;
  prevBtn.onclick = () => run(() => act('prev', {}));
  nextBtn.onclick = () => run(() => act('next', {}));
  repeatBtn.onclick = () => run(() => act('repeat', { mode: current?.repeat === 'one' ? 'all' : 'one' }));

  volumeEl.oninput = () => setVolume(Number(volumeEl.value) / 100);
  muteBtn.onclick = () => {
    muted = !muted;
    audio.muted = muted;
    try { localStorage.setItem('catlamp.music.muted', muted ? '1' : '0'); } catch (_) { /* noop */ }
    paintVolume();
  };

  function submitUrl(playNow) {
    const url = urlInput.value.trim();
    if (!url) { setFeedback('先贴一个音乐链接'); urlInput.focus(); return; }
    const title = nameInput.value.trim();
    run(async () => {
      const res = await act('add', { url, title });
      urlInput.value = '';
      nameInput.value = '';
      if (playNow && res && res.id) await act('play', { id: res.id });
    });
  }
  form.onsubmit = (event) => {
    event.preventDefault();
    submitUrl(false);
  };
  addPlayBtn.onclick = () => submitUrl(true);

  paintVolume();
  render();

  return {
    apply,
    resumeFromGesture,
    get state() {
      const track = current?.current || null;
      return {
        title: track?.title || '',
        url: track?.url || '',
        by: track?.by || '',
        id: track?.id || 0,
        index: current?.index ?? -1,
        listLength: current?.list?.length || 0,
        list: (current?.list || []).map((t) => ({ id: t.id, title: t.title, by: t.by })),
        playing: !!current?.playing && !!track,
        repeat: current?.repeat || 'all',
        blocked,
        error: mediaError,
        stalled,
        src: audio.getAttribute('src') || '',
        paused: audio.paused,
        duration: Number.isFinite(audio.duration) ? Math.round(audio.duration * 10) / 10 : 0,
        readyState: audio.readyState,
        time: Number.isFinite(audio.currentTime) ? Math.round(audio.currentTime * 10) / 10 : 0,
        position: Math.round(position() * 10) / 10,
        volume: Math.round(volume * 100),
        muted,
      };
    },
  };
}

/* ------------------------------------------------------------------ */
/*  Room music player.                                                  */
/*  The record player is a piece of furniture: double-click it to play  */
/*  or pause. Any member can add links to the shared playlist; every    */
/*  member receives the same snapshot and plays in sync.                */
/* ------------------------------------------------------------------ */

const el = (id) => document.getElementById(id);

export function setupMusic({ act }) {
  const audio = new Audio();
  audio.preload = 'auto';
  audio.volume = 0.8;

  let current = null;      // latest room music snapshot { list, index, current, playing, position }
  let receivedAt = 0;      // local time when the snapshot arrived
  let loadedTrackId = null;
  let pendingSeek = null;
  let blocked = false;     // autoplay refused until a user gesture
  let mediaError = '';
  let busy = false;

  const titleEl = el('music-now-title');
  const byEl = el('music-now-by');
  const countEl = el('music-count');
  const listEl = el('music-list');
  const toggleBtn = el('music-toggle');
  const prevBtn = el('music-prev');
  const nextBtn = el('music-next');
  const form = el('music-form');
  const urlInput = el('music-url');
  const nameInput = el('music-name');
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
      mediaError = '';
    } catch (err) {
      if (err && err.name === 'NotAllowedError') blocked = true;
      else if (err && err.name !== 'AbortError') mediaError = '这个链接播放失败，换一个音频直链试试';
    }
    render();
  }

  function apply(music) {
    current = music && Array.isArray(music.list) ? music : null;
    receivedAt = Date.now();
    mediaError = '';
    blocked = false;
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
      render();
      return;
    }
    if (loadedTrackId !== track.id) {
      loadedTrackId = track.id;
      audio.src = track.url;
      pendingSeek = Math.max(0, position());
      audio.load();
    }
    if (current.playing) {
      if (audio.readyState >= 1) tryPlay();
      else pendingSeek = Math.max(0, position());
    } else {
      audio.pause();
      applyPosition(true);
    }
    render();
  }

  function stateText() {
    if (!current?.current) return '';
    if (mediaError) return '无法播放';
    if (!current.playing) return '已暂停';
    return blocked ? '待收听' : '播放中';
  }

  function render() {
    const music = current;
    const track = music?.current || null;
    const list = music?.list || [];
    titleEl.textContent = track ? track.title : '还没有在播放';
    byEl.textContent = track
      ? `${track.by} 点播 · ${stateText()}`
      : (list.length ? `列表里已有 ${list.length} 首，双击唱片机或点下面的歌名播放` : '');
    countEl.textContent = list.length ? `${list.length} / 30 首` : '';
    const empty = !list.length;
    toggleBtn.disabled = empty;
    prevBtn.disabled = empty;
    nextBtn.disabled = empty;
    toggleBtn.textContent = !track ? '播放' : (music.playing ? (blocked ? '点击收听' : '暂停') : '播放');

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

    noteEl.textContent = mediaError || (blocked
      ? '浏览器拦截了自动播放，点一下「点击收听」就能跟上大家。'
      : '双击房间里的唱片机可以播放或暂停；列表和进度会同步给房间里的每个人。');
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
    blocked = false;
    const result = audio.play();
    if (result && result.catch) {
      result.catch(() => { blocked = true; render(); });
    }
    render();
    return true;
  }

  function toggle() {
    if (!current || !current.list?.length) return;
    if (blocked && current.current && current.playing) { resumeFromGesture(); return; }
    run(() => act(current.playing ? 'pause' : 'play', {}));
  }

  audio.addEventListener('loadedmetadata', () => {
    if (!current?.current) return;
    if (pendingSeek !== null) applyPosition(true);
    if (current.playing) tryPlay();
  });
  audio.addEventListener('canplay', () => {
    if (current?.playing && audio.paused && !blocked) tryPlay();
  });
  audio.addEventListener('error', () => {
    if (!current?.current) return;
    mediaError = '无法播放这个链接，换一个音频直链试试';
    blocked = false;
    render();
  });
  audio.addEventListener('ended', () => {
    const track = current?.current;
    if (!track || !current.playing) return;
    // Several tabs may report "ended" at once; the server ignores stale ones.
    run(() => act('next', { from: track.id }), true);
  });

  setInterval(() => {
    if (current?.playing && !audio.paused) applyPosition(false);
  }, 3000);

  toggleBtn.onclick = toggle;
  prevBtn.onclick = () => run(() => act('prev', {}));
  nextBtn.onclick = () => run(() => act('next', {}));
  form.onsubmit = (event) => {
    event.preventDefault();
    const url = urlInput.value.trim();
    if (!url) { setFeedback('先贴一个音乐链接'); urlInput.focus(); return; }
    run(async () => {
      await act('add', { url, title: nameInput.value.trim() });
      urlInput.value = '';
      nameInput.value = '';
    });
  };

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
        blocked,
        error: mediaError,
        src: audio.getAttribute('src') || '',
        paused: audio.paused,
        time: Number.isFinite(audio.currentTime) ? Math.round(audio.currentTime * 10) / 10 : 0,
        position: Math.round(position() * 10) / 10,
      };
    },
  };
}

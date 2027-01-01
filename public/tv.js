/* ------------------------------------------------------------------ */
/*  Room TV: Bilibili player on the 3D television furniture.            */
/*  One shared "screening list" per room. Single-click the TV opens     */
/*  this panel, double-click toggles play / pause. The actual picture   */
/*  is a DOM iframe projected onto the TV screen's 3D quad, so it      */
/*  turns with the camera like a real screen in the room.               */
/* ------------------------------------------------------------------ */

const el = (id) => document.getElementById(id);

function fmtTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '--:--';
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/* Bilibili's iframe player: bvid (or aid), page, autoplay and a start time. */
function embedUrl(track, startAt) {
  const params = new URLSearchParams();
  if (track.bvid) params.set('bvid', track.bvid);
  else params.set('aid', String(track.aid || ''));
  params.set('page', String(track.page || 1));
  params.set('autoplay', '1');
  params.set('danmaku', '1');
  params.set('high_quality', '1');
  params.set('t', String(Math.max(0, Math.floor(startAt))));
  return `https://player.bilibili.com/player.html?${params.toString()}`;
}

/* Projective mapping of a W x H box onto a screen-space quad [TL, TR, BR, BL]. */
function quadMatrix(points, W, H) {
  const [p0, p1, p2, p3] = points;
  const x0 = p0.x, y0 = p0.y, x1 = p1.x, y1 = p1.y;
  const x2 = p2.x, y2 = p2.y, x3 = p3.x, y3 = p3.y;
  const dx1 = x1 - x2, dx2 = x3 - x2;
  const dy1 = y1 - y2, dy2 = y3 - y2;
  const det = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(det) < 1e-6) return '';
  const c1 = x2 - x1 - x3 + x0;
  const c2 = y2 - y1 - y3 + y0;
  const g = (c1 * dy2 - dx2 * c2) / det;
  const h = (dx1 * c2 - c1 * dy1) / det;
  const a = x1 * (g + 1) - x0;
  const b = x3 * (h + 1) - x0;
  const d = y1 * (g + 1) - y0;
  const e = y3 * (h + 1) - y0;
  const m = [
    a / W, d / W, 0, g / W,
    b / H, e / H, 0, h / H,
    0, 0, 1, 0,
    x0, y0, 0, 1,
  ];
  return 'matrix3d(' + m.map((v) => +v.toFixed(7)).join(',') + ')';
}

export function setupVideo({ act, onExpand }) {
  let current = null;       // latest room video snapshot { list, index, current, playing, position, serverNow }
  let receivedAt = 0;
  let clockOffset = 0;      // serverNow - Date.now(); aligns every viewer to one clock
  let clockReady = false;
  let loadedTrackId = 0;
  let frameStart = 0;       // room position we handed to the active player
  let reloads = 0;          // iframe loads; should only happen on real state changes
  let lastNativeSeek = 0;
  let nativeAlignAt = 0;    // one-shot startup alignment deadline
  let loading = false;
  let busy = false;
  let seeking = false;
  let endedFor = 0;
  let expanded = false;
  let lastTransform = '';

  /* Mobile browsers refuse to autoplay cross-origin video with sound until
     the page has had a real user gesture. Room broadcasts start playback
     without one, so on touch devices we show a translucent "tap" hint and
     restart the frame on the first tap anywhere on the page. After that the
     browser's sticky activation lets every later video autoplay normally. */
  const coarse = matchMedia('(pointer: coarse) and (hover: none)').matches;
  let unlocked = !coarse;
  let autoplayBlocked = false;

  const frame = el('tv-frame');
  const native = el('tv-native');
  const clipEl = el('tv-clip');
  const screenEl = el('tv-screen');
  const idleEl = el('tv-idle');
  const pausedEl = el('tv-paused');
  const loadingEl = el('tv-loading');
  const tapEl = el('tv-tap');
  const exitBtn = el('tv-exit');
  const titleEl = el('video-now-title');
  const byEl = el('video-now-by');
  const seekEl = el('video-seek');
  const curEl = el('video-cur');
  const durEl = el('video-dur');
  const countEl = el('video-count');
  const listEl = el('video-list');
  const toggleBtn = el('video-toggle');
  const prevBtn = el('video-prev');
  const nextBtn = el('video-next');
  const expandBtn = el('video-expand');
  const form = el('video-form');
  const urlInput = el('video-url');
  const nameInput = el('video-name');
  const addPlayBtn = el('video-add-play');
  const feedback = el('video-feedback');
  const noteEl = el('video-note');

  const setFeedback = (text) => { feedback.textContent = text || ''; };
  const track = () => current?.current || null;
  const sameList = (a, b) => {
    if (a === b) return true;
    if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      const x = a[i], y = b[i];
      if (x.id !== y.id || x.title !== y.title || x.by !== y.by
        || x.bvid !== y.bvid || x.aid !== y.aid || x.page !== y.page
        || x.direct !== y.direct || x.duration !== y.duration) return false;
    }
    return true;
  };
  const now = () => Date.now() + clockOffset;
  const duration = () => {
    if (native && !native.hidden && Number.isFinite(native.duration) && native.duration > 0) {
      return native.duration;
    }
    const d = Number(track()?.duration);
    return Number.isFinite(d) && d > 0 ? d : 0;
  };
  const position = () => {
    const cur = current?.current;
    if (!cur) return 0;
    // Room-clock position derived from the server's timestamp, not each
    // viewer's local clock, so network RTT differences do not become drift.
    // Unclamped: may run slightly past duration so the tick can advance.
    return Math.max(0, current.position + (current.playing ? (now() - receivedAt) / 1000 : 0));
  };

  function setExpanded(on) {
    expanded = !!on;
    if (clipEl) clipEl.style.clipPath = 'none';
    screenEl.classList.toggle('expanded', expanded);
    exitBtn.hidden = !expanded;
    document.body.classList.toggle('tv-expanded', expanded);
    onExpand?.(expanded);
    paintScreen();
  }

  function paintScreen() {
    const cur = track();
    const playing = !!(cur && current.playing);
    tapEl.hidden = !(playing && !expanded && (autoplayBlocked || (coarse && !unlocked)));
    if (!cur) {
      idleEl.hidden = false;
      pausedEl.hidden = true;
      loadingEl.hidden = true;
      frame.hidden = true;
      native.hidden = true;
      return;
    }
    idleEl.hidden = true;
    if (!playing) {
      pausedEl.hidden = false;
      loadingEl.hidden = true;
      frame.hidden = true;
      native.hidden = true;
      return;
    }
    pausedEl.hidden = true;
    loadingEl.hidden = !loading;
    frame.hidden = !!cur.direct;
    native.hidden = !cur.direct;
  }

  function destroyFrame() {
    loadedTrackId = 0;
    frameStart = 0;
    nativeAlignAt = 0;
    lastNativeSeek = 0;
    loading = false;
    autoplayBlocked = false;
    if (native) { native.pause(); native.hidden = true; }
    if (frame.getAttribute('src') && frame.getAttribute('src') !== 'about:blank') {
      frame.src = 'about:blank';
    }
    frame.hidden = true;
  }

  /* Native <video> path for direct media links: seek directly to the room
     clock without reloading the resource. One forced alignment after startup
     absorbs player latency; periodic corrections are rate-limited so a small
     constant offset never turns into repeated seeks. */
  let pendingSeek = 0;
  function syncNative(pos, force = false) {
    const cur = track();
    if (!cur?.direct || !native) return;
    if (native.dataset.src !== cur.direct) {
      native.dataset.src = cur.direct;
      native.src = cur.direct;
      nativeAlignAt = 0;
      lastNativeSeek = 0;
      pendingSeek = pos;
    }
    native.hidden = false;
    if (native.readyState >= 1) {
      // Real state changes (track switch, play, seek) must not be delayed by
      // the cooldown; only periodic drift correction is rate-limited.
      if (force || (Math.abs(native.currentTime - pos) > 1.2 && now() - lastNativeSeek > 3000)) {
        try { native.currentTime = pos; lastNativeSeek = now(); } catch (_) { pendingSeek = pos; }
      }
    } else {
      pendingSeek = pos;
    }
    if (current?.playing) {
      if (native.paused && !autoplayBlocked) {
        const p = native.play();
        if (p && p.catch) p.catch(() => {
          if (autoplayBlocked) return;
          autoplayBlocked = true;
          loading = false;
          paintScreen();
          render();
        });
      }
    } else if (!native.paused) native.pause();
  }

  function loadFrame(cur, startAt) {
    const at = Math.max(0, startAt);
    if (cur.direct) {
      if (frame.getAttribute('src') && frame.getAttribute('src') !== 'about:blank') frame.src = 'about:blank';
      frame.hidden = true;
      loadedTrackId = cur.id;
      frameStart = at;
      loading = true;
      syncNative(at, true);
      paintScreen();
      return;
    }
    if (native) { native.pause(); native.hidden = true; }
    loadedTrackId = cur.id;
    frameStart = at;
    loading = true;
    const url = embedUrl(cur, at);
    if (frame.getAttribute('src') === url) {
      // Same URL would not reload the iframe: nudge it so the player restarts.
      frame.src = 'about:blank';
    }
    frame.src = url;
    reloads++;
    frame.hidden = false;
    loadingEl.hidden = false;
    pausedEl.hidden = true;
    idleEl.hidden = true;
  }

  function paintProgress() {
    const cur = track();
    const dur = duration();
    if (!cur || !current?.playing || seeking || dur <= 0) return;
    const pos = Math.min(position(), dur);
    seekEl.value = String(pos);
    curEl.textContent = fmtTime(pos);
    durEl.textContent = fmtTime(dur);
  }

  function apply(video) {
    const prev = current;
    const prevPos = position();
    const serverNow = Number(video?.serverNow);
    if (Number.isFinite(serverNow)) {
      const sample = serverNow - Date.now();
      clockOffset = clockReady ? clockOffset * 0.65 + sample * 0.35 : sample;
      clockReady = true;
    }
    current = video && Array.isArray(video.list) ? video : null;
    receivedAt = now();
    setFeedback('');
    const cur = track();
    if (!cur) {
      destroyFrame();
      endedFor = 0;
      if (expanded) setExpanded(false);
      paintScreen();
      render();
      return;
    }
    const nowPos = position();
    const sameTrack = prev?.current && prev.current.id === cur.id;
    /* Periodic server clock snapshots carry no state change: only calibrate
       the room clock and update the progress bar. Reloading a B站 iframe on
       a timer pauses/buffers/restarts the picture every few seconds, because
       we cannot read its real currentTime to tell elapsed time from drift. */
    const clockTick = !!prev && sameTrack
      && prev.playing === current.playing
      && prev.index === current.index
      && sameList(prev.list, current.list)
      && Math.abs(nowPos - prevPos) < 0.6;
    if (clockTick) {
      paintProgress();
      return;
    }
    const jump = !sameTrack
      || prev.playing !== current.playing
      || Math.abs(nowPos - prevPos) > 1.0;
    if (!sameTrack || (!prev.playing && current.playing)) endedFor = 0;
    if (!current.playing) {
      destroyFrame();
    } else if (jump || loadedTrackId !== cur.id) {
      loadFrame(cur, nowPos);
    } else if (cur.direct) {
      syncNative(nowPos);
    }
    paintScreen();
    render();
  }

  function statusInfo() {
    const cur = track();
    if (!cur) return { text: '', cls: '' };
    if (!current.playing) return { text: '已暂停', cls: '' };
    if (loading) return { text: '缓冲中…', cls: 'warn' };
    return { text: '播放中', cls: '' };
  }

  function noteText() {
    if (!track()) return '贴 B 站链接或 .mp4 / .webm 直链，双击房间里的电视机播放；放映单和进度会同步给房间里的每个人。';
    return track().direct
      ? '直链由浏览器原生播放器播放，进度按房间时钟精确同步；拖动进度条会让所有人一起跳转。'
      : '双击电视机播放或暂停；拖动进度条会让所有人一起跳转。放映中不会反复重载画面，B 站起播可能有几秒延迟；VIP、付费或仅限 App 的视频可能无法播放。';
  }

  function render() {
    const video = current;
    const cur = track();
    const list = video?.list || [];
    const status = statusInfo();
    titleEl.textContent = cur ? cur.title : '还没有在播放';
    byEl.textContent = cur
      ? `${cur.by} 点播 · ${status.text}`
      : (list.length ? `放映单里已有 ${list.length} 个视频，双击电视机或点下面的标题播放` : '贴一个 B 站视频链接，或双击房间里的电视机');
    byEl.className = status.cls;
    countEl.textContent = list.length ? `${list.length} / 30 个` : '';

    const empty = !list.length;
    toggleBtn.disabled = empty;
    prevBtn.disabled = empty;
    nextBtn.disabled = empty;
    expandBtn.disabled = !cur;
    toggleBtn.textContent = !cur ? '播放' : (video.playing ? '暂停' : '播放');
    expandBtn.setAttribute('aria-pressed', String(expanded));

    const dur = duration();
    const canSeek = !!cur && dur > 0;
    seekEl.disabled = !canSeek;
    if (canSeek) seekEl.max = String(dur);
    if (!seeking) {
      const pos = canSeek ? Math.min(position(), dur) : 0;
      seekEl.value = String(pos);
      curEl.textContent = cur ? fmtTime(pos) : '0:00';
      durEl.textContent = canSeek ? fmtTime(dur) : '--:--';
    }

    listEl.replaceChildren(...list.map((t, i) => {
      const li = document.createElement('li');
      if (cur && t.id === cur.id) li.className = 'on';
      const pick = document.createElement('button');
      pick.type = 'button';
      pick.className = 'music-pick';
      pick.title = '播放这个视频';
      const name = document.createElement('b');
      name.textContent = `${i + 1}. ${t.title}`;
      const owner = document.createElement('small');
      owner.textContent = t.by;
      pick.append(name, owner);
      pick.onclick = () => run(() => act('play', { id: t.id }));
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'music-del';
      del.textContent = '×';
      del.setAttribute('aria-label', `移除 ${t.title}`);
      del.onclick = () => run(() => act('remove', { id: t.id }));
      li.append(pick, del);
      return li;
    }));

    noteEl.textContent = noteText();
  }

  async function run(fn, silent = false) {
    if (busy) return;
    busy = true;
    if (!silent) setFeedback('');
    try { await fn(); }
    catch (err) { if (!silent) setFeedback((err && err.message) || '操作失败，稍后再试'); }
    finally { busy = false; }
  }

  function toggle() {
    if (!track()) return;
    run(() => act(current.playing ? 'pause' : 'play', {}));
  }

  function submitUrl(playNow) {
    const url = urlInput.value.trim();
    if (!url) { setFeedback('先贴一个 B 站链接或 .mp4 / .webm 直链'); urlInput.focus(); return; }
    const title = nameInput.value.trim();
    run(async () => {
      const res = await act('add', { url, title });
      urlInput.value = '';
      nameInput.value = '';
      if (playNow && res && res.id) await act('play', { id: res.id });
    });
  }

  frame.addEventListener('load', () => {
    if (!loading) return;
    if (!frame.getAttribute('src') || frame.getAttribute('src') === 'about:blank') return;
    loading = false;
    paintScreen();
    render();
  });

  if (native) {
    native.addEventListener('loadedmetadata', () => {
      if (pendingSeek > 0 && Number.isFinite(native.duration)) {
        try { native.currentTime = Math.min(pendingSeek, native.duration); } catch (_) {}
        pendingSeek = 0;
      }
    });
    const ready = () => {
      autoplayBlocked = false;
      if (!nativeAlignAt && !native.paused) nativeAlignAt = now() + 1200;
      if (!loading) return;
      loading = false;
      paintScreen();
      render();
    };
    native.addEventListener('canplay', ready);
    native.addEventListener('playing', ready);
    native.addEventListener('ended', () => {
      const cur = track();
      if (cur?.direct && endedFor !== cur.id) {
        endedFor = cur.id;
        run(() => act('next', { from: cur.id }), true);
      }
    });
  }

  /* First user gesture anywhere unlocks autoplay: restart the current video
     inside the gesture so the browser allows sound. The hint overlay then
     goes away for the rest of the session. */
  document.addEventListener('pointerdown', () => {
    if (unlocked && !autoplayBlocked) return;
    unlocked = true;
    autoplayBlocked = false;
    const cur = track();
    if (cur && current?.playing) {
      if (cur.direct) syncNative(position(), true);
      else loadFrame(cur, position());
    }
    paintScreen();
    render();
  }, true);

  toggleBtn.onclick = toggle;
  prevBtn.onclick = () => run(() => act('prev', {}));
  nextBtn.onclick = () => run(() => act('next', {}));
  expandBtn.onclick = () => {
    if (!track()) return;
    setExpanded(!expanded);
    render();
  };
  exitBtn.onclick = () => { setExpanded(false); render(); };
  form.onsubmit = (event) => { event.preventDefault(); submitUrl(false); };
  addPlayBtn.onclick = () => submitUrl(true);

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

  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !expanded) return;
    setExpanded(false);
    render();
  });

  setInterval(() => {
    const cur = track();
    if (!cur || !current) return;
    if (current.playing) {
      const pos = position();
      const dur = duration();
      paintProgress();
      if (cur.direct) {
        const forceAlign = nativeAlignAt > 0 && now() >= nativeAlignAt;
        if (forceAlign) nativeAlignAt = 0;
        syncNative(pos, forceAlign);
      }
      if (dur > 0 && pos >= dur + 2.5 && endedFor !== cur.id) {
        endedFor = cur.id;
        run(() => act('next', { from: cur.id }), true);
      }
    }
  }, 500);

  paintScreen();
  render();

  return {
    apply,
    toggle,
    setExpanded,
    /* Place the DOM overlay over the projected TV screen quad. `clipPoints`
       is the visible (unoccluded) part of that quad in viewport pixels. */
    placeScreen(points, visible, clipPoints) {
      if (!screenEl) return;
      if (expanded) {
        if (clipEl) clipEl.style.clipPath = 'none';
        if (clipEl?.hidden) clipEl.hidden = false;
        if (screenEl.hidden) screenEl.hidden = false;
        return;
      }
      if (!visible || !points) {
        if (!screenEl.hidden) screenEl.hidden = true;
        if (clipEl && !clipEl.hidden) clipEl.hidden = true;
        return;
      }
      const transform = quadMatrix(points, 960, 540);
      if (!transform) {
        if (!screenEl.hidden) screenEl.hidden = true;
        if (clipEl && !clipEl.hidden) clipEl.hidden = true;
        return;
      }
      const poly = (clipPoints && clipPoints.length >= 3 ? clipPoints : points)
        .map((p) => `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`).join(',');
      if (clipEl) {
        clipEl.style.clipPath = `polygon(${poly})`;
        if (clipEl.hidden) clipEl.hidden = false;
      }
      if (screenEl.hidden) screenEl.hidden = false;
      if (transform !== lastTransform) {
        lastTransform = transform;
        screenEl.style.transform = transform;
      }
    },
    get state() {
      const cur = track();
      return {
        title: cur?.title || '',
        bvid: cur?.bvid || '',
        aid: cur?.aid || '',
        page: cur?.page || 0,
        by: cur?.by || '',
        id: cur?.id || 0,
        listLength: current?.list?.length || 0,
        list: (current?.list || []).map((t) => ({ id: t.id, title: t.title, by: t.by, bvid: t.bvid, direct: t.direct, duration: t.duration })),
        direct: cur?.direct || '',
        clockOffset: Math.round(clockOffset),
        playing: !!current?.playing && !!cur,
        position: Math.round(position() * 10) / 10,
        duration: duration(),
        loading,
        expanded,
        frameSrc: frame.getAttribute('src') || '',
        frameHidden: frame.hidden,
        reloads,
        nativeHidden: native.hidden,
        nativeCurrentTime: native.currentTime,
        nativePaused: native.paused,
      };
    },
  };
}
